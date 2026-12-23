<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Application\Contracts\WeeklySchedule;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * La semana de cada docente. El administrador arma la de todos y el docente la suya. Nadie puede estar en dos sitios a la vez,
 * ni dos docentes en la misma aula: se comprueba al guardar.
 */
final readonly class Timetable implements WeeklySchedule
{
    private const array DAYS = [1 => 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

    public function __construct(private AuditTrail $audit, private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private StudentDirectory $people) {}

    /** @return list<array<string, mixed>> */
    public function ofTeacher(string $teacherId): array
    {
        return $this->shown(DB::table('class_blocks as b')->where('b.teacher_id', $teacherId));
    }

    public function ofStudent(string $studentId): array
    {
        // Con permiso del servidor, porque un alumno no lee los nombres de otras personas: solo salen los de sus docentes
        return $this->context->elevate(function () use ($studentId): array {
            $titles = $this->courses->attended($studentId);

            return $this->shown(DB::table('class_blocks as b')->whereIn('b.course_id', array_keys($titles)), $titles);
        });
    }

    /** De quién es el horario que se pide: un docente solo el suyo. */
    public function teacher(?string $asked): string
    {
        if (! $this->person->isAdministrator() || $asked === null) {
            abort_unless($asked === null || $asked === $this->person->id(), 403);

            return $this->person->id();
        }
        abort_if([...$this->people->only([$asked], 'TEACHER'), ...$this->people->only([$asked], 'COORDINATOR')] === [], 404);

        return $asked;
    }

    /** @return list<array{id: string, name: string, minutes: int}> por nombre, con cuánto dicta a la semana */
    public function teachers(): array
    {
        $minutes = DB::table('class_blocks')->groupBy('teacher_id')->selectRaw('teacher_id, sum(ends - starts) as total')->pluck('total', 'teacher_id');
        // Un administrador que dicta también tiene horario; los demás no hacen falta en la lista
        $ids = array_values(array_unique([...$this->people->withRole('TEACHER'), ...array_filter($this->people->withRole('COORDINATOR'), fn (string $id): bool => isset($minutes[$id]) || $this->courses->taught($id) !== [])]));
        $list = [];
        foreach ($this->people->describe($ids) as $id => $p) {
            $list[] = ['id' => $id, 'name' => "{$p['first_name']} {$p['last_name']}", 'minutes' => (int) ($minutes[$id] ?? 0)];
        }
        usort($list, fn (array $a, array $b): int => Str::ascii(mb_strtolower($a['name'])) <=> Str::ascii(mb_strtolower($b['name'])));

        return $list;
    }

    /** @param array{course_id: string|null, title: string|null, campus_id: string|null, room: string|null, weekday: int, starts: int, ends: int} $block */
    public function save(?string $id, string $teacherId, array $block): void
    {
        if ($block['course_id'] !== null && ! isset($this->courses->taught($teacherId)[$block['course_id']])) {
            throw ValidationException::withMessages(['course_id' => 'Elige un curso que dicte esa persona.']);
        }
        DB::transaction(function () use ($id, $teacherId, $block): void {
            // De a uno por institución: dos que guardan a la vez no se ven entre sí
            DB::select('select pg_advisory_xact_lock(hashtextextended(?, 35))', [(string) $this->context->tenantId()]);
            $before = $id === null ? null : ($this->editable($id)->first() ?? abort(404));
            if ($block['campus_id'] !== null && $block['campus_id'] !== ($before->campus_id ?? null) && ! DB::table('campuses')->where('id', $block['campus_id'])->where('is_open', true)->exists()) {
                throw ValidationException::withMessages(['campus_id' => 'Elige una sede abierta.']);
            }
            $this->refuseClash($id, $teacherId, $block);
            $row = [...$block, 'teacher_id' => $teacherId];
            $id === null ? DB::table('class_blocks')->insert([...$row, 'tenant_id' => $this->context->tenantId()]) : DB::table('class_blocks')->where('id', $id)->update($row);
            $this->audit->note('schedule.changed', 'person', $teacherId);
        });
    }

    /** @return string de quién era */
    public function remove(string $id): string
    {
        $block = $this->editable($id)->first() ?? abort(404);
        DB::table('class_blocks')->where('id', $id)->delete();
        $this->audit->note('schedule.changed', 'person', $block->teacher_id);

        return $block->teacher_id;
    }

    /** @return string de quién es */
    public function owner(string $id): string
    {
        return (string) ($this->editable($id)->value('teacher_id') ?? abort(404));
    }

    private function editable(string $id): Builder
    {
        return DB::table('class_blocks')->where('id', $id)->when(! $this->person->isAdministrator(), fn (Builder $q) => $q->where('teacher_id', $this->person->id()));
    }

    /** @param array{course_id: string|null, title: string|null, campus_id: string|null, room: string|null, weekday: int, starts: int, ends: int} $block */
    private function refuseClash(?string $id, string $teacherId, array $block): void
    {
        $same = DB::table('class_blocks as b')->where('b.weekday', $block['weekday'])->where('b.starts', '<', $block['ends'])->where('b.ends', '>', $block['starts'])->when($id !== null, fn (Builder $q) => $q->where('b.id', '<>', $id));
        $mine = $this->shown((clone $same)->where('b.teacher_id', $teacherId))[0] ?? null;
        if ($mine !== null) {
            throw ValidationException::withMessages(['starts' => sprintf('Se cruza con «%s», el %s de %s a %s.', $mine['name'], self::DAYS[$block['weekday']], $mine['starts'], $mine['ends'])]);
        }
        if ($block['room'] === null) {
            return;
        }
        $there = $this->shown((clone $same)->where('b.teacher_id', '<>', $teacherId)->whereRaw('lower(b.room) = lower(?)', [$block['room']])->whereRaw('b.campus_id is not distinct from ?::uuid', [$block['campus_id']]))[0] ?? null;
        if ($there !== null) {
            throw ValidationException::withMessages(['room' => sprintf('Esa aula está ocupada de %s a %s: %s, «%s».', $there['starts'], $there['ends'], $there['teacher'], $there['name'])]);
        }
    }

    /**
     * @param  array<string, string>  $titles  los nombres publicados de los cursos, si no se debe ver el del borrador
     * @return list<array<string, mixed>> por día y hora
     */
    private function shown(Builder $blocks, array $titles = []): array
    {
        $rows = $blocks->leftJoin('courses as c', 'c.id', '=', 'b.course_id')->leftJoin('campuses as s', 's.id', '=', 'b.campus_id')->orderBy('b.weekday')->orderBy('b.starts')->orderBy('b.id')
            ->get(['b.id', 'b.teacher_id', 'b.course_id', 'b.title', 'b.campus_id', 'b.room', 'b.weekday', 'b.starts', 'b.ends', 'c.title as course', 's.name as campus']);
        /** @var list<string> $ids */
        $ids = $rows->pluck('teacher_id')->unique()->values()->all();
        $people = $this->people->describe($ids);

        return array_values($rows->map(fn (stdClass $b): array => [
            'id' => $b->id, 'weekday' => $b->weekday, 'starts' => self::clock($b->starts), 'ends' => self::clock($b->ends), 'name' => $b->title ?? $titles[$b->course_id] ?? $b->course ?? '',
            'title' => $b->title, 'course_id' => $b->course_id, 'course' => $titles[$b->course_id] ?? $b->course, 'teacher' => isset($people[$b->teacher_id]) ? "{$people[$b->teacher_id]['first_name']} {$people[$b->teacher_id]['last_name']}" : '',
            'campus_id' => $b->campus_id, 'campus' => $b->campus, 'room' => $b->room,
        ])->all());
    }

    private static function clock(int $minutes): string
    {
        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }
}
