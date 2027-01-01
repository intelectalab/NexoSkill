<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Domain\AlikeNames;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las categorías de los cursos. El curso guarda el nombre: la base lo cambia en todos cuando se cambia aquí. */
final readonly class Categories implements CourseCategories
{
    private const int MOST = 100;

    public function __construct(private TenantContext $context, private AuditTrail $audit) {}

    public function shown(): array
    {
        $all = $this->all();
        $names = array_column($all, 'name', 'id');

        return array_map(fn (array $c): array => ['name' => $c['name'], 'drawing' => $c['drawing'], 'parent' => $c['parent'] === null ? null : $names[$c['parent']]], $all);
    }

    public function all(): array
    {
        $rows = DB::table('course_categories as k')->leftJoin('course_categories as p', 'p.id', '=', 'k.parent_id')
            // Cada una debajo de la que la contiene
            ->orderByRaw('coalesce(p.position, k.position), coalesce(p.name, k.name), k.parent_id is not null, k.position, k.name')
            ->get(['k.id', 'k.name', 'k.drawing', 'k.parent_id', 'p.name as mother', DB::raw('(select count(*) from courses c where c.tenant_id = k.tenant_id and c.category = k.name) as courses')]);

        return array_values($rows->map(fn (stdClass $k): array => ['id' => (string) $k->id, 'name' => (string) $k->name, 'path' => $k->mother === null ? (string) $k->name : "{$k->mother} › {$k->name}",
            'parent' => $k->parent_id === null ? null : (string) $k->parent_id, 'drawing' => $k->drawing, 'courses' => (int) $k->courses])->all());
    }

    public function published(array $ids): array
    {
        $found = [];
        foreach (DB::table('course_categories')->whereIn('id', $ids)->pluck('id') as $id) {
            /** @var list<string> $courses */
            $courses = DB::table('courses')->whereIn('category', self::branch((string) $id))->where('status', 'PUBLISHED')->whereNotNull('published_version_id')->orderBy('title')->pluck('id')->all();
            $found[(string) $id] = $courses;
        }

        return $found;
    }

    public function students(string $id): array
    {
        /** @var list<string> */
        return DB::table('courses as c')->join('enrollments as e', 'e.course_id', '=', 'c.id')
            ->whereIn('c.category', self::branch($id))->where('e.status', 'ACTIVE')->distinct()->pluck('e.student_id')->all();
    }

    public function within(string $name): array
    {
        $id = DB::table('course_categories')->where('name', $name)->value('id');

        /** @var list<string> */
        return is_string($id) ? self::branch($id)->pluck('name')->all() : [$name];
    }

    /** El nombre de una categoría y los de las que tiene dentro. */
    private static function branch(string $id): Builder
    {
        return DB::table('course_categories')->where(fn (Builder $q) => $q->where('id', $id)->orWhere('parent_id', $id))->select('name');
    }

    /**
     * Las que se llaman casi igual.
     *
     * @return list<array{id: string, name: string, path: string, courses: int}> vacía si ya existe una con ese mismo nombre
     */
    public function alike(string $name): array
    {
        $name = self::clean($name);
        $all = $this->all();
        if (in_array(mb_strtolower($name), array_map(mb_strtolower(...), array_column($all, 'name')), true)) {
            return [];
        }

        return array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['name'], 'path' => $c['path'], 'courses' => $c['courses']], array_values(array_filter($all, fn (array $c): bool => AlikeNames::are($c['name'], $name))));
    }

    /** @param list<array{id: string, name: string, path: string, courses: int}> $alike */
    public static function told(array $alike): string
    {
        return 'Ya existe '.implode(' y ', array_map(fn (array $c): string => "«{$c['path']}» ".match ($c['courses']) {
            0 => 'sin cursos', 1 => 'con 1 curso', default => "con {$c['courses']} cursos"
        }, array_slice($alike, 0, 3))).'.';
    }

    /** Un curso también crea su categoría al escribirla: se pregunta igual que en la lista. */
    public function checkNew(string $name): void
    {
        if (($alike = $this->alike($name)) !== []) {
            throw ValidationException::withMessages(['category' => self::told($alike).' Elige esa, o créala igual desde la lista de categorías.']);
        }
    }

    private static function clean(string $name): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', $name));
    }

    /**
     * @param  array{name: string, drawing?: string|null, parent?: string|null}  $data  sin `parent`, se queda donde está
     * @return string el nombre como quedó
     */
    public function save(?string $id, array $data): string
    {
        $name = self::clean($data['name']);
        if ($name === '') {
            throw ValidationException::withMessages(['name' => 'Escribe el nombre, de hasta 60 letras.']);
        }
        DB::transaction(function () use ($id, $data, $name): void {
            if (DB::table('course_categories')->when($id !== null, fn (Builder $q) => $q->where('id', '<>', $id))->whereRaw('lower(name) = lower(?)', [$name])->exists()) {
                throw ValidationException::withMessages(['name' => $id === null ? 'Ya tienes una categoría con ese nombre.' : 'Ya tienes otra categoría con ese nombre. Si son la misma, únelas.']);
            }
            $row = ['name' => $name, 'drawing' => $data['drawing'] ?? null];
            if (array_key_exists('parent', $data)) {
                $this->checkParent($id, $data['parent']);
                $row['parent_id'] = $data['parent'];
            }
            if ($id !== null) {
                DB::table('course_categories')->where('id', $id)->update($row) === 1 || abort(404);

                return;
            }
            if (DB::table('course_categories')->count() >= self::MOST) {
                throw ValidationException::withMessages(['name' => 'Puedes tener hasta '.self::MOST.' categorías.']);
            }
            DB::table('course_categories')->insert([...$row, 'tenant_id' => $this->context->tenantId(), 'position' => (int) DB::table('course_categories')->max('position') + 1]);
        });

        return $name;
    }

    private function checkParent(?string $id, ?string $parent): void
    {
        if ($parent === null) {
            return;
        }
        $mother = DB::table('course_categories')->where('id', $parent)->lockForUpdate()->first(['parent_id']);
        if ($mother === null || $parent === $id) {
            throw ValidationException::withMessages(['parent' => 'Elige otra categoría de la lista.']);
        }
        if ($mother->parent_id !== null) {
            throw ValidationException::withMessages(['parent' => 'Esa ya está dentro de otra. Elige una principal.']);
        }
        if ($id !== null && DB::table('course_categories')->where('parent_id', $id)->exists()) {
            throw ValidationException::withMessages(['parent' => 'Esta tiene otras dentro: no puede ir dentro de otra.']);
        }
    }

    /** @return array<string, int> cuánto de cada cosa apunta a ella: planes, paquetes, anuncios, avisos emergentes, palabras, intereses y pruebas de nivel */
    public function uses(string $id): array
    {
        abort_unless(DB::table('course_categories')->where('id', $id)->exists(), 404);

        /** @var array<string, int> */
        return json_decode((string) DB::scalar('select app.category_uses(?)', [$id]), true, flags: JSON_THROW_ON_ERROR);
    }

    /** Todo lo de una pasa a la otra, y la primera desaparece. No se deshace. */
    public function merge(string $id, string $into): void
    {
        $all = array_column($this->all(), null, 'id');
        isset($all[$id]) || abort(404);
        if ($id === $into || ! isset($all[$into])) {
            throw ValidationException::withMessages(['into' => 'Elige otra categoría de la lista.']);
        }
        try {
            DB::transaction(function () use ($id, $into, $all): void {
                DB::select('select app.merge_categories(?, ?)', [$id, $into]);
                $this->audit->note('category.merged', 'category', $into, ['from' => $all[$id]['path'], 'name' => $all[$into]['path'], 'courses' => $all[$id]['courses']]);
            });
        } catch (QueryException $e) {
            throw match (true) {
                str_contains($e->getMessage(), 'CATEGORY_TOO_DEEP') => ValidationException::withMessages(['into' => "«{$all[$id]['name']}» tiene otras dentro. Únela con una principal, o saca primero las que tiene dentro."]),
                str_contains($e->getMessage(), 'TOO_MANY_WORDS') => ValidationException::withMessages(['into' => 'Las palabras que la IA no toca suman más de 300 entre las dos. Quita algunas primero.']),
                str_contains($e->getMessage(), 'CATEGORY_GONE') => ValidationException::withMessages(['into' => 'Una de las dos ya no existe. Vuelve a abrir la lista.']),
                default => $e,
            };
        }
    }

    /** Solo la vacía: la que tiene cursos, otras dentro, ventas o anuncios se une con otra o se vacía primero. */
    public function remove(string $id): void
    {
        try {
            DB::transaction(function () use ($id): void {
                $name = DB::table('course_categories')->where('id', $id)->lockForUpdate()->value('name') ?? abort(404);
                $courses = DB::table('courses')->where('category', $name)->count();
                DB::table('course_categories')->where('id', $id)->delete();
                if ($courses > 0) {
                    throw ValidationException::withMessages(['name' => "«{$name}» tiene ".($courses === 1 ? '1 curso' : "$courses cursos").'. Únela con otra, o cambia de categoría esos cursos, y después elimínala.']);
                }
            });
        } catch (QueryException $e) {
            throw $e->getCode() !== '23503' ? $e : ValidationException::withMessages(['name' => match (true) {
                str_contains($e->getMessage(), 'announcements_category_fkey') => 'Hay anuncios dirigidos a esta categoría. Elimínalos primero en «Anuncios».',
                str_contains($e->getMessage(), 'popups_category_fkey') => 'Hay avisos emergentes dirigidos a esta categoría. Cámbialos primero en «Avisos emergentes».',
                str_contains($e->getMessage(), 'course_categories_parent_fkey') => 'Tiene otras categorías dentro. Sácalas primero, o únela con otra.',
                default => 'Hay planes o paquetes que venden esta categoría. Cámbialos primero en «Ventas y cobros».',
            }]);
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
