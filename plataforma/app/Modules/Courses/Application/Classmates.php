<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Con quién se estudia un curso. Solo nombres: ni correos, ni avances, ni notas. */
final readonly class Classmates
{
    public function __construct(private TenantContext $context, private StudentDirectory $people) {}

    /** En un curso a su ritmo cada quien va por su cuenta, y puede haberlo comprado gente que no se conoce. */
    public function has(string $courseId, string $mode): bool
    {
        // Un alumno solo lee su propia matrícula
        return $mode === 'GUIDED' && $this->context->elevate(fn (): int => DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->limit(2)->count()) > 1;
    }

    /** @return array{teachers: list<string>, students: list<array{name: string, me: bool}>} por apellido */
    public function of(string $courseId, string $studentId): array
    {
        return $this->context->elevate(function () use ($courseId, $studentId): array {
            /** @var list<string> $teachers */
            $teachers = DB::table('course_teachers')->where('course_id', $courseId)->pluck('user_id')->all();
            /** @var list<string> $students */
            $students = DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->pluck('student_id')->all();
            $names = $this->named($students);

            return ['teachers' => array_values($this->named($teachers)), 'students' => array_map(fn (string $id): array => ['name' => $names[$id], 'me' => $id === $studentId], array_keys($names))];
        });
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string> por apellido
     */
    private function named(array $ids): array
    {
        $people = $this->people->describe($ids);
        uasort($people, fn (array $a, array $b): int => mb_strtolower("{$a['last_name']} {$a['first_name']}") <=> mb_strtolower("{$b['last_name']} {$b['first_name']}"));

        return array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $people);
    }
}
