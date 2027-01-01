<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Application\Contracts\OpenCourses;
use App\Modules\Courses\Application\Contracts\PublicCourses;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Sales\Domain\ModulePlan;
use App\Modules\Sales\Domain\Money;
use App\Modules\Sales\Domain\Product;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Lo que se vende: cursos y paquetes, a cuánto y cómo se paga. */
final readonly class Offers
{
    public function __construct(private TenantContext $context, private CourseSeats $seats, private Features $features, private AuditTrail $audit, private CourseDirectory $courses, private ModuleOffers $modules, private Calendar $calendar, private OpenCourses $openCourses, private CourseCategories $categories, private Scopes $scopes, private CourseSale $sale, private PublicCourses $public) {}

    /**
     * Lo que ve quien puede comprar.
     *
     * @param  array<string, string>  $inside  los cursos donde ya está
     * @param  array<string, array{id: string, status: string}>  $orders  lo que ya pidió
     * @param  list<string>  $tried  los cursos que está probando
     * @param  bool  $open  para la página que se ve sin cuenta
     * @param  array<string, array{id: string, title: string, place: int, alone: bool}>  $waiting  los cursos llenos que espera
     * @param  bool  $web  lo de la página pública: solo los cursos que la institución marcó, tengan o no un precio
     * @return array{data: list<array<string, mixed>>, bundles: list<array<string, mixed>>, areas: list<array{name: string, drawing: string|null, parent: string|null}>}
     */
    public function catalog(array $inside, array $orders, array $tried = [], bool $open = false, array $waiting = [], bool $web = false): array
    {
        $offers = DB::table('course_offers')->where('listed', true)->where('sells_to', '<>', 'COMPANIES')->get(['course_id', 'price', 'max_parts', 'free_sections', 'mode'])->keyBy('course_id');
        // Los gratuitos se exploran junto a los que se venden: cuestan cero y se entra sin pedir nada
        $gratis = $this->openCourses->open();
        foreach (array_keys($gratis) as $id) {
            $offers[$id] = (object) ['price' => '0.00', 'max_parts' => 1, 'free_sections' => 0, 'mode' => 'WHOLE'];
        }
        $sells = ! $web || $this->features->sells();
        $public = $web ? $this->public->onWeb() : [];
        if ($web) {
            $offers = ($sells ? $offers : $offers->intersectByKeys($gratis))->intersectByKeys($public);
            foreach (array_keys(array_diff_key($public, $offers->all())) as $id) {
                $offers[$id] = self::unpriced();
            }
        }
        $bundles = $sells ? array_values(array_filter($this->bundles(), fn (array $b): bool => $b['listed'] && $b['ready'])) : [];
        /** @var list<string> $ids */
        $ids = $offers->keys()->all();
        $brochure = $ids === [] ? [] : $this->context->elevate(fn (): array => $this->seats->brochure($ids, covers: true, open: $open));
        $brochure = array_filter($brochure, fn (array $c): bool => ! $c['over']);
        $plans = [];
        foreach ($offers->where('mode', 'MODULES')->keys() as $id) {
            if (isset($brochure[$id]) && ($plan = $this->modules->plan((string) $id)) !== null) {
                // Con un módulo que ningún pago abre no se vende: alguien pagaría todo y no podría entrar
                if (! $this->modules->isReady((string) $id)) {
                    if ($web) {
                        // Afuera se anuncia igual, sin precio
                        $offers[$id] = self::unpriced();

                        continue;
                    }
                    unset($brochure[$id]);
                }
                $plans[$id] = $this->told($plan);
            }
        }
        $closed = $this->context->elevate(fn (): array => $this->seats->closed(array_keys($brochure)));

        return [
            'areas' => $this->categories->shown(),
            'data' => array_values(array_map(fn (array $c): array => [...array_diff_key($c, ['over' => true]), 'closed' => $closed[$c['id']] ?? null, 'full' => ($closed[$c['id']] ?? null) === CourseSeats::FULL, 'waiting' => $waiting[$c['id']]['place'] ?? null, 'featured' => $public[$c['id']] ?? false, 'price' => $offers[$c['id']]->price, 'parts' => $offers[$c['id']]->max_parts, 'modules' => $plans[$c['id']] ?? null, 'free' => self::free((int) $offers[$c['id']]->free_sections, $c['sections']), 'trial' => in_array($c['id'], $tried, true), 'enrolled' => isset($inside[$c['id']]), 'order' => $orders[$c['id']] ?? null, 'with_key' => $gratis[$c['id']] ?? null], $brochure)),
            'bundles' => array_map(fn (array $b): array => ['id' => $b['id'], 'title' => $b['title'], 'summary' => $b['summary'], 'price' => $b['price'], 'parts' => $b['parts'], 'courses' => array_column($b['courses'], 'title'),
                'enrolled' => array_diff_key(array_column($b['courses'], 'title', 'id'), $inside) === [], 'order' => $orders[$b['id']] ?? null], $bundles),
        ];
    }

    /** Se anuncia, pero no se compra. */
    private static function unpriced(): stdClass
    {
        return (object) ['price' => null, 'max_parts' => 1, 'free_sections' => 0, 'mode' => 'WHOLE'];
    }

    /** @return list<string> los cursos de una categoría, y de las que tiene dentro, que se ofrecen hoy */
    public function inCategory(string $category): array
    {
        $names = $this->categories->within($category);

        return array_column(array_filter($this->catalog([], [])['data'], fn (array $c): bool => in_array($c['category'], $names, true)), 'id');
    }

    /** Lo que se ofrece en el catálogo, con su precio. */
    public function listed(string $id, bool $isBundle): ?Product
    {
        $row = DB::table($isBundle ? 'course_bundles' : 'course_offers')->where($isBundle ? 'id' : 'course_id', $id)->where('listed', true)->when(! $isBundle, fn ($q) => $q->where('sells_to', '<>', 'COMPANIES'))->first(['price', 'max_parts']);
        $product = $row === null ? null : $this->any($id, $isBundle);

        if ($row === null || $product === null || ($product->plan !== null && ! $this->modules->isReady($id))) {
            return null;
        }

        return $product->plan !== null ? $product : new Product($id, $isBundle, $product->title, $product->courses, Money::cents((string) $row->price), (int) $row->max_parts);
    }

    /** Empieza a probar un curso del catálogo. Pedirlo otra vez no cambia nada. */
    public function startTrial(string $courseId, string $studentId): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($courseId, $studentId): void {
            $wanted = DB::table('course_offers')->where('course_id', $courseId)->where('listed', true)->value('free_sections');
            $course = $this->seats->brochure([$courseId])[$courseId] ?? abort(404);
            $free = self::free(is_numeric($wanted) ? (int) $wanted : 0, $course['sections']);
            abort_if($free === 0 || $course['over'], 404);
            if (! in_array($courseId, $this->seats->tried($studentId), true)) {
                $this->seats->letTry($courseId, $studentId, $free);
                $this->audit->note('sale.trial_started', 'course', $courseId, ['name' => $course['title']]);
            }
        }));
    }

    /**
     * Nunca se regala el curso entero: la última sección con contenido siempre se compra.
     *
     * @param  list<array{title: string, items: int}>  $sections
     */
    private static function free(int $wanted, array $sections): int
    {
        return max(0, min($wanted, count($sections) - 1));
    }

    /** Lo mismo aunque no esté en el catálogo: la institución vende también lo que no ofrece. */
    public function any(string $id, bool $isBundle): ?Product
    {
        $title = $isBundle ? DB::table('course_bundles')->where('id', $id)->value('title') : null;
        /** @var list<string> $ids */
        $ids = $isBundle ? DB::table('course_bundle_items')->where('bundle_id', $id)->pluck('course_id')->all() : [$id];
        $courses = array_map(fn (array $c): string => $c['title'], $this->context->elevate(fn (): array => $this->seats->brochure($ids)));

        // A un paquete no le puede faltar un curso: quien paga recibe todo
        if ($courses === [] || count($courses) < count($ids) || ($isBundle && ! is_string($title))) {
            return null;
        }
        $plan = $isBundle ? null : $this->modules->plan($id);

        return new Product($id, $isBundle, is_string($title) ? $title : (string) reset($courses), $courses, $plan?->total() ?? 0, $plan === null ? 1 : count($plan->amounts), $plan);
    }

    /** @return array<string, mixed> lo que la institución puede vender y cómo */
    public function all(): array
    {
        $offers = DB::table('course_offers')->get()->keyBy('course_id');
        $settings = DB::table('sales_settings')->first(['instructions', 'overdue']);
        $trying = $this->seats->trying();
        $without = array_map(count(...), $this->sale->without($this->seats->inside()));
        $marks = $this->public->marks();

        return [
            'data' => array_values(array_map(fn (array $c): array => ['id' => $c['id'], 'title' => $c['title'], 'price' => $offers->get($c['id'])?->price, 'parts' => $offers->get($c['id'])->max_parts ?? 1, 'listed' => (bool) $offers->get($c['id'])?->listed, ...$marks[$c['id']] ?? ['public' => false, 'featured' => false],
                'free' => $offers->get($c['id'])->free_sections ?? 0, 'sections' => count($c['sections']), 'trying' => $trying[$c['id']] ?? 0, 'without_order' => $without[$c['id']] ?? 0, 'sells_to' => $offers->get($c['id'])->sells_to ?? 'ALL',
                'modules' => $offers->get($c['id'])?->mode === 'MODULES' && ($plan = $this->modules->plan($c['id'])) !== null ? [...$this->told($plan), 'by_date' => $plan->dueBy === 'DATE' ? null : $plan->calendar($this->calendar->today(), byDate: true), 'ready' => $this->modules->isReady($c['id'])] : null], $this->seats->brochure())),
            'bundles' => $this->bundles(),
            'categories' => $this->scopes->categories(),
            'instructions' => $settings?->instructions,
            'overdue' => $settings->overdue ?? 'NO_CUT',
            'may_pause' => $this->features->mayPause(),
        ];
    }

    /** @return array<string, mixed> el precio de un curso, esté o no publicado */
    public function one(string $courseId): array
    {
        $title = $this->courses->titles([$courseId])[$courseId] ?? abort(404);
        $row = DB::table('course_offers')->where('course_id', $courseId)->first();

        return ['id' => $courseId, 'title' => $title, 'price' => $row?->price, 'parts' => $row->max_parts ?? 1, 'listed' => (bool) $row?->listed,
            'free' => $row->free_sections ?? 0, 'sections' => count($this->seats->brochure([$courseId])[$courseId]['sections'] ?? []), 'trying' => $this->seats->trying()[$courseId] ?? 0,
            'mode' => $this->features->mayPause() ? $row->mode ?? 'WHOLE' : 'WHOLE', 'sells_to' => $row->sells_to ?? 'ALL', 'may_modules' => $this->features->mayPause(), 'modules' => $this->modules->show($courseId),
            // Una cuota por módulo, antes de configurarlo
            'suggested' => $this->modules->suggested($courseId), 'count' => count($this->context->elevate(fn (): array => $this->seats->modules($courseId))['draft'])];
    }

    /** Las órdenes ya hechas conservan su monto. */
    public function save(string $courseId, string $price, int $parts, bool $listed, int $free, ?bool $public = null, ?bool $featured = null): void
    {
        $title = $this->courses->titles([$courseId])[$courseId] ?? abort(404);
        DB::transaction(function () use ($courseId, $title, $price, $parts, $listed, $free, $public, $featured): void {
            DB::table('course_offers')->upsert([['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'price' => $price, 'max_parts' => $parts, 'listed' => $listed, 'free_sections' => $free, 'mode' => 'WHOLE', 'sells_to' => 'ALL']], ['tenant_id', 'course_id'], ['price', 'max_parts', 'listed', 'free_sections', 'mode', 'sells_to']);
            $this->public->mark($courseId, $public, $featured);
            $this->audit->note('sale.price_changed', 'course', $courseId, ['name' => $title, 'price' => $price, 'listed' => $listed]);
        });
    }

    /** @param array{title: string, summary: string|null, price: string, max_parts: int, listed: bool} $bundle
     * @param  list<string>  $courseIds  los sueltos
     * @param  list<string>  $categoryIds  las categorías enteras
     */
    public function saveBundle(?string $id, array $bundle, array $courseIds, array $categoryIds = []): void
    {
        $courses = $this->scopes->resolve($courseIds, $categoryIds);
        if (count($courses) < 2) {
            throw ValidationException::withMessages(['courses' => 'Un paquete lleva al menos dos cursos visibles para los alumnos.']);
        }
        DB::transaction(function () use ($id, $bundle, $courses, $categoryIds): void {
            $tenant = $this->context->tenantId();
            $key = $id ?? (string) Str::uuid();
            if ($id === null) {
                DB::table('course_bundles')->insert([...$bundle, 'id' => $key, 'tenant_id' => $tenant]);
            } else {
                abort_if(DB::table('course_bundles')->where('id', $id)->update($bundle) === 0, 404);
                DB::table('course_bundle_items')->where('bundle_id', $id)->delete();
            }
            DB::table('course_bundle_items')->insert(array_map(fn (string $course, ?string $category): array => ['tenant_id' => $tenant, 'bundle_id' => $key, 'course_id' => $course, 'category_id' => $category], array_keys($courses), array_values($courses)));
            $this->scopes->keep('bundle_id', $key, $categoryIds);
            $this->audit->note('sale.bundle_saved', 'bundle', $key, ['name' => $bundle['title'], 'price' => $bundle['price']]);
        });
    }

    /** Ese curso no se vende a empresas. */
    public function onlyPeople(string $courseId): bool
    {
        return DB::table('course_offers')->where('course_id', $courseId)->where('sells_to', 'PEOPLE')->exists();
    }

    /** @return array<string, mixed> cómo se paga por módulos, para quien compra */
    public function told(ModulePlan $plan): array
    {
        $today = $this->calendar->today();

        return ['initial' => Money::text($plan->amounts[0]), 'start' => Money::text($plan->toStart($today)), 'calendar' => $plan->calendar($today), 'total' => Money::text($plan->total()), 'full' => Money::text($plan->full()), 'full_discount' => $plan->fullDiscount,
            'in_order' => $plan->inOrder, 'opens_unpaid' => $plan->opensUnpaid, 'paid_certificate' => $plan->paidCertificate, 'may_advance' => $plan->mayAdvance, 'due_by' => $plan->dueBy];
    }

    public function instructions(): ?string
    {
        $text = DB::table('sales_settings')->value('instructions');

        return is_string($text) ? $text : null;
    }

    public function explain(string $instructions): void
    {
        $this->set(['instructions' => $instructions], 'sale.instructions_changed');
    }

    public function onOverdue(string $policy): void
    {
        if ($policy !== 'NO_CUT' && ! $this->features->mayPause()) {
            throw ValidationException::withMessages(['overdue' => 'En kínder, primaria y colegio no se corta el acceso por una deuda.']);
        }
        $this->set(['overdue' => $policy], 'sale.overdue_changed');
    }

    /** @param array<string, string> $values */
    private function set(array $values, string $action): void
    {
        DB::transaction(function () use ($values, $action): void {
            DB::table('sales_settings')->upsert([['tenant_id' => $this->context->tenantId(), ...$values]], ['tenant_id'], array_keys($values));
            $this->audit->note($action, 'institution', $this->context->tenantId());
        });
    }

    /** @return list<array{id: string, title: string, summary: string|null, price: string, parts: int, listed: bool, ready: bool, categories: list<string>, loose: list<string>, courses: list<array{id: string, title: string}>}> ready: todos sus cursos están publicados */
    private function bundles(): array
    {
        $items = DB::table('course_bundle_items')->get(['bundle_id', 'course_id', 'category_id'])->groupBy('bundle_id');
        $scopes = $this->scopes->of('bundle_id');
        /** @var list<string> $ids */
        $ids = $items->flatten()->pluck('course_id')->unique()->values()->all();
        $titles = $ids === [] ? [] : array_map(fn (array $c): string => $c['title'], $this->context->elevate(fn (): array => $this->seats->brochure($ids)));

        return array_values(DB::table('course_bundles')->orderBy('title')->get()->map(function (stdClass $b) use ($items, $titles, $scopes): array {
            $own = ($items->get($b->id) ?? collect())->pluck('course_id')->map(strval(...))->all();
            $courses = array_intersect_key($titles, array_flip($own));

            return ['id' => (string) $b->id, 'title' => (string) $b->title, 'summary' => $b->summary, 'price' => (string) $b->price, 'parts' => (int) $b->max_parts, 'listed' => (bool) $b->listed,
                // Si se borró un curso y queda uno solo, ya no es un paquete
                'ready' => count($courses) === count($own) && count($own) > 1,
                'categories' => $scopes[$b->id] ?? [], 'loose' => array_values(($items->get($b->id) ?? collect())->whereNull('category_id')->pluck('course_id')->map(strval(...))->all()),
                'courses' => array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title], array_keys($courses), array_values($courses))];
        })->all());
    }
}
