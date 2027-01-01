<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Application;

use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Kinder\Application\Contracts\ChildDays;
use App\Modules\Kinder\Domain\Events\DaySent;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** La agenda del día y los avances por área de un curso de kinder. */
final readonly class DayBook implements ChildDays
{
    /** Cómo empieza cada niño: la docente marca solo lo que cambia. */
    private const array USUAL = ['ate' => 'ALL', 'rested' => true, 'mood' => 'HAPPY', 'note' => ''];

    private const int SHOWN = 30;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private ChildClassrooms $levels, private StudentDirectory $people, private StudentAttendance $attendance) {}

    /** @return array<string, mixed> la hoja de ese día; quien faltó no aparece */
    public function day(string $courseId, ?string $day): array
    {
        $this->authorize($courseId);
        $today = $this->today();
        $day ??= $today;
        $saved = DB::table('day_notes')->where('course_id', $courseId)->where('day', $day)->get()->keyBy('student_id');
        $absent = $this->attendance->absent($courseId, $day);

        return ['day' => $day, 'today' => $today, 'sent_at' => DB::table('day_sheets')->where('course_id', $courseId)->where('day', $day)->value('sent_at'), 'saved' => $saved->isNotEmpty(), 'absent' => count(array_intersect($absent, $this->courses->students($courseId))),
            'students' => $this->named(array_values(array_diff($this->courses->students($courseId), $absent)), function (string $id) use ($saved): array {
                $n = $saved->get($id);

                return $n === null ? self::USUAL : ['ate' => $n->ate, 'rested' => $n->rested, 'mood' => $n->mood, 'note' => $n->note ?? ''];
            })];
    }

    /** @param list<array{student_id: string, ate: string, rested: bool, mood: string, note: string|null}> $notes */
    public function save(string $courseId, string $day, array $notes, bool $send): void
    {
        $this->authorize($courseId);
        if ($day > $this->today()) {
            throw ValidationException::withMessages(['day' => 'Ese día todavía no llega.']);
        }
        $known = array_diff($this->courses->students($courseId), $this->attendance->absent($courseId, $day));
        $rows = array_values(array_filter($notes, fn (array $n): bool => in_array($n['student_id'], $known, true)));
        if ($rows === []) {
            throw ValidationException::withMessages(['notes' => 'Ese día no hay niños en la lista.']);
        }
        DB::transaction(function () use ($courseId, $day, $rows, $send): void {
            $key = ['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'day' => $day];
            DB::table('day_sheets')->insertOrIgnore([...$key, 'written_by' => $this->context->userId()]);
            $was = DB::table('day_sheets')->where('course_id', $courseId)->where('day', $day)->lockForUpdate()->value('sent_at');
            // Quien pasó a figurar como falta ya no lleva agenda
            DB::table('day_notes')->where('course_id', $courseId)->where('day', $day)->whereNotIn('student_id', array_column($rows, 'student_id'))->delete();
            DB::table('day_notes')->upsert(array_map(fn (array $n): array => [...$key, ...$n], $rows), ['tenant_id', 'course_id', 'day', 'student_id'], ['ate', 'rested', 'mood', 'note']);
            DB::table('day_sheets')->where('course_id', $courseId)->where('day', $day)->update(['written_by' => $this->context->userId(), ...($send && $was === null ? ['sent_at' => now()] : [])]);
            if ($send && $was === null) {
                DB::afterCommit(fn () => event(new DaySent($courseId, $day, array_column($rows, 'student_id'))));
            }
        });
    }

    /** @return list<array<string, mixed>> */
    public function areas(string $courseId): array
    {
        $this->authorize($courseId);
        $saved = DB::table('area_progress')->where('course_id', $courseId)->get(['student_id', 'levels', 'comment'])->keyBy('student_id');

        return $this->named($this->courses->students($courseId), fn (string $id): array => ['levels' => self::levels($saved->get($id)), 'comment' => $saved->get($id)->comment ?? '']);
    }

    /** @param array<string, string> $levels */
    public function assess(string $courseId, string $studentId, array $levels, ?string $comment): void
    {
        $this->authorize($courseId);
        abort_unless(in_array($studentId, $this->courses->students($courseId), true), 404);
        DB::table('area_progress')->upsert(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'student_id' => $studentId, 'levels' => json_encode((object) $levels, JSON_THROW_ON_ERROR),
            'comment' => $comment, 'updated_by' => $this->context->userId(), 'updated_at' => now()], ['tenant_id', 'course_id', 'student_id']);
    }

    public function of(string $studentId, array $courses): ?array
    {
        $kinder = $this->levels->kinderOf(array_keys($courses));
        if ($kinder === []) {
            return null;
        }
        $found = DB::table('day_notes as n')->join('day_sheets as s', fn ($j) => $j->on('s.course_id', '=', 'n.course_id')->on('s.day', '=', 'n.day'))->where('n.student_id', $studentId)->whereIn('n.course_id', $kinder)
            ->whereNotNull('s.sent_at');
        $days = $found->clone()->orderByDesc('n.day')->limit(self::SHOWN)->get(['n.course_id', 'n.day', 'n.ate', 'n.rested', 'n.mood', 'n.note']);
        $areas = DB::table('area_progress')->where('student_id', $studentId)->whereIn('course_id', $kinder)->get(['course_id', 'levels', 'comment', 'updated_at']);

        return [
            'days_total' => $found->count(),
            'days' => array_values($days->map(fn (stdClass $n): array => ['course' => $courses[$n->course_id], 'day' => $n->day, 'ate' => $n->ate, 'rested' => $n->rested, 'mood' => $n->mood, 'note' => $n->note])->all()),
            'areas' => array_values($areas->map(fn (stdClass $a): array => ['course_id' => $a->course_id, 'course' => $courses[$a->course_id], 'levels' => self::levels($a), 'comment' => $a->comment, 'at' => $a->updated_at])->all()),
        ];
    }

    private function authorize(string $courseId): void
    {
        $this->courses->authorize($courseId);
        abort_unless($this->levels->isKinderCourse($courseId), 404);
    }

    private function today(): string
    {
        return now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'))->toDateString();
    }

    /** @return object para que vacío se escriba {} y no [] */
    private static function levels(?stdClass $row): object
    {
        return (object) json_decode($row->levels ?? '{}', true, flags: JSON_THROW_ON_ERROR);
    }

    /**
     * @param  list<string>  $ids
     * @param  \Closure(string): array<string, mixed>  $more
     * @return list<array<string, mixed>> por nombre: así se busca a un niño
     */
    private function named(array $ids, \Closure $more): array
    {
        $list = [];
        foreach ($this->people->describe($ids) as $id => $p) {
            $list[] = ['id' => $id, 'name' => "{$p['first_name']} {$p['last_name']}", ...$more($id)];
        }
        usort($list, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

        return $list;
    }
}
