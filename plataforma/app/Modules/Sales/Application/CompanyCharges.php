<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\PaymentsCompleted;
use App\Modules\Sales\Domain\ModulePlan;
use App\Modules\Sales\Domain\Money;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los cobros de una empresa que paga un curso por módulos: uno solo por fecha para todo el grupo, con el detalle de
 * personas. Al confirmarlo se abre el módulo a todos los que están en él.
 */
final readonly class CompanyCharges
{
    public function __construct(private TenantContext $context, private Coverage $coverage, private Calendar $calendar, private StudentDirectory $people, private AuditTrail $audit, private Outbox $outbox) {}

    /** @param list<string> $studentIds */
    public function open(string $dealId, ModulePlan $plan, array $studentIds): void
    {
        // Lo que vence el mismo día va en un solo cobro
        $byDay = [];
        foreach ($plan->dates($this->calendar->today()) as $part => $day) {
            $byDay[$day]['each'] = ($byDay[$day]['each'] ?? 0) + $plan->amounts[$part];
            $byDay[$day]['opens'] = ($byDay[$day]['opens'] ?? []) + ($plan->opens[$part] ?? []);
        }
        ksort($byDay);
        $tenant = $this->context->tenantId();
        $n = 0;
        foreach ($byDay as $day => $charge) {
            $id = (string) Str::uuid();
            DB::table('sales_company_charges')->insert(['id' => $id, 'tenant_id' => $tenant, 'deal_id' => $dealId, 'part' => ++$n, 'parts' => count($byDay), 'each_price' => Money::text($charge['each']), 'due_on' => $day]);
            DB::table('sales_company_charge_modules')->insert(array_map(fn (string $section, string $title): array => ['tenant_id' => $tenant, 'charge_id' => $id, 'section_id' => $section, 'title' => $title], array_keys($charge['opens']), array_values($charge['opens'])));
            $this->put($id, $studentIds, $charge['each']);
        }
        $this->recount($dealId);
    }

    /**
     * Entran después. Pagan desde el cobro que sigue y se les abre lo anterior, o se ponen al día: lo anterior se suma
     * a su parte del siguiente cobro, y se les abre cuando se pague.
     *
     * @param  list<string>  $studentIds
     */
    public function join(string $dealId, array $studentIds, bool $catchUp): void
    {
        $inside = DB::table('sales_company_charge_people as p')->join('sales_company_charges as c', 'c.id', '=', 'p.charge_id')->join('sales_company_seats as s', fn ($j) => $j->on('s.deal_id', '=', 'c.deal_id')->on('s.student_id', '=', 'p.student_id'))
            ->where('c.deal_id', $dealId)->whereNull('s.left_on')->distinct()->pluck('p.student_id')->all();
        $new = array_values(array_diff($studentIds, $inside));
        if ($new === []) {
            return;
        }
        $charges = DB::table('sales_company_charges')->where('deal_id', $dealId)->orderBy('part')->get();
        $pending = $charges->where('status', 'PENDING');
        if ($catchUp && $pending->isEmpty()) {
            throw ValidationException::withMessages(['catch_up' => 'La empresa ya pagó todo: no queda un cobro donde sumar lo anterior. Agrégalos sin ponerse al día, o inscríbelos aparte.']);
        }
        $had = DB::table('sales_company_charge_people')->whereIn('charge_id', $charges->pluck('id'))->whereIn('student_id', $new)->get(['charge_id', 'student_id'])->groupBy('student_id');
        foreach ($new as $student) {
            // Quien vuelve no paga otra vez lo que ya se pagó por esa persona
            $already = ($had->get($student) ?? collect())->pluck('charge_id')->flip();
            $past = $charges->where('status', 'PAID')->reject(fn (stdClass $c): bool => $already->has($c->id));
            $extra = $catchUp ? $past->sum(fn (stdClass $c): int => Money::cents((string) $c->each_price)) : 0;
            foreach ($catchUp ? [] : $past as $charge) {
                $this->put((string) $charge->id, [$student], 0);
            }
            foreach ($pending as $charge) {
                $this->put((string) $charge->id, [$student], Money::cents((string) $charge->each_price) + $extra);
                $extra = 0;
            }
        }
        DB::table('sales_company_seats')->where('deal_id', $dealId)->whereIn('student_id', $new)->update(['left_on' => null]);
        $this->recount($dealId);
    }

    /** Dejó la empresa: sale de los cobros que faltan y conserva lo que ya abrió. */
    public function leave(string $dealId, string $studentId): void
    {
        abort_if(DB::table('sales_company_seats')->where('deal_id', $dealId)->where('student_id', $studentId)->whereNull('left_on')->update(['left_on' => $this->calendar->today()]) === 0, 404);
        DB::table('sales_company_charge_people')->where('student_id', $studentId)->whereIn('charge_id', DB::table('sales_company_charges')->where('deal_id', $dealId)->where('status', 'PENDING')->select('id'))->delete();
        $this->recount($dealId);
    }

    public function pay(string $chargeId, string $method, ?string $reference): void
    {
        DB::transaction(function () use ($chargeId, $method, $reference): void {
            $charge = $this->locked($chargeId, ['PENDING']);
            DB::table('sales_company_charges')->where('id', $chargeId)->update(['status' => 'PAID', 'method' => $method, 'reference' => $reference, 'paid_at' => now(), 'reason' => null]);
            // Con este pago, quien se ponía al día tiene también lo anterior
            /** @var list<string> $people */
            $people = DB::table('sales_company_charge_people')->where('charge_id', $chargeId)->pluck('student_id')->all();
            foreach (DB::table('sales_company_charges')->where('deal_id', $charge->deal_id)->where('status', 'PAID')->where('part', '<', $charge->part)->pluck('id') as $earlier) {
                $this->put((string) $earlier, $people, 0);
            }
            $this->recount((string) $charge->deal_id);
            $this->note('sale.company_paid', $charge);
        });
    }

    public function move(string $chargeId, string $dueOn, string $reason): void
    {
        DB::transaction(function () use ($chargeId, $dueOn, $reason): void {
            $charge = $this->locked($chargeId, ['PENDING']);
            DB::table('sales_company_charges')->where('id', $chargeId)->update(['due_on' => $dueOn, 'reason' => $reason, 'reminded_on' => null]);
            $this->note('sale.company_charge_moved', $charge, ['due' => $dueOn, 'reason' => $reason]);
        });
    }

    /** Sin pagar, ya no se cobra y su módulo se abre. Pagado, el pago se quita y el módulo vuelve a esperar. */
    public function drop(string $chargeId, string $reason): void
    {
        DB::transaction(function () use ($chargeId, $reason): void {
            $charge = $this->locked($chargeId, ['PENDING', 'PAID']);
            DB::table('sales_company_charges')->where('id', $chargeId)->update(['status' => $charge->status === 'PAID' ? 'PENDING' : 'CANCELLED', 'method' => null, 'reference' => null, 'paid_at' => null, 'reason' => $reason]);
            $this->recount((string) $charge->deal_id);
            $this->note($charge->status === 'PAID' ? 'sale.company_charge_unpaid' : 'sale.company_charge_dropped', $charge, ['reason' => $reason]);
        });
    }

    /** El aviso va a la empresa, nunca al participante. */
    public function remind(string $chargeId): void
    {
        $charge = DB::table('sales_company_dues')->where('charge_id', $chargeId)->where('status', 'PENDING')->first() ?? abort(404);
        if (! $this->write($charge, 'hand')) {
            throw ValidationException::withMessages(['due' => 'Esta empresa no tiene correo. Agrégalo en sus datos.']);
        }
        DB::table('sales_company_charges')->where('id', $chargeId)->update(['reminded_on' => $this->calendar->today()]);
    }

    /** Tres días antes, el día y tres días después. Correr dos veces no avisa dos veces. */
    public function remindAll(): void
    {
        $days = [$this->calendar->today(3) => 'soon', $this->calendar->today() => 'today', $this->calendar->today(-3) => 'late'];
        foreach (DB::table('sales_company_dues')->whereNotNull('charge_id')->where('status', 'PENDING')->where('total', '>', 0)->whereIn('due_on', array_keys($days))->get() as $charge) {
            $this->write($charge, $days[$charge->due_on]);
        }
    }

    /**
     * @param  list<string>  $dealIds
     * @return array<string, list<array<string, mixed>>> los cobros de cada contrato
     */
    public function of(array $dealIds): array
    {
        $rows = DB::table('sales_company_charges')->whereIn('deal_id', $dealIds)->orderBy('part')->get();
        $ids = $rows->pluck('id');
        $people = DB::table('sales_company_charge_people')->whereIn('charge_id', $ids)->get()->groupBy('charge_id');
        $modules = DB::table('sales_company_charge_modules')->whereIn('charge_id', $ids)->orderBy('title')->get()->groupBy('charge_id');
        $names = $this->people->describe(array_values(array_unique($people->flatten()->pluck('student_id')->map(strval(...))->all())));
        $today = $this->calendar->today();
        $found = [];
        foreach ($rows as $c) {
            $own = array_values(($people->get($c->id) ?? collect())->map(fn (stdClass $p): array => ['id' => $p->student_id, 'name' => trim(($names[$p->student_id]['first_name'] ?? '').' '.($names[$p->student_id]['last_name'] ?? '')), 'amount' => $p->amount])->sortBy(fn (array $p): string => Str::ascii(mb_strtolower($p['name'])))->all());
            $found[(string) $c->deal_id][] = ['id' => $c->id, 'part' => $c->part, 'parts' => $c->parts, 'each' => $c->each_price, 'total' => Money::text(array_sum(array_map(fn (array $p): int => Money::cents((string) $p['amount']), $own))), 'due_on' => $c->due_on,
                'status' => $c->status, 'late' => $c->status === 'PENDING' && $c->due_on < $today, 'method' => $c->method, 'reference' => $c->reference, 'paid_at' => $c->paid_at, 'reason' => $c->reason,
                'opens' => array_column(($modules->get($c->id) ?? collect())->all(), 'title'), 'people' => $own];
        }

        return $found;
    }

    /** El contrato se anuló: lo que faltaba ya no se cobra. */
    public function close(string $dealId, string $reason): void
    {
        DB::table('sales_company_charges')->where('deal_id', $dealId)->where('status', 'PENDING')->update(['status' => 'CANCELLED', 'reason' => $reason]);
    }

    /** @param list<string> $studentIds */
    private function put(string $chargeId, array $studentIds, int $amount): void
    {
        foreach (array_chunk($studentIds, 500) as $chunk) {
            DB::table('sales_company_charge_people')->insertOrIgnore(array_map(fn (string $id): array => ['tenant_id' => $this->context->tenantId(), 'charge_id' => $chargeId, 'student_id' => $id, 'amount' => Money::text($amount)], $chunk));
        }
    }

    /** Si ya se pagó todo. */
    private function recount(string $dealId): void
    {
        $dues = DB::table('sales_company_dues')->where('deal_id', $dealId)->where('status', '<>', 'CANCELLED')->orderBy('part')->get();
        $last = $dues->where('status', 'PAID')->last();
        $isPaid = $last !== null && $dues->where('status', 'PENDING')->where('total', '>', 0)->isEmpty();
        DB::table('sales_company_deals')->where('id', $dealId)->update(['status' => $isPaid ? 'PAID' : 'OPEN', 'method' => $isPaid ? $last->method : null, 'paid_at' => $isPaid ? $last->paid_at : null]);
        if ($isPaid) {
            foreach (DB::table('sales_company_seats')->where('deal_id', $dealId)->get(['course_id', 'student_id']) as $seat) {
                event(new PaymentsCompleted((string) $seat->course_id, (string) $seat->student_id));
            }
        }
    }

    /** @param list<string> $from */
    private function locked(string $chargeId, array $from): stdClass
    {
        $this->coverage->lock();
        $charge = DB::table('sales_company_charges as c')->join('sales_company_deals as d', 'd.id', '=', 'c.deal_id')->join('sales_companies as e', 'e.id', '=', 'd.company_id')->where('c.id', $chargeId)
            ->first(['c.*', 'd.status as deal_status', 'd.title', 'd.company_id', 'e.name as company']) ?? abort(404);
        if ($charge->deal_status === 'ANNULLED' || ! in_array($charge->status, $from, true)) {
            throw ValidationException::withMessages(['due' => 'Esto ya cambió. Vuelve a abrir la página para verlo como está.']);
        }

        return $charge;
    }

    /** @param array<string, string> $more */
    private function note(string $action, stdClass $charge, array $more = []): void
    {
        $this->audit->note($action, 'company', (string) $charge->company_id, ['company' => $charge->company, 'name' => "{$charge->title} (cobro {$charge->part} de {$charge->parts})", ...$more]);
    }

    /** @return bool falso: la empresa no tiene correo */
    private function write(stdClass $due, string $when): bool
    {
        $company = DB::table('sales_companies')->where('id', $due->company_id)->sole(['name', 'email']);
        if ($company->email === null) {
            return false;
        }
        $owner = (string) DB::table('tenants')->value('name');
        $day = implode('/', array_reverse(explode('-', (string) $due->due_on)));
        $money = LocalMoney::write(...);
        $modules = DB::table('sales_company_charge_modules')->where('charge_id', $due->charge_id)->orderBy('title')->pluck('title')->all();
        $people = DB::table('sales_company_charge_people')->where('charge_id', $due->charge_id)->where('amount', '>', 0)->count();
        $how = DB::table('sales_settings')->value('instructions');
        $subject = match (true) {
            $due->due_on < $this->calendar->today() => "Venció el pago de «{$due->title}»",
            $due->due_on === $this->calendar->today() => "Hoy vence el pago de «{$due->title}»",
            default => "Vence el $day el pago de «{$due->title}»",
        };
        $body = implode("\n\n", array_filter([
            "{$company->name}: el cobro {$due->part} de {$due->parts} de «{$due->title}» es de {$money($due->total)}, por $people ".($people === 1 ? 'persona' : 'personas').". Vence el $day.",
            $modules === [] ? null : 'Con este pago se abre a su personal: '.implode(', ', $modules).'.',
            is_string($how) ? "Cómo pagar:\n$how" : null,
        ]));
        $this->outbox->add(LeadMail::TOPIC, ["company:{$due->charge_id}:{$due->due_on}:$when".($when === 'hand' ? ":{$this->calendar->today()}" : '') => ['email' => $company->email, 'subject' => $subject, 'body' => $body, 'author' => $owner, 'answer_to' => null]]);

        return true;
    }
}
