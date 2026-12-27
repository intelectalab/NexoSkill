<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\OpenCourses;
use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Los cursos donde el alumno entra por su cuenta, sin pagar. */
final readonly class SelfEnrollment implements OpenCourses
{
    public function __construct(private TenantContext $context, private Enrollments $enrollments, private SeatHolds $holds) {}

    public function open(): array
    {
        return $this->context->elevate(function (): array {
            $keys = DB::table('courses')->where('self_enroll', true)->where('status', 'PUBLISHED')->pluck('enroll_key', 'id')->all();

            return array_map(fn (?string $key): bool => $key !== null, array_diff_key($keys, array_flip($this->holds->sold(array_map(strval(...), array_keys($keys))))));
        });
    }

    /**
     * @param  array<string, mixed>  $inside  los cursos donde ya está, por id
     * @return list<array<string, mixed>> los que todavía puede tomar
     */
    public function shown(array $inside): array
    {
        $open = array_diff_key($this->open(), $inside);
        if ($open === []) {
            return [];
        }

        return $this->context->elevate(function () use ($open): array {
            $closed = $this->enrollments->closed(array_keys($open));
            $courses = array_filter($this->enrollments->brochure(array_keys($open), covers: true), fn (array $c): bool => ! $c['over']);

            return array_values(array_map(fn (array $c): array => [...array_diff_key($c, ['over' => true]), 'with_key' => $open[$c['id']], 'closed' => $closed[$c['id']] ?? null, 'full' => ($closed[$c['id']] ?? null) === Enrollments::FULL], $courses));
        });
    }

    public function enter(string $courseId, string $studentId, string $key): void
    {
        abort_unless(isset($this->open()[$courseId]), 404);
        $this->context->elevate(fn () => DB::transaction(function () use ($courseId, $studentId, $key): void {
            $wanted = DB::table('courses')->where('id', $courseId)->lockForUpdate()->value('enroll_key');
            if (is_string($wanted) && mb_strtolower($wanted) !== mb_strtolower($key)) {
                throw ValidationException::withMessages(['key' => 'Esa no es la clave de este curso. Revísala y vuelve a intentar.']);
            }
            $problem = $this->enrollments->closed([$courseId])[$courseId] ?? null;
            if ($problem !== null) {
                throw ValidationException::withMessages(['course' => $problem]);
            }
            $this->enrollments->enroll($courseId, [$studentId], 'self', withinSeats: true);
        }));
    }
}
