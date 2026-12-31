<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Identity\Application\Contracts\StudentIntake;
use App\Modules\Sales\Domain\Money;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Files\UnreadableFile;
use App\Shared\Money\Country;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Las empresas que pagan los cursos de sus trabajadores. Todos entran al inscribirlos, aunque la empresa pague después:
 * quien debe es ella, no ellos.
 */
final readonly class Companies
{
    public function __construct(private TenantContext $context, private Offers $offers, private Coverage $coverage, private Calendar $calendar, private StudentIntake $intake, private StudentDirectory $people, private CourseDirectory $courses, private CourseSeats $seats, private CourseStanding $standing, private AuditTrail $audit, private CompanyCharges $charges) {}

    /** @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int}} */
    public function page(string $search, string $sort = 'name', bool $down = false): array
    {
        $like = '%'.addcslashes($search, '%_\\').'%';
        $page = DB::table('sales_companies')->when($search !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereLike('name', $like)->orWhere('tax_id', $search)
            ->orWhereExists(fn (Builder $k) => $k->from('sales_companies_contacts as k')->whereColumn('k.company_id', 'sales_companies.id')->where(fn (Builder $n) => $n->whereLike('k.name', $like)->orWhereLike('k.email', $like)->orWhereLike('k.phone', $like)))))
            ->when($sort === 'contact', fn (Builder $q) => $q->orderByRaw('(select lower(k.name) from sales_companies_contacts k where k.company_id = sales_companies.id order by k.position limit 1) '.($down ? 'desc' : 'asc').' nulls last'))
            ->orderByRaw('lower(name) '.($down && $sort === 'name' ? 'desc' : 'asc'))->paginate(25);
        /** @var list<string> $ids */
        $ids = array_column($page->items(), 'id');
        $workers = DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->whereIn('d.company_id', $ids)->where('d.status', '<>', 'ANNULLED')
            ->groupBy('d.company_id')->selectRaw('d.company_id, count(distinct s.student_id) as people')->pluck('people', 'company_id');
        $owed = DB::table('sales_company_dues')->whereIn('company_id', $ids)->where('status', 'PENDING')->where('total', '>', 0)
            ->groupBy('company_id')->selectRaw('company_id, sum(total)::text as total, coalesce(bool_or(due_on < ?), false) as late', [$this->calendar->today()])->get()->keyBy('company_id');

        $contacts = $this->contacts($ids);

        return [
            'data' => array_values(array_map(fn (stdClass $c): array => [...self::told($c, $contacts[$c->id] ?? []), 'workers' => (int) ($workers[$c->id] ?? 0), 'owed' => $owed->get($c->id)?->total, 'late' => (bool) $owed->get($c->id)?->late], $page->items())),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    /** @return array<string, mixed> la empresa, con lo que contrató y cómo va cada trabajador */
    public function find(string $id): array
    {
        $company = $this->company($id);
        $deals = DB::table('sales_company_deals')->where('company_id', $id)->orderByDesc('created_at')->get();
        $items = DB::table('sales_company_items')->whereIn('deal_id', $deals->pluck('id'))->orderBy('title')->get(['deal_id', 'title'])->groupBy('deal_id');
        $seats = DB::table('sales_company_seats')->whereIn('deal_id', $deals->pluck('id'))->get(['deal_id', 'course_id', 'student_id', 'left_on', 'informed']);
        /** @var list<string> $dealIds */
        $dealIds = $deals->pluck('id')->all();
        $charges = $this->charges->of($dealIds);
        /** @var list<string> $ids */
        $ids = $seats->pluck('student_id')->unique()->values()->all();
        $people = $this->people->describe($ids);
        $seen = $this->people->lastSeen($ids);

        $percent = [];
        foreach ($seats->whereIn('deal_id', $deals->where('status', '<>', 'ANNULLED')->pluck('id'))->pluck('course_id')->unique() as $course) {
            $percent[$course] = array_column($this->standing->of((string) $course), 'percent', 'student_id');
        }

        $byDeal = $seats->groupBy('deal_id');
        $today = $this->calendar->today();

        return [...self::told($company, $this->contacts([$company->id])[$company->id] ?? []), 'access' => $company->access_until === null ? null : ['until' => Carbon::parse($company->access_until)->toIso8601String(), 'open' => Carbon::parse($company->access_until)->isFuture(), 'seen_at' => $company->access_seen_at === null ? null : Carbon::parse($company->access_seen_at)->toIso8601String()], 'deals' => array_values($deals->map(function (stdClass $d) use ($items, $byDeal, $people, $seen, $percent, $today, $charges): array {
            $workers = [];
            foreach (($byDeal->get($d->id) ?? collect())->groupBy('student_id') as $student => $own) {
                // Sin avance: ya no está en ninguno de esos cursos
                $going = array_filter($own->map(fn (stdClass $s): ?int => $percent[$s->course_id][$student] ?? null)->all(), is_int(...));
                $workers[] = ['id' => $student, 'first_name' => $people[$student]['first_name'] ?? '', 'last_name' => $people[$student]['last_name'] ?? '', 'email' => $people[$student]['email'] ?? null, 'code' => $people[$student]['code'] ?? null,
                    'left_on' => $own->first()?->left_on, 'informed' => (bool) $own->first()?->informed, 'last_seen' => $seen[$student] ?? null, 'percent' => $going === [] ? null : intdiv(array_sum($going), count($going))];
            }
            usort($workers, fn (array $a, array $b): int => strcasecmp(Str::ascii("{$a['last_name']} {$a['first_name']}"), Str::ascii("{$b['last_name']} {$b['first_name']}")));

            return ['id' => $d->id, 'title' => $d->title, 'courses' => array_column(($items->get($d->id) ?? collect())->all(), 'title'),
                // Lo que se contrató no cambia; con quien entra o se retira, manda la suma de los cobros
                'total' => $d->by_modules ? Money::text(array_sum(array_map(fn (array $c): int => $c['status'] === 'CANCELLED' ? 0 : Money::cents((string) $c['total']), $charges[(string) $d->id] ?? []))) : $d->total, 'status' => $d->status, 'due_on' => $d->due_on, 'late' => $d->status === 'OPEN' && (($d->due_on !== null && $d->due_on < $today) || in_array(true, array_column($charges[(string) $d->id] ?? [], 'late'), true)),
                'method' => $d->method, 'reference' => $d->reference, 'reason' => $d->reason, 'at' => $d->created_at, 'paid_at' => $d->paid_at, 'workers' => $workers, 'charges' => $d->by_modules ? $charges[(string) $d->id] ?? [] : null];
        })->all())];
    }

    /**
     * @param  array{name: string, tax_id: string|null, email: string|null, phone: string|null, phone_country: string|null, written: string|null}  $data  written: el teléfono como lo escribieron, con su «+» si lo traía
     * @param  list<array{name: string, job: string|null, email: string|null, phone: string|null, phone_country: string|null, written: string|null}>  $contacts  con quiénes se habla; el primero, con quien se coordina
     */
    public function save(?string $id, array $data, array $contacts): string
    {
        try {
            return DB::transaction(function () use ($id, $data, $contacts): string {
                // El nombre del primero queda también en la empresa: lo leen los cobros
                $data['contact'] = $contacts[0]['name'] ?? null;
                $key = $id ?? (string) Str::uuid();
                $before = $id === null ? null : $this->company($id);
                $country = LocalMoney::country();
                $data['phone_full'] = Country::kept($data['phone'], $data['phone_country'], $country, $before?->phone, $before?->phone_full, $data['written']);
                unset($data['phone_country'], $data['written']);
                if ($id === null) {
                    DB::table('sales_companies')->insert([...$data, 'id' => $key, 'tenant_id' => $this->context->tenantId()]);
                } else {
                    // El enlace es de quien lee ese correo: si cambia, el anterior deja de servir
                    DB::table('sales_companies')->where('id', $id)->update([...$data, ...($before->email === $data['email'] ? [] : ['access_hash' => null, 'access_until' => null, 'access_seen_at' => null])]);
                }
                // Se escriben otra vez todos: de los que siguen se conserva de qué país era su teléfono
                /** @var array<string, string|null> $known */
                $known = DB::table('sales_companies_contacts')->where('company_id', $key)->whereNotNull('phone')->pluck('phone_full', 'phone')->all();
                DB::table('sales_companies_contacts')->where('company_id', $key)->delete();
                DB::table('sales_companies_contacts')->insert(array_map(fn (array $c, int $i): array => [...array_diff_key($c, ['phone_country' => true, 'written' => true]), 'phone_full' => Country::kept($c['phone'], $c['phone_country'], $country, array_key_exists((string) $c['phone'], $known) ? $c['phone'] : null, $known[(string) $c['phone']] ?? null, $c['written']), 'tenant_id' => $this->context->tenantId(), 'company_id' => $key, 'position' => $i], $contacts, array_keys($contacts)));
                $this->audit->note('sale.company_saved', 'company', $key, ['name' => $data['name']]);

                return $key;
            });
        } catch (UniqueConstraintViolationException $e) {
            throw ValidationException::withMessages(str_contains($e->getMessage(), 'one_tax_id') ? ['tax_id' => 'Ese RUC ya es de otra empresa de tu lista.'] : ['name' => 'Ya tienes una empresa con ese nombre.']);
        }
    }

    /** Solo la que no contrató nada: una venta no se borra. */
    public function delete(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $this->lock();
            $company = $this->company($id);
            if (DB::table('sales_company_deals')->where('company_id', $id)->exists()) {
                throw ValidationException::withMessages(['company' => 'Esta empresa ya contrató cursos: se queda en tu lista.']);
            }
            DB::table('sales_companies')->where('id', $id)->delete();
            $this->audit->note('sale.company_deleted', 'company', $id, ['name' => $company->name]);
        });
    }

    /**
     * Contrata un curso o un paquete para esos trabajadores. Si ninguna fila de la lista sirve, no se contrata nada.
     *
     * @param  array{product: string, bundle: bool, modules: bool, total: string, due_on: string|null, method: string|null, reference: string|null}  $terms  modules: con el plan de pagos del curso, por persona; el total sale de ahí
     * @param  list<string>  $studentIds  trabajadores que la empresa ya inscribió antes
     * @param  array{path: string, extension: string}|null  $sheet
     * @return array{enrolled: int, created: int, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>}
     */
    public function enroll(string $companyId, array $terms, array $studentIds, ?array $sheet, bool $informed = false): array
    {
        return $this->reading(function () use ($companyId, $terms, $studentIds, $sheet, $informed): array {
            $company = $this->company($companyId);
            $product = $this->offers->any($terms['product'], $terms['bundle']) ?? throw ValidationException::withMessages(['product_id' => 'Elige qué contrata.']);
            if (! $terms['bundle'] && $this->offers->onlyPeople($product->id)) {
                throw ValidationException::withMessages(['product_id' => 'Este curso se vende solo a personas. Puedes cambiarlo en «Venta y pagos» del curso.']);
            }
            $plan = $terms['modules'] ? $product->plan ?? throw ValidationException::withMessages(['product_id' => 'Este curso no se vende por módulos.']) : null;
            $list = $this->workers($companyId, $studentIds, $sheet);
            if ($list['ids'] === []) {
                return ['enrolled' => 0, 'created' => 0, 'errors' => $list['errors'], 'keys' => []];
            }

            $deal = (string) Str::uuid();
            $tenant = $this->context->tenantId();
            $isPaid = $terms['method'] !== null && $plan === null;
            DB::table('sales_company_deals')->insert(['id' => $deal, 'tenant_id' => $tenant, 'company_id' => $companyId, 'title' => $product->title, 'total' => $plan === null ? $terms['total'] : Money::text($plan->total() * count($list['ids'])),
                'by_modules' => $plan !== null, 'in_order' => $plan->inOrder ?? false, 'opens_unpaid' => $plan->opensUnpaid ?? false, 'may_advance' => $plan->mayAdvance ?? true, 'paid_certificate' => $plan->paidCertificate ?? false, 'status' => $isPaid ? 'PAID' : 'OPEN',
                'due_on' => $isPaid || $plan !== null ? null : $terms['due_on'], 'method' => $isPaid ? $terms['method'] : null, 'reference' => $isPaid ? $terms['reference'] : null, 'paid_at' => $isPaid ? now() : null]);
            DB::table('sales_company_items')->insert(array_map(fn (string $id, string $title): array => ['tenant_id' => $tenant, 'deal_id' => $deal, 'course_id' => $id, 'title' => $title], array_keys($product->courses), array_values($product->courses)));
            $entered = $this->seat($deal, array_keys($product->courses), $list['ids'], $informed);
            if ($plan !== null) {
                $this->charges->open($deal, $plan, $list['ids']);
                $first = DB::table('sales_company_charges')->where('deal_id', $deal)->where('part', 1)->value('id');
                $terms['method'] === null || $this->charges->pay((string) $first, $terms['method'], $terms['reference']);
            }
            $this->audit->note('sale.company_enrolled', 'company', $companyId, ['company' => $company->name, 'name' => $product->title, 'count' => $entered]);

            return ['enrolled' => $entered, 'created' => $list['created'], 'errors' => $list['errors'], 'keys' => $list['keys']];
        });
    }

    /**
     * Más trabajadores a lo ya contratado, por el mismo monto. Si se paga por módulos, cada uno suma su parte.
     *
     * @param  list<string>  $studentIds
     * @param  array{path: string, extension: string}|null  $sheet
     * @return array{enrolled: int, created: int, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>}
     */
    public function add(string $companyId, string $dealId, array $studentIds, ?array $sheet, bool $catchUp = false, bool $informed = false): array
    {
        return $this->reading(function () use ($companyId, $dealId, $studentIds, $sheet, $catchUp, $informed): array {
            $company = $this->company($companyId);
            $deal = $this->locked($companyId, $dealId, ['OPEN', 'PAID']);
            /** @var list<string> $courses */
            $courses = DB::table('sales_company_items')->where('deal_id', $dealId)->whereNotNull('course_id')->pluck('course_id')->all();
            if ($courses === []) {
                throw ValidationException::withMessages(['deal' => 'Los cursos que contrató ya no existen.']);
            }
            $list = $this->workers($companyId, $studentIds, $sheet);
            $entered = $list['ids'] === [] ? 0 : $this->seat($dealId, $courses, $list['ids'], $informed);
            $deal->by_modules && $list['ids'] !== [] && $this->charges->join($dealId, $list['ids'], $catchUp);
            $entered > 0 && $this->audit->note('sale.company_enrolled', 'company', $companyId, ['company' => $company->name, 'name' => $deal->title, 'count' => $entered]);

            return ['enrolled' => $entered, 'created' => $list['created'], 'errors' => $list['errors'], 'keys' => $list['keys']];
        });
    }

    public function remove(string $companyId, string $dealId, string $studentId): void
    {
        DB::transaction(function () use ($companyId, $dealId, $studentId): void {
            $company = $this->company($companyId);
            $deal = $this->locked($companyId, $dealId, ['OPEN', 'PAID']);
            if ($deal->by_modules) {
                // Dejó la empresa: ya no se cobra por esa persona, y conserva lo que se abrió
                $this->charges->leave($dealId, $studentId);
                $this->audit->note('sale.company_worker_left', 'company', $companyId, ['company' => $company->name, 'name' => $deal->title, 'student' => $studentId]);

                return;
            }
            $seats = DB::table('sales_company_seats')->where('deal_id', $dealId)->where('student_id', $studentId);
            $entered = $seats->clone()->where('enrolled', true)->pluck('course_id');
            abort_if($seats->delete() === 0, 404);
            foreach ($entered as $course) {
                $this->coverage->release((string) $course, $studentId);
            }
            $this->audit->note('sale.company_worker_removed', 'company', $companyId, ['company' => $company->name, 'name' => $deal->title, 'student' => $studentId]);
        });
    }

    public function pay(string $companyId, string $dealId, string $method, ?string $reference): void
    {
        DB::transaction(function () use ($companyId, $dealId, $method, $reference): void {
            $company = $this->company($companyId);
            $deal = $this->locked($companyId, $dealId, ['OPEN']);
            if ($deal->by_modules) {
                throw ValidationException::withMessages(['deal' => 'Se paga por módulos: registra cada cobro.']);
            }
            DB::table('sales_company_deals')->where('id', $dealId)->update(['status' => 'PAID', 'method' => $method, 'reference' => $reference, 'paid_at' => now()]);
            $this->audit->note('sale.company_paid', 'company', $companyId, ['company' => $company->name, 'name' => $deal->title]);
        });
    }

    /** Salen de los cursos quienes entraron por aquí; su avance se guarda. */
    public function annul(string $companyId, string $dealId, string $reason): void
    {
        DB::transaction(function () use ($companyId, $dealId, $reason): void {
            $company = $this->company($companyId);
            $deal = $this->locked($companyId, $dealId, ['OPEN', 'PAID']);
            DB::table('sales_company_deals')->where('id', $dealId)->update(['status' => 'ANNULLED', 'reason' => $reason, 'closed_at' => now()]);
            $this->charges->close($dealId, $reason);
            foreach (DB::table('sales_company_seats')->where('deal_id', $dealId)->where('enrolled', true)->get(['course_id', 'student_id']) as $seat) {
                $this->coverage->release((string) $seat->course_id, (string) $seat->student_id);
            }
            $this->audit->note('sale.company_annulled', 'company', $companyId, ['company' => $company->name, 'name' => $deal->title, 'reason' => $reason]);
        });
    }

    /**
     * @param  list<string>  $courses
     * @param  list<string>  $studentIds
     * @param  bool  $informed  la empresa les avisó de que verá su avance
     * @return int cuántos no estaban en lo contratado
     */
    private function seat(string $dealId, array $courses, array $studentIds, bool $informed): int
    {
        $tenant = $this->context->tenantId();
        $before = DB::table('sales_company_seats')->where('deal_id', $dealId)->distinct()->count('student_id');
        foreach ($courses as $course) {
            $inside = array_flip($this->courses->students($course));
            $this->seats->enroll($course, $studentIds, 'company');
            // Lo que debían por haberlos matriculado a mano lo paga ahora la empresa: su sitio pasa a depender de ella
            $inside = array_diff_key($inside, array_flip($this->coverage->forgive($course, $studentIds, Coverage::COVERED)));
            foreach (array_chunk($studentIds, 500) as $chunk) {
                $rows = array_map(fn (string $id): array => ['tenant_id' => $tenant, 'deal_id' => $dealId, 'course_id' => $course, 'student_id' => $id, 'enrolled' => ! isset($inside[$id]), 'informed' => $informed], $chunk);
                DB::table('sales_company_seats')->upsert($rows, ['tenant_id', 'deal_id', 'course_id', 'student_id'], ['enrolled' => DB::raw('sales_company_seats.enrolled or excluded.enrolled'), 'informed' => DB::raw('sales_company_seats.informed or excluded.informed')]);
            }
        }

        return DB::table('sales_company_seats')->where('deal_id', $dealId)->distinct()->count('student_id') - $before;
    }

    /**
     * @param  list<string>  $studentIds
     * @param  array{path: string, extension: string}|null  $sheet
     * @return array{ids: list<string>, created: int, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>}
     */
    private function workers(string $companyId, array $studentIds, ?array $sheet): array
    {
        /** @var list<string> $known */
        $known = DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->where('d.company_id', $companyId)->whereIn('s.student_id', $studentIds)->distinct()->pluck('s.student_id')->all();
        $list = $sheet === null ? ['ids' => [], 'created' => 0, 'errors' => [], 'keys' => []] : $this->intake->fromSheet($sheet['path'], $sheet['extension']);
        if ($known === [] && $sheet === null) {
            throw ValidationException::withMessages(['file' => 'Sube la lista de trabajadores, o elige a quienes ya inscribiste antes.']);
        }

        return [...$list, 'ids' => array_values(array_unique([...$known, ...$list['ids']]))];
    }

    /**
     * @template T
     *
     * @param  callable(): T  $save
     * @return T
     */
    private function reading(callable $save): mixed
    {
        try {
            return DB::transaction(function () use ($save): mixed {
                $this->lock();

                return $save();
            });
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['file' => 'Alguien agregó a uno de estos trabajadores al mismo tiempo. Sube la lista otra vez.']);
        }
    }

    /** El mismo turno que las órdenes: anular una venta mira si otra cubre el curso. */
    private function lock(): void
    {
        $this->coverage->lock();
    }

    private function company(string $id): stdClass
    {
        return DB::table('sales_companies')->where('id', $id)->first() ?? abort(404);
    }

    /** @param list<string> $from en qué estados se puede hacer */
    private function locked(string $companyId, string $dealId, array $from): stdClass
    {
        $this->lock();
        $deal = DB::table('sales_company_deals')->where('id', $dealId)->where('company_id', $companyId)->first() ?? abort(404);
        if (! in_array($deal->status, $from, true)) {
            throw ValidationException::withMessages(['deal' => 'Esto ya cambió. Vuelve a abrir la página para verlo como está.']);
        }

        return $deal;
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, list<array{name: string, job: string|null, email: string|null, phone: string|null, phone_full: string|null}>>
     */
    private function contacts(array $ids): array
    {
        $found = [];
        foreach (DB::table('sales_companies_contacts')->whereIn('company_id', $ids)->orderBy('position')->get() as $k) {
            $found[$k->company_id][] = ['name' => $k->name, 'job' => $k->job, 'email' => $k->email, 'phone' => $k->phone, 'phone_full' => $k->phone_full];
        }

        return $found;
    }

    /**
     * @param  list<array<string, mixed>>  $contacts
     * @return array<string, mixed>
     */
    private static function told(stdClass $c, array $contacts): array
    {
        return ['contacts' => $contacts, 'id' => $c->id, 'name' => $c->name, 'tax_id' => $c->tax_id, 'contact' => $c->contact, 'email' => $c->email, 'phone' => $c->phone, 'phone_full' => $c->phone_full];
    }
}
