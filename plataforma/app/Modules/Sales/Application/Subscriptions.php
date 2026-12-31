<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\PlanEnded;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Quién está suscrito a un plan por mes, hasta cuándo y con qué cursos. Los pagos son órdenes: aquí solo se sabe qué
 * abren y qué cierran. Lo llama siempre alguien que ya comprobó quién pregunta.
 */
final readonly class Subscriptions
{
    /** Días que se esperan después de la fecha de pago. */
    public const int GRACE = 3;

    public function __construct(private TenantContext $context, private Plans $plans, private CourseDirectory $courses, private CourseSeats $seats, private Coverage $coverage, private Calendar $calendar, private StudentDirectory $people, private AuditTrail $audit) {}

    /** La suscripción que falta pagar. Si pidió otro plan antes y no lo pagó, ese queda cerrado. */
    public function start(string $studentId, string $planId, bool $anyPlan): stdClass
    {
        $plan = collect($this->plans->all())->firstWhere('id', $planId);
        abort_if($plan === null || ! $plan['ready'] || ! $this->plans->areOffered() || (! $anyPlan && ! $plan['listed']), 404);
        $live = $this->live($studentId);
        if ($live?->status === 'ACTIVE') {
            throw ValidationException::withMessages(['plan' => $anyPlan ? 'Ya tiene un plan. Podrá tomar otro cuando ese termine.' : 'Ya tienes un plan. Podrás tomar otro cuando ese termine.']);
        }
        if ($live !== null) {
            if ($live->plan_id === $planId) {
                return $live;
            }
            $this->closeOpenOrder($live);
            $this->end($live, unpaid: false, tell: false);
        }
        $id = (string) Str::uuid();
        DB::table('sales_subscriptions')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'student_id' => $studentId, 'plan_id' => $planId, 'title' => $plan['title'], 'price' => $plan['price'], 'included' => $plan['included']]);

        return $this->live($studentId) ?? abort(404);
    }

    /** Pagó un mes. El día de pago no se corre aunque pague unos días tarde. */
    public function paid(string $id): void
    {
        $s = $this->locked($id);
        $start = $s->started_on ?? $this->calendar->today();
        DB::table('sales_subscriptions')->where('id', $id)->update(['status' => 'ACTIVE', 'started_on' => $start, 'months' => $s->months + 1, 'renews_on' => $this->calendar->monthsAfter($start, $s->months + 1), 'cancelling' => false]);
    }

    /** Se cerró la orden de un mes. */
    public function orderClosed(string $id, bool $wasPaid): void
    {
        $s = $this->locked($id);
        if ($s->status === 'ENDED') {
            return;
        }
        if ($s->status === 'PENDING') {
            $this->end($s, unpaid: false, tell: false);
        } elseif (! $wasPaid) {
            // Lo que ya pagó lo sigue usando
            DB::table('sales_subscriptions')->where('id', $id)->update(['cancelling' => true]);
        } else {
            $this->closeOpenOrder($s);
            $until = $this->calendar->monthsAfter((string) $s->started_on, $s->months - 1);
            if ($until <= $this->calendar->today()) {
                $this->end($s, unpaid: false, tell: false);
            } else {
                // Se anuló un mes que había adelantado: el que corre sigue pagado
                DB::table('sales_subscriptions')->where('id', $id)->update(['months' => $s->months - 1, 'renews_on' => $until, 'cancelling' => true]);
            }
        }
    }

    /**
     * Elige un curso de su plan, o cambia uno por otro.
     *
     * @param  string|null  $insteadOf  el curso que deja
     */
    public function choose(string $studentId, string $courseId, ?string $insteadOf): void
    {
        DB::transaction(function () use ($studentId, $courseId, $insteadOf): void {
            $s = $this->active($studentId);
            $mine = DB::table('sales_subscription_courses')->where('subscription_id', $s->id)->whereNull('replaced_on');
            if (! isset($this->options($s)[$courseId])) {
                throw ValidationException::withMessages(['course_id' => 'Elige un curso de tu plan.']);
            }
            if (isset($this->courses->attended($studentId)[$courseId])) {
                throw ValidationException::withMessages(['course_id' => 'Ya estás en ese curso: elige otro.']);
            }
            if ($insteadOf !== null) {
                $old = $mine->clone()->where('course_id', $insteadOf)->first() ?? throw ValidationException::withMessages(['instead' => 'Elige cuál dejas.']);
                if (! $this->mayChange($s)) {
                    throw ValidationException::withMessages(['instead' => 'Ya cambiaste un curso este mes. Podrás cambiar otro cuando se renueve tu plan.']);
                }
                DB::table('sales_subscription_courses')->where('id', $old->id)->update(['replaced_on' => $this->calendar->today()]);
                $old->enrolled && $this->coverage->release($insteadOf, $studentId);
            } elseif ($s->included !== null && count($this->chosen([$s->id])[$s->id] ?? []) >= $s->included) {
                throw ValidationException::withMessages(['course_id' => 'Ya elegiste todos los cursos que incluye tu plan.']);
            }
            $entered = $this->seats->enroll($courseId, [$studentId], 'plan') > 0;
            $entered = $this->coverage->forgive($courseId, [$studentId], Coverage::COVERED) !== [] || $entered;
            DB::table('sales_subscription_courses')->insert(['tenant_id' => $this->context->tenantId(), 'subscription_id' => $s->id, 'course_id' => $courseId, 'enrolled' => $entered, 'chosen_on' => $this->calendar->today()]);
        });
    }

    /** No se renueva: sigue hasta el día de pago. Vale para quien está suscrito y para la institución. */
    public function cancel(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $s = $this->locked($id);
            if ($s->status !== 'ACTIVE') {
                throw ValidationException::withMessages(['plan' => 'Este plan ya no está activo.']);
            }
            $this->closeOpenOrder($s);
            DB::table('sales_subscriptions')->where('id', $id)->update(['cancelling' => true]);
            $this->audit->note('sale.plan_cancelled', 'subscription', $id, ['name' => $s->title, 'student' => $s->student_id]);
        });
    }

    public function resume(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $s = $this->locked($id);
            if ($s->status !== 'ACTIVE') {
                throw ValidationException::withMessages(['plan' => 'Este plan ya terminó. Puedes tomar otro.']);
            }
            DB::table('sales_subscriptions')->where('id', $id)->update(['cancelling' => false]);
        });
    }

    /** Sale de los cursos a los que entró por el plan; su avance se guarda. */
    public function end(stdClass $s, bool $unpaid, bool $tell = true): void
    {
        DB::table('sales_subscriptions')->where('id', $s->id)->update(['status' => 'ENDED', 'ended_at' => now()]);
        foreach (DB::table('sales_subscription_courses')->where('subscription_id', $s->id)->whereNull('replaced_on')->where('enrolled', true)->pluck('course_id') as $course) {
            $this->coverage->release((string) $course, (string) $s->student_id);
        }
        $tell && DB::afterCommit(fn () => event(new PlanEnded((string) $s->id, (string) $s->student_id, (string) $s->title, $unpaid)));
    }

    public function live(string $studentId): ?stdClass
    {
        return DB::table('sales_subscriptions')->where('student_id', $studentId)->where('status', '<>', 'ENDED')->first();
    }

    /** @return array<string, mixed>|null su plan, con lo que eligió y lo que puede elegir */
    public function mine(string $studentId): ?array
    {
        $s = $this->live($studentId);
        if ($s === null) {
            return null;
        }
        $chosen = $this->chosen([$s->id])[$s->id] ?? [];
        $options = array_diff_key($this->options($s), $this->courses->attended($studentId), array_column($chosen, 'title', 'id'));

        return ['id' => $s->id, 'title' => $s->title, 'price' => $s->price, 'included' => $s->included, 'status' => $s->status, 'renews_on' => $s->renews_on, 'late' => $s->status === 'ACTIVE' && $s->renews_on < $this->calendar->today(), 'cancelling' => $s->cancelling,
            'may_change' => $s->included !== null && $this->mayChange($s), 'courses' => $chosen, 'options' => array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title], array_keys($options), array_values($options))];
    }

    /** @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int}} */
    public function page(string $status, string $search): array
    {
        $page = DB::table('sales_subscriptions')->where('status', $status)->when($status === 'ENDED', fn (Builder $q) => $q->where('months', '>', 0)->orderByDesc('ended_at'), fn (Builder $q) => $q->orderBy('renews_on')->orderBy('created_at'))
            ->when($search !== '', fn (Builder $q) => $q->whereIn('student_id', array_column($this->people->search($search, limit: 200), 'id')))->orderBy('id')->paginate(25);
        $rows = $page->items();
        $people = $this->people->describe(array_values(array_unique(array_column($rows, 'student_id'))));
        $chosen = $this->chosen(array_column($rows, 'id'));
        $today = $this->calendar->today();

        return [
            'data' => array_values(array_map(fn (stdClass $s): array => ['id' => $s->id, 'who' => trim(($people[$s->student_id]['first_name'] ?? '').' '.($people[$s->student_id]['last_name'] ?? '')), 'title' => $s->title, 'price' => $s->price, 'included' => $s->included, 'status' => $s->status,
                'renews_on' => $s->renews_on, 'late' => $s->status === 'ACTIVE' && $s->renews_on < $today, 'cancelling' => $s->cancelling, 'ended_at' => $s->ended_at, 'courses' => array_column($chosen[$s->id] ?? [], 'title')], $rows)),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    public function locked(string $id): stdClass
    {
        $this->coverage->lock();

        return DB::table('sales_subscriptions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
    }

    /** Si avisó que pagó, o se está cobrando, hay que esperar a que se resuelva. */
    public function isSettling(string $id): bool
    {
        return DB::table('sales_orders as o')->where('o.subscription_id', $id)->where(fn (Builder $q) => $q->where('o.status', 'REVIEW')
            ->orWhere(fn (Builder $w) => $w->where('o.status', 'PENDING')->whereExists(fn (Builder $p) => $p->from('online_payments as p')->whereColumn('p.order_id', 'o.id')->where('p.status', 'SENT'))))->exists();
    }

    public function closeOpenOrder(stdClass $s): void
    {
        if ($this->isSettling((string) $s->id)) {
            throw ValidationException::withMessages(['plan' => 'Hay un pago de este plan por confirmar. Espera a que se confirme.']);
        }
        DB::table('sales_orders')->where('subscription_id', $s->id)->where('status', 'PENDING')->update(['status' => 'CANCELLED', 'closed_at' => now()]);
    }

    private function active(string $studentId): stdClass
    {
        $this->coverage->lock();
        $s = $this->live($studentId);

        return $s?->status === 'ACTIVE' ? $s : throw ValidationException::withMessages(['plan' => 'Tu plan todavía no está activo.']);
    }

    private function mayChange(stdClass $s): bool
    {
        return ! DB::table('sales_subscription_courses')->where('subscription_id', $s->id)->where('replaced_on', '>=', $this->monthStart($s))->exists();
    }

    /** Desde cuándo corre el mes de ahora, aunque haya pagado otros por adelantado. */
    private function monthStart(stdClass $s): string
    {
        $month = 0;
        while ($month + 1 < $s->months && $this->calendar->monthsAfter((string) $s->started_on, $month + 1) <= $this->calendar->today()) {
            $month++;
        }

        return $this->calendar->monthsAfter((string) $s->started_on, $month);
    }

    /** @return array<string, string> los cursos publicados de ese plan, por su nombre */
    private function options(stdClass $s): array
    {
        /** @var list<string> $ids */
        $ids = DB::table('sales_plan_courses')->where('plan_id', $s->plan_id)->pluck('course_id')->all();

        return $ids === [] ? [] : array_map(fn (array $c): string => $c['title'], $this->seats->brochure($ids));
    }

    /**
     * @param  array<int, string>  $ids
     * @return array<string, list<array{id: string, title: string}>>
     */
    private function chosen(array $ids): array
    {
        $rows = DB::table('sales_subscription_courses')->whereIn('subscription_id', $ids)->whereNull('replaced_on')->orderBy('chosen_on')->get(['subscription_id', 'course_id']);
        /** @var list<string> $courses */
        $courses = $rows->pluck('course_id')->unique()->values()->all();
        $titles = $courses === [] ? [] : array_map(fn (array $c): string => $c['title'], $this->seats->brochure($courses));
        $chosen = [];
        foreach ($rows as $row) {
            isset($titles[$row->course_id]) && $chosen[(string) $row->subscription_id][] = ['id' => (string) $row->course_id, 'title' => $titles[$row->course_id]];
        }

        return $chosen;
    }
}
