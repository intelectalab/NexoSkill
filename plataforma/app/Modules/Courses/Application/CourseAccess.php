<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Support\Facades\DB;

/**
 * La base deja al personal tocar cualquier curso; la regla fina vive aquí:
 * el administrador, todos; el docente, solo los que dicta.
 */
final readonly class CourseAccess
{
    public function __construct(private CurrentPerson $person) {}

    public function canEdit(string $courseId): bool
    {
        return $this->person->isAdministrator()
            || ($this->person->role() === 'TEACHER' && $this->teaches($courseId));
    }

    public function teaches(string $courseId): bool
    {
        return DB::table('course_teachers')->where('course_id', $courseId)->where('user_id', $this->person->id())->exists();
    }

    /** Detiene la petición: 404 si el curso no existe aquí, 403 si existe pero no es suyo. */
    public function authorize(string $courseId): void
    {
        abort_unless(DB::table('courses')->where('id', $courseId)->exists(), 404);
        abort_unless($this->canEdit($courseId), 403, 'Este curso lo editan sus docentes y el administrador.');
    }

    public function person(): CurrentPerson
    {
        return $this->person;
    }
}
