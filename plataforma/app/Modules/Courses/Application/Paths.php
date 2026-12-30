<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Las rutas: cursos en orden que propone la institución. El alumno sigue una y ve cuál le toca;
 * seguirla no lo inscribe ni le cierra ningún curso.
 */
final readonly class Paths
{
    public function __construct(private TenantContext $context, private Enrollments $seats, private LearnerCourse $learner, private AuditTrail $audit) {}

    /** @return list<array{id: string, name: string, audience: string|null, visible: bool, followers: int, courses: list<array{id: string, title: string, published: bool}>}> */
    public function all(): array
    {
        $courses = DB::table('learning_path_courses as p')->join('courses as c', 'c.id', '=', 'p.course_id')->orderBy('p.position')->get(['p.path_id', 'c.id', 'c.title', 'c.published_version_id'])->groupBy('path_id');
        $followers = $this->context->elevate(fn () => DB::table('learner_path_choices')->groupBy('path_id')->selectRaw('path_id, count(*) as n')->pluck('n', 'path_id'));

        return array_values(DB::table('learning_paths')->orderBy('created_at')->orderBy('id')->get()->map(fn (stdClass $p): array => [
            'id' => (string) $p->id, 'name' => (string) $p->name, 'audience' => $p->audience, 'visible' => (bool) $p->is_visible, 'followers' => (int) ($followers[$p->id] ?? 0),
            'courses' => array_values($courses->get($p->id, collect())->map(fn (stdClass $c): array => ['id' => (string) $c->id, 'title' => (string) $c->title, 'published' => $c->published_version_id !== null])->all()),
        ])->all());
    }

    /** @param list<string> $courseIds en su orden */
    public function save(?string $id, string $name, ?string $audience, bool $visible, array $courseIds): void
    {
        $found = DB::table('courses')->whereIn('id', $courseIds)->pluck('published_version_id', 'id');
        if ($found->count() < count($courseIds)) {
            throw ValidationException::withMessages(['courses' => 'Uno de los cursos ya no existe. Quítalo y vuelve a guardar.']);
        }
        if ($visible && $found->filter()->isEmpty()) {
            throw ValidationException::withMessages(['courses' => 'Para mostrarla, al menos uno de sus cursos tiene que estar visible para los alumnos.']);
        }
        if (DB::table('learning_paths')->whereRaw('lower(name) = lower(?)', [$name])->when($id !== null, fn ($q) => $q->where('id', '<>', $id))->exists()) {
            throw ValidationException::withMessages(['name' => 'Ya hay una ruta con ese nombre.']);
        }

        DB::transaction(function () use ($id, $name, $audience, $visible, $courseIds): void {
            $tenant = $this->context->tenantId();
            $key = $id ?? (string) Str::uuid();
            $path = ['name' => $name, 'audience' => $audience, 'is_visible' => $visible];
            if ($id === null) {
                DB::table('learning_paths')->insert([...$path, 'id' => $key, 'tenant_id' => $tenant]);
            } else {
                abort_if(DB::table('learning_paths')->where('id', $id)->update($path) === 0, 404);
                DB::table('learning_path_courses')->where('path_id', $id)->delete();
            }
            DB::table('learning_path_courses')->insert(array_map(fn (string $course, int $i): array => ['tenant_id' => $tenant, 'path_id' => $key, 'course_id' => $course, 'position' => $i + 1], $courseIds, array_keys($courseIds)));
            $this->audit->note('path.saved', 'path', $key, ['name' => $name]);
        });
    }

    public function delete(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $name = DB::table('learning_paths')->where('id', $id)->value('name') ?? abort(404);
            DB::table('learning_paths')->where('id', $id)->delete();
            $this->audit->note('path.deleted', 'path', $id, ['name' => $name]);
        });
    }

    /**
     * Las que puede seguir un alumno. Un curso sin publicar no aparece, y una ruta que se queda sin cursos tampoco.
     * «state»: DONE lo terminó, IN está dentro, TRIAL lo prueba, OUT todavía no lo lleva.
     *
     * @return list<array{id: string, name: string, audience: string|null, following: bool, courses: list<array{id: string, title: string, summary: string|null, state: string, progress: int}>}>
     */
    public function of(string $studentId): array
    {
        $paths = DB::table('learning_paths')->where('is_visible', true)->orderBy('created_at')->orderBy('id')->get(['id', 'name', 'audience']);
        if ($paths->isEmpty()) {
            return [];
        }
        $steps = DB::table('learning_path_courses')->whereIn('path_id', $paths->pluck('id'))->orderBy('position')->get(['path_id', 'course_id']);
        /** @var list<string> $ids */
        $ids = $steps->pluck('course_id')->unique()->values()->all();
        // La base solo le muestra al alumno los cursos en los que está hoy. De los demás sale el nombre, no su contenido
        [$shown, $standing] = $this->context->elevate(fn (): array => [$this->seats->brochure($ids), $this->learner->standing($studentId, $ids)]);
        $chosen = DB::table('learner_path_choices')->where('user_id', $studentId)->value('path_id');

        $list = [];
        foreach ($paths as $path) {
            $courses = [];
            foreach ($steps->where('path_id', $path->id) as $step) {
                if (isset($shown[$step->course_id])) {
                    $course = $shown[$step->course_id];
                    $courses[] = ['id' => $course['id'], 'title' => $course['title'], 'summary' => $course['summary'], ...$standing[$course['id']] ?? ['state' => 'OUT', 'progress' => 0]];
                }
            }
            if ($courses !== []) {
                $list[] = ['id' => (string) $path->id, 'name' => (string) $path->name, 'audience' => $path->audience, 'following' => $path->id === $chosen, 'courses' => $courses];
            }
        }

        return $list;
    }

    /** Seguir otra reemplaza a la anterior. */
    public function follow(string $studentId, string $id): void
    {
        abort_unless(in_array($id, array_column($this->of($studentId), 'id'), true), 404);
        DB::table('learner_path_choices')->upsert([['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'path_id' => $id, 'chosen_at' => now()]], ['tenant_id', 'user_id'], ['path_id', 'chosen_at']);
    }

    public function unfollow(string $studentId): void
    {
        DB::table('learner_path_choices')->where('user_id', $studentId)->delete();
    }
}
