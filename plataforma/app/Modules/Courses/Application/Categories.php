<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Las categorías de los cursos. El curso guarda el nombre: la base lo cambia en todos cuando se cambia aquí. */
final readonly class Categories implements CourseCategories
{
    private const int MOST = 60;

    public function __construct(private TenantContext $context) {}

    public function shown(): array
    {
        return array_map(fn (array $c): array => ['name' => $c['name'], 'drawing' => $c['drawing']], $this->all());
    }

    /** @return list<array{id: string, name: string, drawing: string|null, courses: int}> */
    public function all(): array
    {
        return array_values(DB::table('course_categories as k')->orderBy('k.position')->orderBy('k.name')
            ->get(['k.id', 'k.name', 'k.drawing', DB::raw('(select count(*) from courses c where c.tenant_id = k.tenant_id and c.category = k.name) as courses')])
            ->map(fn (object $k): array => ['id' => (string) $k->id, 'name' => (string) $k->name, 'drawing' => $k->drawing, 'courses' => (int) $k->courses])->all());
    }

    public function published(array $ids): array
    {
        $found = [];
        foreach (DB::table('course_categories')->whereIn('id', $ids)->get(['id', 'name']) as $k) {
            /** @var list<string> $courses */
            $courses = DB::table('courses')->where('category', $k->name)->where('status', 'PUBLISHED')->whereNotNull('published_version_id')->orderBy('title')->pluck('id')->all();
            $found[(string) $k->id] = $courses;
        }

        return $found;
    }

    public function students(string $id): array
    {
        /** @var list<string> */
        return DB::table('course_categories as k')->join('courses as c', 'c.category', '=', 'k.name')->join('enrollments as e', 'e.course_id', '=', 'c.id')
            ->where('k.id', $id)->where('e.status', 'ACTIVE')->distinct()->pluck('e.student_id')->all();
    }

    /** @param array{name: string, drawing?: string|null} $data */
    public function save(?string $id, array $data): void
    {
        $name = trim((string) preg_replace('/\s+/u', ' ', $data['name']));
        if ($name === '') {
            throw ValidationException::withMessages(['name' => 'Escribe el nombre, de hasta 60 letras.']);
        }
        DB::transaction(function () use ($id, $data, $name): void {
            if (DB::table('course_categories')->when($id !== null, fn ($q) => $q->where('id', '<>', $id))->whereRaw('lower(name) = lower(?)', [$name])->exists()) {
                throw ValidationException::withMessages(['name' => 'Ya tienes una categoría con ese nombre.']);
            }
            $row = ['name' => $name, 'drawing' => $data['drawing'] ?? null];
            if ($id !== null) {
                DB::table('course_categories')->where('id', $id)->update($row) === 1 || abort(404);

                return;
            }
            if (DB::table('course_categories')->count() >= self::MOST) {
                throw ValidationException::withMessages(['name' => 'Puedes tener hasta '.self::MOST.' categorías.']);
            }
            DB::table('course_categories')->insert([...$row, 'tenant_id' => $this->context->tenantId(), 'position' => (int) DB::table('course_categories')->max('position') + 1]);
        });
    }

    /** Sus cursos quedan sin categoría. La que vende algo o tiene anuncios no se elimina: se perderían sin avisar. */
    public function remove(string $id): void
    {
        try {
            DB::transaction(fn (): int => DB::table('course_categories')->where('id', $id)->delete()) === 1 || abort(404);
        } catch (QueryException $e) {
            throw $e->getCode() !== '23503' ? $e : ValidationException::withMessages(['name' => str_contains($e->getMessage(), 'announcements_category_fkey')
                ? 'Hay anuncios dirigidos a esta categoría. Elimínalos primero en «Anuncios».'
                : (str_contains($e->getMessage(), 'popups_category_fkey') ? 'Hay avisos emergentes dirigidos a esta categoría. Cámbialos primero en «Avisos emergentes».'
                : 'Hay planes o paquetes que venden esta categoría. Cámbialos primero en «Ventas y cobros».')]);
        }
    }

    /** @param list<string> $ids todas, en su nuevo orden */
    public function order(array $ids): void
    {
        DB::transaction(function () use ($ids): void {
            foreach ($ids as $position => $id) {
                DB::table('course_categories')->where('id', $id)->update(['position' => $position]);
            }
        });
    }
}
