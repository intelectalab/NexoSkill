<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Support\Facades\DB;

/** Quiénes pueden dictar un curso. A quien no puede no se le descarta en silencio: se dice quién es y por qué. */
final readonly class StaffChoice
{
    public function __construct(private StudentDirectory $people) {}

    /**
     * @param  list<string>  $ids
     * @return array{code: string, message: string, people: list<array{id: string, name: string}>}|null null: todos pueden
     */
    public function problem(string $courseId, array $ids): ?array
    {
        $ids = array_values(array_unique($ids));
        $others = array_values(array_diff($ids, $this->people->only($ids, 'TEACHER'), $this->people->only($ids, 'COORDINATOR')));
        $learners = $this->people->only($others);
        if (count($learners) < count($others)) {
            return ['code' => 'NOT_STAFF', 'message' => 'Una de estas personas no puede dictar cursos. Quítala y elige a otra.', 'people' => []];
        }
        // Primero esto: darle el rol a quien ya estudia el curso no lo resuelve
        /** @var list<string> $here */
        $here = array_values(DB::table('enrollments')->where('course_id', $courseId)->whereIn('student_id', $ids)->whereIn('status', Enrollments::INSIDE)->pluck('student_id')->all());
        if ($here !== []) {
            return self::told('STUDIES_HERE', $this->named($here), 'estudia este curso y no puede dictarlo a la vez. Dale de baja como alumno primero.', 'estudian este curso y no pueden dictarlo a la vez. Dales de baja como alumnos primero.');
        }

        return $learners === [] ? null : self::told('NEEDS_ROLE', $this->named($learners), 'es alumno y todavía no tiene el rol de docente.', 'son alumnos y todavía no tienen el rol de docente.');
    }

    /**
     * @param  list<array{id: string, name: string}>  $who
     * @return array{code: string, message: string, people: list<array{id: string, name: string}>}
     */
    private static function told(string $code, array $who, string $one, string $many): array
    {
        return ['code' => $code, 'message' => implode(', ', array_column($who, 'name')).' '.(count($who) === 1 ? $one : $many), 'people' => $who];
    }

    /**
     * @param  list<string>  $ids
     * @return list<array{id: string, name: string}>
     */
    private function named(array $ids): array
    {
        $names = $this->people->describe($ids);

        return array_map(fn (string $id): array => ['id' => $id, 'name' => trim("{$names[$id]['first_name']} {$names[$id]['last_name']}")], $ids);
    }
}
