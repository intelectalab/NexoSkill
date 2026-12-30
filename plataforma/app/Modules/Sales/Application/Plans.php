<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los planes por mes que ofrece la institución: entre qué cursos se elige, cuántos y a cuánto. */
final readonly class Plans
{
    public function __construct(private TenantContext $context, private CourseSeats $seats, private Features $features, private AuditTrail $audit, private Scopes $scopes) {}

    /** Un plan se cierra si no se paga. En kínder, primaria y colegio nada se cierra por una deuda, así que no hay planes. */
    public function areOffered(): bool
    {
        return $this->features->sells() && $this->features->mayPause();
    }

    /** @return list<array{id: string, title: string, summary: string|null, price: string, included: int|null, listed: bool, ready: bool, categories: list<string>, loose: list<string>, courses: list<array{id: string, title: string}>, people: int}> ready: le quedan cursos publicados para llenar sus cupos */
    public function all(): array
    {
        return $this->context->elevate(function (): array {
            $chosen = DB::table('sales_plan_courses')->get(['plan_id', 'course_id', 'category_id'])->groupBy('plan_id');
            $scopes = $this->scopes->of('plan_id');
            /** @var list<string> $ids */
            $ids = $chosen->flatten()->pluck('course_id')->unique()->values()->all();
            $titles = $ids === [] ? [] : array_map(fn (array $c): string => $c['title'], $this->seats->brochure($ids));
            $people = DB::table('sales_subscriptions')->where('status', 'ACTIVE')->groupBy('plan_id')->selectRaw('plan_id, count(*) as people')->pluck('people', 'plan_id');

            return array_values(DB::table('sales_plans')->orderBy('price')->orderBy('title')->get()->map(function (stdClass $p) use ($chosen, $titles, $people, $scopes): array {
                $courses = array_intersect_key($titles, array_flip(($chosen->get($p->id) ?? collect())->pluck('course_id')->map(strval(...))->all()));

                return ['id' => (string) $p->id, 'title' => (string) $p->title, 'summary' => $p->summary, 'price' => (string) $p->price, 'included' => $p->included, 'listed' => (bool) $p->listed,
                    'categories' => $scopes[$p->id] ?? [], 'loose' => array_values(($chosen->get($p->id) ?? collect())->whereNull('category_id')->pluck('course_id')->map(strval(...))->all()),
                    'ready' => count($courses) >= max(1, (int) $p->included), 'courses' => array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title], array_keys($courses), array_values($courses)),
                    'people' => (int) ($people[$p->id] ?? 0)];
            })->all());
        });
    }

    /** @return list<array{id: string, title: string, summary: string|null, price: string, included: int|null, courses: list<string>}> los que se ofrecen a quien puede suscribirse */
    public function listed(): array
    {
        return ! $this->areOffered() ? [] : array_values(array_map(fn (array $p): array => ['id' => $p['id'], 'title' => $p['title'], 'summary' => $p['summary'], 'price' => $p['price'], 'included' => $p['included'], 'courses' => array_column($p['courses'], 'title')],
            array_filter($this->all(), fn (array $p): bool => $p['listed'] && $p['ready'])));
    }

    /**
     * Quien ya está suscrito conserva su precio y sus cupos.
     *
     * @param  array{title: string, summary: string|null, price: string, included: int|null, listed: bool}  $plan
     * @param  list<string>  $courseIds  los sueltos
     * @param  list<string>  $categoryIds  las categorías enteras
     */
    public function save(?string $id, array $plan, array $courseIds, array $categoryIds = []): void
    {
        $courses = $this->scopes->resolve($courseIds, $categoryIds);
        if ($courses === []) {
            throw ValidationException::withMessages(['courses' => 'Elige al menos un curso visible para los alumnos, o una categoría que tenga alguno.']);
        }
        if (count($courses) < (int) $plan['included']) {
            throw ValidationException::withMessages(['included' => 'Son más que los cursos que marcaste.']);
        }
        DB::transaction(function () use ($id, $plan, $courses, $categoryIds): void {
            $tenant = $this->context->tenantId();
            $key = $id ?? (string) Str::uuid();
            if ($id === null) {
                DB::table('sales_plans')->insert([...$plan, 'id' => $key, 'tenant_id' => $tenant]);
            } else {
                abort_if(DB::table('sales_plans')->where('id', $id)->update($plan) === 0, 404);
                DB::table('sales_plan_courses')->where('plan_id', $id)->delete();
            }
            DB::table('sales_plan_courses')->insert(array_map(fn (string $course, ?string $category): array => ['tenant_id' => $tenant, 'plan_id' => $key, 'course_id' => $course, 'category_id' => $category], array_keys($courses), array_values($courses)));
            $this->scopes->keep('plan_id', $key, $categoryIds);
            $this->audit->note('sale.plan_saved', 'plan', $key, ['name' => $plan['title'], 'price' => $plan['price']]);
        });
    }
}
