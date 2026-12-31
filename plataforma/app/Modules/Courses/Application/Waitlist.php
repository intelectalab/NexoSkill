<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Modules\Courses\Application\Contracts\Waiting;
use App\Modules\Courses\Domain\Events\SeatFreed;
use App\Modules\Courses\Domain\Events\SeatOffered;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Quién espera un cupo, por orden de llegada. Quien vino con la clave entra solo cuando hay lugar. A quien tiene que
 * comprar se le avisa: el cupo no se le guarda, pero durante dos días no se avisa por ese mismo cupo a nadie más.
 */
final readonly class Waitlist implements Waiting
{
    private const int TURN_HOURS = 48;

    public function __construct(private TenantContext $context, private Enrollments $enrollments, private StudentDirectory $people, private SeatHolds $holds) {}

    public function of(string $studentId): array
    {
        return $this->context->elevate(function () use ($studentId): array {
            $rows = DB::table('course_waitlist as w')->join('courses as c', 'c.id', '=', 'w.course_id')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
                ->where('w.student_id', $studentId)->where('c.status', 'PUBLISHED')->orderBy('w.joined_at')
                ->selectRaw("w.course_id, w.enters_alone, v.snapshot->'course'->>'title' as title, (select count(*) from course_waitlist b where b.course_id = w.course_id and b.joined_at < w.joined_at) as before")->get();

            return $rows->mapWithKeys(fn (stdClass $r): array => [(string) $r->course_id => ['id' => (string) $r->course_id, 'title' => (string) $r->title, 'place' => (int) $r->before + 1, 'alone' => (bool) $r->enters_alone]])->all();
        });
    }

    public function enter(string $courseId, string $studentId): void
    {
        $this->add($courseId, $studentId, alone: false, field: 'course');
    }

    /** A un curso gratuito: cuando haya lugar entra solo. */
    public function enterAlone(string $courseId, string $studentId): void
    {
        $this->add($courseId, $studentId, alone: true, field: 'course');
    }

    /** Con la clave del curso: cuando haya lugar entra solo. */
    public function enterWithKey(string $studentId, string $key): void
    {
        $id = $this->context->elevate(fn (): mixed => DB::table('courses')->whereRaw('lower(enroll_key) = lower(?)', [$key])->where('status', 'PUBLISHED')->value('id'));
        if (! is_string($id)) {
            throw ValidationException::withMessages(['key' => 'Esa clave no es de ningún curso. Revísala y vuelve a intentar.']);
        }
        $this->add($id, $studentId, alone: true, field: 'key');
    }

    public function leave(string $courseId, string $studentId): void
    {
        $this->context->elevate(fn () => DB::table('course_waitlist')->where('course_id', $courseId)->where('student_id', $studentId)->delete());
    }

    /** @return list<array<string, mixed>> para quien dicta el curso, en su orden */
    public function shown(string $courseId): array
    {
        $rows = DB::table('course_waitlist')->where('course_id', $courseId)->orderBy('joined_at')->get();
        $people = $this->people->describe(array_values($rows->map(fn (stdClass $r): string => (string) $r->student_id)->all()));

        return array_values($rows->map(fn (stdClass $r): array => ['id' => $r->student_id, 'first_name' => $people[$r->student_id]['first_name'] ?? '', 'last_name' => $people[$r->student_id]['last_name'] ?? '',
            'at' => Carbon::parse((string) $r->joined_at)->toIso8601String(), 'told_at' => $r->told_at === null ? null : Carbon::parse((string) $r->told_at)->toIso8601String()])->all());
    }

    public function freed(SeatFreed $event): void
    {
        $this->context->elevate(fn () => $this->advance($event->courseId));
    }

    /** Todos los cursos con gente esperando: lo que se abrió por una fecha o un turno que pasó. */
    public function advanceAll(): void
    {
        /** @var list<string> $courses */
        $courses = DB::table('course_waitlist')->distinct()->orderBy('course_id')->pluck('course_id')->all();
        foreach ($courses as $course) {
            $this->advance($course);
        }
    }

    private function advance(string $courseId): void
    {
        DB::transaction(function () use ($courseId): void {
            $course = DB::table('courses')->where('id', $courseId)->lockForUpdate()->first(['seats', 'enroll_key', 'self_enroll', 'status', 'published_version_id']);
            if ($course === null || $course->status !== 'PUBLISHED' || isset($this->enrollments->closed([$courseId])[$courseId])) {
                return;
            }
            $waiting = DB::table('course_waitlist')->where('course_id', $courseId)->orderBy('joined_at')->get(['student_id', 'enters_alone', 'told_at']);
            $free = $course->seats === null ? count($waiting) : $course->seats - DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->count();
            $enter = $tell = [];
            foreach ($waiting as $w) {
                if ($free <= 0) {
                    break;
                }
                if ($w->enters_alone) {
                    // Sin clave ni inscripción libre, o ya a la venta, no se admite a quien llega solo
                    if ($course->enroll_key !== null || ($course->self_enroll && $this->holds->sold([$courseId]) === [])) {
                        $enter[] = (string) $w->student_id;
                        $free--;
                    }
                } elseif ($w->told_at === null) {
                    $tell[] = (string) $w->student_id;
                    $free--;
                } elseif (Carbon::parse((string) $w->told_at)->diffInHours(now()) < self::TURN_HOURS) {
                    $free--;
                }
            }
            $this->enrollments->enroll($courseId, $enter, 'wait', withinSeats: true, pay: new HandPay(alone: true));
            if ($tell !== []) {
                DB::table('course_waitlist')->where('course_id', $courseId)->whereIn('student_id', $tell)->update(['told_at' => now()]);
                $title = (string) DB::table('course_versions')->where('id', $course->published_version_id)->selectRaw("snapshot->'course'->>'title' as title")->value('title');
                foreach ($tell as $student) {
                    event(new SeatOffered($courseId, $title, $student));
                }
            }
        });
    }

    private function add(string $courseId, string $studentId, bool $alone, string $field): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($courseId, $studentId, $alone, $field): void {
            DB::table('courses')->where('id', $courseId)->where('status', 'PUBLISHED')->lockForUpdate()->first(['id']) ?? abort(404);
            $problem = match (true) {
                DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->where('status', 'ACTIVE')->exists() => 'Ya estás en este curso.',
                default => match ($closed = $this->enrollments->closed([$courseId])[$courseId] ?? null) {
                    Enrollments::FULL => null,
                    null => 'Este curso ya tiene cupos. Vuelve a intentar.',
                    default => $closed,
                },
            };
            if ($problem !== null) {
                throw ValidationException::withMessages([$field => $problem]);
            }
            DB::table('course_waitlist')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'student_id' => $studentId, 'enters_alone' => $alone]);
            // Quien esperaba para comprar y ahora trae la clave conserva su turno
            $alone && DB::table('course_waitlist')->where('course_id', $courseId)->where('student_id', $studentId)->update(['enters_alone' => true]);
        }));
    }
}
