<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Domain\CourseRole;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * La base deja al personal tocar cualquier curso; la regla fina vive aquí:
 * el administrador, todos; el docente, solo los suyos y según su papel en cada uno.
 */
final readonly class CourseAccess
{
    public function __construct(private CurrentPerson $person) {}

    public function canEdit(string $courseId): bool
    {
        return $this->person->isAdministrator()
            || ($this->person->role() === 'TEACHER' && ($role = $this->roleIn($courseId)) !== null && self::allows($role));
    }

    public function teaches(string $courseId): bool
    {
        return $this->roleIn($courseId) !== null;
    }

    /** Null: no está entre quienes lo dictan. Quien lo estudia tampoco, aunque figure en las dos listas: vería las respuestas de lo que rinde. */
    public function roleIn(string $courseId): ?CourseRole
    {
        $role = DB::table('course_teachers as t')->where('t.course_id', $courseId)->where('t.user_id', $this->person->id())
            ->whereNotExists(fn (Builder $q) => $q->from('enrollments as e')->whereColumn('e.course_id', 't.course_id')->whereColumn('e.student_id', 't.user_id')->whereIn('e.status', Enrollments::INSIDE))
            ->value('t.role');

        return is_string($role) ? CourseRole::from($role) : null;
    }

    /** @return list<string> los cursos donde hoy está ese alumno, de los que `canEdit` aceptaría */
    public function editableOf(string $studentId): array
    {
        $courses = DB::table('enrollments as s')->where('s.student_id', $studentId)->where('s.status', 'ACTIVE');
        if (! $this->person->isAdministrator()) {
            if ($this->person->role() !== 'TEACHER') {
                return [];
            }
            $roles = array_values(array_filter(CourseRole::cases(), self::allows(...)));
            $courses->join('course_teachers as t', 't.course_id', '=', 's.course_id')->where('t.user_id', $this->person->id())->whereIn('t.role', array_column($roles, 'value'))
                ->whereNotExists(fn (Builder $q) => $q->from('enrollments as e')->whereColumn('e.course_id', 't.course_id')->whereColumn('e.student_id', 't.user_id')->whereIn('e.status', Enrollments::INSIDE));
        }

        /** @var list<string> */
        return $courses->pluck('s.course_id')->all();
    }

    /** Lo que pide la ruta tiene que caber en su papel: así vale para todos los módulos que preguntan por el curso. */
    private static function allows(CourseRole $role): bool
    {
        $changes = ! request()->isMethodSafe();
        foreach (request()->route()?->gatherMiddleware() ?? [] as $middleware) {
            if (is_string($middleware) && str_starts_with($middleware, 'may:')
                // Con varios permisos basta uno, igual que en RequirePermission
                && array_filter(explode(',', substr($middleware, 4)), fn (string $one): bool => $role->may($one, $changes)) === []) {
                return false;
            }
        }

        return true;
    }

    /** Detiene la petición: 404 si el curso no existe aquí, 403 si existe pero no es suyo. */
    public function authorize(string $courseId): void
    {
        abort_unless(DB::table('courses')->where('id', $courseId)->exists(), 404);
        abort_unless($this->canEdit($courseId), 403, $this->teaches($courseId) ? 'Tu papel en este curso no permite hacer esto.' : 'Este curso lo editan sus docentes y el administrador.');
    }

    public function person(): CurrentPerson
    {
        return $this->person;
    }
}
