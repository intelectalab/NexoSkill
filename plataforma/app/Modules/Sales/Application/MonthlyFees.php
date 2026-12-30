<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\MonthlyMoved;
use App\Modules\Sales\Domain\Money;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El cobro que se repite cada mes mientras alguien estudia. En un jardín o un colegio lo paga la familia y el
 * alumno no ve montos; en los demás lo paga el estudiante.
 */
final readonly class MonthlyFees
{
    /** Cuánto antes se muestra el del mes siguiente. */
    private const int AHEAD = 7;

    /** Días que da «más plazo». */
    private const int EXTRA = 7;

    private const array MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

    public function __construct(private TenantContext $context, private Features $features, private Calendar $calendar, private CourseSeats $seats, private StudentDirectory $people, private Guardianship $families, private AuditTrail $audit) {}

    /**
     * Lo que ve la institución.
     *
     * @param  'ALL'|'PAID'|'UNPAID'  $show
     * @return array<string, mixed>
     */
    public function page(string $show, string $search): array
    {
        $this->offered();

        return $this->context->elevate(function () use ($show, $search): array {
            $fee = $this->fee();
            $month = $this->month();
            $found = $search === '' ? null : array_column($this->people->search($search, limit: 200), 'id');
            $page = DB::table('monthly_charges')
                // Lo de meses anteriores sigue aquí mientras se deba
                ->where(fn (Builder $q) => $q->where('month', '>=', $month)->orWhere('status', 'PENDING'))
                ->when($found !== null, fn (Builder $q) => $q->whereIn('student_id', $found ?? []))
                ->when($show !== 'ALL', fn (Builder $q) => $q->where('status', $show === 'PAID' ? 'PAID' : 'PENDING'))
                ->orderByRaw("(status = 'PAID')")->orderBy('due_on')->orderBy('id')->paginate(25);
            $sum = DB::table('monthly_charges')->selectRaw("count(*) filter (where month = ? and status = 'PAID')::int as paid, count(*) filter (where month = ?)::int as total,
                coalesce(sum(amount) filter (where month = ? and status = 'PAID'), 0)::numeric(12,2)::text as collected, coalesce(sum(amount) filter (where month <= ? and status = 'PENDING'), 0)::numeric(12,2)::text as owed", [$month, $month, $month, $month])->sole();
            /** @var list<stdClass> $rows */
            $rows = $page->items();
            $ids = array_values(array_unique(array_column($rows, 'student_id')));
            $names = $this->people->describe($ids);
            $payers = $this->payers($ids);
            $last = DB::table('monthly_charges')->whereIn('student_id', $ids)->where('status', 'PAID')->orderBy('paid_at')->get(['student_id', 'paid_at', 'method'])->keyBy('student_id');
            $checking = $this->checking(array_column($rows, 'id'));

            return [
                'payer' => $this->features->monthlyPayer(),
                'may_pause' => $this->features->mayPause(),
                'fee' => $fee === null ? null : self::settings($fee),
                'instructions' => DB::table('sales_settings')->value('instructions'),
                // Cuándo empieza, si todavía no hay ninguno de este mes
                'first_on' => $fee !== null && $fee->is_on && (int) $sum->total === 0 ? $this->nextDue($fee) : null,
                'numbers' => ['month' => $month, 'paid' => (int) $sum->paid, 'total' => (int) $sum->total, 'collected' => (string) $sum->collected, 'owed' => (string) $sum->owed],
                'data' => array_map(fn (stdClass $c): array => [...$this->shown($c, $fee), 'student_id' => $c->student_id, 'who' => self::name($names[$c->student_id] ?? null), 'payers' => $payers[$c->student_id] ?? [],
                    'last' => isset($last[$c->student_id]) ? ['at' => $last[$c->student_id]->paid_at, 'method' => $last[$c->student_id]->method] : null, 'checking' => isset($checking[$c->id])], $rows),
                'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
            ];
        });
    }

    /** @param array{is_on: bool, name: string, amount: string, due_day: int, grace_days: int, pauses: bool} $in */
    public function save(array $in): void
    {
        $this->offered();
        $this->context->elevate(fn () => DB::transaction(function () use ($in): void {
            $was = DB::table('monthly_fees')->lockForUpdate()->first();
            $row = [...$in, 'pauses' => $in['pauses'] && $this->features->mayPause(), 'updated_at' => now()];
            DB::table('monthly_fees')->upsert([['tenant_id' => $this->context->tenantId(), ...$row]], ['tenant_id'], array_keys($row));
            $fee = $this->fee() ?? abort(500);
            if ($fee->is_on) {
                // Vale para lo que falta pagar desde este mes; nadie se atrasa por cambiar el día
                $open = DB::table('monthly_charges')->where('status', 'PENDING')->where('month', '>=', $this->month())->whereNotIn('id', $this->charging());
                $open->clone()->update(['amount' => $fee->amount, 'name' => $fee->name]);
                $open->clone()->whereRaw('month + '.((int) $fee->due_day - 1).' >= ?::date', [$this->calendar->today()])->update(['due_on' => DB::raw('month + '.((int) $fee->due_day - 1))]);
                $this->raise();
            }
            $what = match (true) {
                $fee->is_on && ! $was?->is_on => 'sale.monthly_started',
                ! $fee->is_on && $was?->is_on => 'sale.monthly_stopped',
                default => 'sale.monthly_changed',
            };
            $this->audit->note($what, 'institution', $this->context->tenantId(), ['name' => $fee->name, 'price' => $fee->amount]);
        }));
    }

    /** Pone el cobro de cada quien estudia. Correr dos veces no cobra dos veces; quien llega después de la fecha empieza el mes siguiente. */
    public function raise(): void
    {
        $fee = $this->active();
        if ($fee === null) {
            return;
        }
        $today = $this->calendar->today();
        $month = $this->month();
        $people = null;
        foreach ([$month, Carbon::parse($month)->addMonth()->toDateString()] as $i => $of) {
            $due = self::dueIn($fee, $of);
            if ($due < $today || ($i === 1 && $due > $this->calendar->today(self::AHEAD))) {
                continue;
            }
            $people ??= array_values(array_intersect($this->people->withRole('STUDENT'), $this->seats->studying()));
            foreach (array_chunk($people, 500) as $chunk) {
                DB::table('monthly_charges')->insertOrIgnore(array_map(fn (string $id): array => ['tenant_id' => $this->context->tenantId(), 'student_id' => $id, 'month' => $of, 'name' => $fee->name, 'amount' => $fee->amount, 'due_on' => $due], $chunk));
            }
        }
    }

    /** Avisa a quien paga: tres días antes, el día y al vencer. Correr dos veces no avisa dos veces. */
    public function remind(): void
    {
        $fee = $this->active();
        if ($fee === null) {
            return;
        }
        $today = $this->calendar->today();
        // Hasta una semana después: encenderlo otra vez no avisa de golpe lo de hace meses
        $due = DB::table('monthly_charges')->where('status', 'PENDING')->whereBetween('due_on', [$this->calendar->today(-7), $this->calendar->today(3)])
            ->where(fn (Builder $q) => $q->whereNull('extended_to')->orWhere('extended_to', '<', $today))->whereNotIn('id', $this->charging())->orderBy('id')->get();
        $this->tell(array_values($due->all()), fn (stdClass $c): string => $c->due_on > $today ? 'SOON' : ($c->due_on === $today ? 'TODAY' : 'LATE'), $fee);
    }

    public function collect(string $id, string $method, ?string $reference): void
    {
        $this->change($id, 'PENDING', function (stdClass $c) use ($method, $reference): void {
            DB::table('monthly_charges')->where('id', $c->id)->update(['status' => 'PAID', 'method' => $method, 'reference' => $reference, 'paid_at' => now(), 'confirmed_by' => $this->context->userId()]);
            $this->note('sale.monthly_paid', $c);
            $this->tell([$c], fn (): string => 'PAID', null);
        });
    }

    public function undo(string $id): void
    {
        $this->change($id, 'PAID', function (stdClass $c): void {
            if ($c->method === 'ONLINE') {
                throw ValidationException::withMessages(['charge' => 'Este pago entró en línea. Si corresponde, devuélvelo desde la cuenta con la que cobras.']);
            }
            DB::table('monthly_charges')->where('id', $c->id)->update(['status' => 'PENDING', 'method' => null, 'reference' => null, 'paid_at' => null, 'confirmed_by' => null]);
            $this->note('sale.monthly_unpaid', $c);
        });
    }

    public function extend(string $id): void
    {
        $this->change($id, 'PENDING', function (stdClass $c): void {
            // Si todavía no vence, los días se suman a su fecha
            $to = Carbon::parse(max($this->calendar->today(), $c->due_on))->addDays(self::EXTRA)->toDateString();
            DB::table('monthly_charges')->where('id', $c->id)->update(['extended_to' => $to]);
            $this->note('sale.monthly_extended', $c, ['due' => Carbon::parse($to)->format('d/m/Y')]);
        });
    }

    /**
     * Lo de un alumno, para quien paga. Quien llama ya comprobó que es suyo.
     *
     * @param  array{least: string, most: string}|null  $online  entre cuánto y cuánto se puede pagar en línea
     * @return array{on: bool, instructions: string|null, due: list<array<string, mixed>>, history: list<array<string, mixed>>}
     */
    public function of(string $studentId, ?array $online): array
    {
        return $this->context->elevate(function () use ($studentId, $online): array {
            $fee = $this->active();
            if ($fee === null) {
                return ['on' => false, 'instructions' => null, 'due' => [], 'history' => []];
            }
            $rows = DB::table('monthly_charges')->where('student_id', $studentId)->orderBy('month')->get();
            $checking = $this->checking(array_values($rows->pluck('id')->all()));
            $shown = fn (stdClass $c): array => [...$this->shown($c, $fee), 'checking' => isset($checking[$c->id]), 'online' => $c->status === 'PENDING' && ! isset($checking[$c->id]) && OnlinePayments::covers((string) $c->amount, $online)];

            return [
                'on' => true,
                'instructions' => DB::table('sales_settings')->value('instructions'),
                'due' => array_values($rows->where('status', 'PENDING')->map($shown)->all()),
                'history' => array_values($rows->where('status', 'PAID')->sortByDesc('month')->map($shown)->all()),
            ];
        });
    }

    /**
     * Lo que se le va a cobrar en línea. Que sea de ese alumno va en la consulta.
     *
     * @return array{total: string, title: string}
     */
    public function payable(string $id, string $studentId): array
    {
        return $this->context->elevate(function () use ($id, $studentId): array {
            abort_if($this->active() === null, 404);
            $c = DB::table('monthly_charges')->where('id', $id)->where('student_id', $studentId)->first() ?? abort(404);
            if ($c->status !== 'PENDING') {
                throw ValidationException::withMessages(['order' => 'Este mes ya está pagado.']);
            }

            return ['total' => (string) $c->amount, 'title' => self::title($c)];
        });
    }

    /** Ese mes es de ese alumno. */
    public function belongs(string $id, string $studentId): void
    {
        abort_unless($this->context->elevate(fn (): bool => DB::table('monthly_charges')->where('id', $id)->where('student_id', $studentId)->exists()), 404);
    }

    /** Aparta el mes para cobrarlo en línea: nadie lo registra a mano mientras tanto. */
    public function hold(string $id): void
    {
        $this->locked($id, 'PENDING');
    }

    /** La pasarela cobró. Si alguien lo registró a mano a la vez, manda lo que dice la pasarela. */
    public function paidOnline(string $id, string $chargeId): void
    {
        $c = DB::table('monthly_charges')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        DB::table('monthly_charges')->where('id', $id)->update(['status' => 'PAID', 'method' => 'ONLINE', 'reference' => $chargeId, 'paid_at' => now(), 'confirmed_by' => null]);
        $this->note('sale.monthly_paid_online', $c);
        $this->tell([$c], fn (): string => 'PAID', null);
    }

    /** ¿Su acceso está en pausa? Nunca donde estudian menores. */
    public function pauses(string $studentId): bool
    {
        $fee = $this->active();
        if ($fee === null || ! $fee->pauses || ! $this->features->mayPause()) {
            return false;
        }

        return DB::table('monthly_charges')->where('student_id', $studentId)->where('status', 'PENDING')->whereNotIn('id', $this->charging())
            ->where('due_on', '<', $this->calendar->today(-(int) $fee->grace_days))->where(fn (Builder $q) => $q->whereNull('extended_to')->orWhere('extended_to', '<', $this->calendar->today()))->exists();
    }

    /**
     * Los que vencen entre esos días, para el calendario.
     *
     * @param  list<string>|null  $students  null: todos
     * @return list<array{id: string, day: string, title: string}>
     */
    public function dates(?array $students, string $from, string $until): array
    {
        return $this->context->elevate(function () use ($students, $from, $until): array {
            if ($this->active() === null) {
                return [];
            }
            $rows = DB::table('monthly_charges')->where('status', 'PENDING')->where('due_on', '>=', $from)->where('due_on', '<', $until);
            if ($students !== null) {
                return array_values($rows->whereIn('student_id', $students)->orderBy('due_on')->get()->map(fn (stdClass $c): array => ['id' => $c->id, 'day' => $c->due_on, 'title' => 'Vence: '.self::title($c)])->all());
            }

            return array_values($rows->groupBy('due_on')->orderBy('due_on')->selectRaw('due_on, count(*)::int as total')->get()
                ->map(fn (stdClass $d): array => ['id' => "mes-{$d->due_on}", 'day' => $d->due_on, 'title' => $d->total === 1 ? 'Vence 1 mensualidad' : "Vencen {$d->total} mensualidades"])->all());
        });
    }

    /** @return (stdClass&object{is_on: bool, name: string, amount: string, due_day: int, grace_days: int, pauses: bool})|null la que está encendida */
    private function active(): ?stdClass
    {
        $fee = $this->features->monthlyPayer() === null ? null : $this->fee();

        return $fee?->is_on ? $fee : null;
    }

    /** @return (stdClass&object{is_on: bool, name: string, amount: string, due_day: int, grace_days: int, pauses: bool})|null */
    private function fee(): ?stdClass
    {
        /** @var (stdClass&object{is_on: bool, name: string, amount: string, due_day: int, grace_days: int, pauses: bool})|null */
        return DB::table('monthly_fees')->first();
    }

    private function offered(): void
    {
        abort_if($this->features->monthlyPayer() === null, 404);
    }

    private function change(string $id, string $from, \Closure $do): void
    {
        $this->offered();
        $this->context->elevate(fn () => DB::transaction(fn () => $do($this->locked($id, $from))));
    }

    private function locked(string $id, string $from): stdClass
    {
        $c = DB::table('monthly_charges')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        if ($c->status !== $from) {
            throw ValidationException::withMessages(['charge' => 'Este cobro ya cambió. Vuelve a abrir la página para verlo como está.']);
        }
        if ($this->checking([$id]) !== []) {
            throw ValidationException::withMessages(['charge' => 'Hay un pago en línea que se está comprobando. Espera unos minutos.']);
        }

        return $c;
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, true> los que tienen un pago en línea por confirmar
     */
    private function checking(array $ids): array
    {
        /** @var list<string> $found */
        $found = $this->charging()->whereIn('monthly_id', $ids)->pluck('monthly_id')->all();

        return array_fill_keys($found, true);
    }

    private function charging(): Builder
    {
        return DB::table('online_payments')->where('status', 'SENT')->whereNotNull('monthly_id')->select('monthly_id');
    }

    /** @return array<string, mixed> */
    private function shown(stdClass $c, ?stdClass $fee): array
    {
        return ['id' => $c->id, 'month' => $c->month, 'name' => $c->name, 'amount' => $c->amount, 'due_on' => $c->due_on, 'extended_to' => $c->extended_to, 'state' => $this->state($c, $fee), 'paid_at' => $c->paid_at, 'method' => $c->method];
    }

    /** @return 'PAID'|'DUE'|'EXTENDED'|'LATE'|'PAUSED' */
    private function state(stdClass $c, ?stdClass $fee): string
    {
        $today = $this->calendar->today();

        return match (true) {
            $c->status === 'PAID' => 'PAID',
            $c->extended_to !== null && $c->extended_to >= $today => 'EXTENDED',
            $c->due_on >= $today => 'DUE',
            $fee !== null && $fee->is_on && $fee->pauses && $this->features->mayPause() && $c->due_on < $this->calendar->today(-(int) $fee->grace_days) => 'PAUSED',
            default => 'LATE',
        };
    }

    /**
     * @param  list<stdClass>  $charges
     * @param  \Closure(stdClass): string  $what
     */
    private function tell(array $charges, \Closure $what, ?stdClass $fee): void
    {
        if ($charges === []) {
            return;
        }
        $ids = array_values(array_unique(array_column($charges, 'student_id')));
        $byFamily = $this->features->monthlyPayer() === 'FAMILY';
        $families = $byFamily ? $this->familiesBy($ids) : [];
        $names = $byFamily ? $this->people->describe($ids) : [];
        $stops = $fee !== null && $fee->pauses && $this->features->mayPause();
        foreach ($charges as $c) {
            $to = $byFamily ? $families[$c->student_id] ?? [] : [(string) $c->student_id];
            /** @var 'SOON'|'TODAY'|'LATE'|'PAID' $state */
            $state = $what($c);
            $event = new MonthlyMoved((string) $c->id, $to, self::title($c), $byFamily ? ($names[$c->student_id]['first_name'] ?? null) : null, (string) $c->amount, (string) $c->due_on, $state,
                $stops ? Carbon::parse($c->due_on)->addDays((int) $fee->grace_days + 1)->toDateString() : null);
            $to === [] || DB::afterCommit(fn () => event($event));
        }
    }

    /**
     * @param  list<string>  $students
     * @return array<string, list<string>> el nombre de sus familias, donde pagan ellas
     */
    private function payers(array $students): array
    {
        if ($this->features->monthlyPayer() !== 'FAMILY' || $students === []) {
            return [];
        }
        $families = $this->familiesBy($students);
        $names = $this->people->describe(array_values(array_unique(array_merge(...array_values($families)))));

        return array_map(fn (array $ids): array => array_values(array_filter(array_map(fn (string $id): string => self::name($names[$id] ?? null), $ids))), $families);
    }

    /**
     * @param  list<string>  $students
     * @return array<string, list<string>> por alumno, sus familias confirmadas
     */
    private function familiesBy(array $students): array
    {
        $families = [];
        foreach ($this->families->familiesOf($students) as $guardian => $children) {
            foreach ($children as $child) {
                $families[$child][] = (string) $guardian;
            }
        }

        return $families;
    }

    /** @param array<string, mixed> $more */
    private function note(string $action, stdClass $c, array $more = []): void
    {
        $this->audit->note($action, 'person', $c->student_id, ['name' => self::title($c), 'price' => $c->amount, 'student' => $c->student_id, ...$more]);
    }

    /** @param stdClass&object{due_day: int} $fee */
    private function nextDue(stdClass $fee): string
    {
        $due = self::dueIn($fee, $this->month());

        return $due >= $this->calendar->today() ? $due : self::dueIn($fee, Carbon::parse($this->month())->addMonth()->toDateString());
    }

    private function month(): string
    {
        return substr($this->calendar->today(), 0, 7).'-01';
    }

    /** @param stdClass&object{due_day: int} $fee */
    private static function dueIn(stdClass $fee, string $month): string
    {
        return substr($month, 0, 8).str_pad((string) $fee->due_day, 2, '0', STR_PAD_LEFT);
    }

    /** «Pensión de enero» */
    private static function title(stdClass $c): string
    {
        return "{$c->name} de ".self::MONTHS[(int) substr($c->month, 5, 2) - 1];
    }

    /** @param array{first_name: string, last_name: string}|null $person */
    private static function name(?array $person): string
    {
        return $person === null ? '' : trim("{$person['first_name']} {$person['last_name']}");
    }

    /** @return array{is_on: bool, name: string, amount: string, due_day: int, grace_days: int, pauses: bool} */
    private static function settings(stdClass $fee): array
    {
        return ['is_on' => $fee->is_on, 'name' => $fee->name, 'amount' => Money::text(Money::cents((string) $fee->amount)), 'due_day' => $fee->due_day, 'grace_days' => $fee->grace_days, 'pauses' => $fee->pauses];
    }
}
