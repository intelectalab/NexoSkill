<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Qué cursos lleva algo que se vende: cursos sueltos, categorías enteras o las dos cosas. El mismo control en planes, paquetes,
 * cupones y rutas. En un plan o un paquete, los cursos que se publiquen después en esa categoría entran solos.
 */
final readonly class Scopes
{
    public function __construct(private TenantContext $context, private CourseSeats $seats, private CourseCategories $categories) {}

    /**
     * Los cursos publicados que resultan, con la categoría por la que entró cada uno. Null: elegido suelto.
     *
     * @param  list<string>  $courseIds
     * @param  list<string>  $categoryIds
     * @return array<string, string|null>
     */
    public function resolve(array $courseIds, array $categoryIds): array
    {
        if (count($this->seats->brochure($courseIds)) < count($courseIds)) {
            throw ValidationException::withMessages(['courses' => 'Elige cursos visibles para los alumnos.']);
        }
        $inside = $this->categories->published($categoryIds);
        if (count($inside) < count($categoryIds)) {
            throw ValidationException::withMessages(['categories' => 'Una de esas categorías ya no existe.']);
        }
        $found = [];
        foreach ($inside as $category => $courses) {
            foreach ($courses as $course) {
                $found[$course] = $category;
            }
        }

        // Quien está suelto y además en la categoría se queda aunque la categoría se quite
        return [...$found, ...array_fill_keys($courseIds, null)];
    }

    /** @return list<array{id: string, name: string, courses: list<string>}> cada categoría con sus cursos publicados, para elegirla entera */
    public function categories(): array
    {
        $all = array_column($this->categories->all(), 'name', 'id');
        $inside = $this->categories->published(array_map(strval(...), array_keys($all)));

        return array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name, 'courses' => $inside[$id] ?? []], array_map(strval(...), array_keys($all)), array_values($all));
    }

    /**
     * @param  'plan_id'|'bundle_id'  $owner
     * @param  list<string>  $categoryIds
     */
    public function keep(string $owner, string $id, array $categoryIds): void
    {
        DB::table('sales_scopes')->where($owner, $id)->delete();
        DB::table('sales_scopes')->insert(array_map(fn (string $category): array => ['tenant_id' => $this->context->tenantId(), 'category_id' => $category, $owner => $id], $categoryIds));
    }

    /**
     * @param  'plan_id'|'bundle_id'  $owner
     * @return array<string, list<string>> por plan o paquete, sus categorías
     */
    public function of(string $owner): array
    {
        $found = [];
        foreach (DB::table('sales_scopes')->whereNotNull($owner)->get([$owner, 'category_id']) as $s) {
            $found[$s->$owner][] = $s->category_id;
        }

        return $found;
    }
}
