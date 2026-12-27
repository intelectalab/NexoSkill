<?php

declare(strict_types=1);

namespace App\Modules\Family\Application;

use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Assessment\Application\Contracts\PersonalDates;
use App\Modules\Assessment\Application\Contracts\StudentGrades;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Kinder\Application\Contracts\ChildDays;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;

/**
 * Cómo va un alumno, para su familia. Son las mismas cuentas que ve él: aquí no se calcula ninguna nota.
 * Corre con permiso de servidor, así que quien llama ya comprobó el vínculo.
 */
final readonly class ChildOverview
{
    /** Lo que se entrega, aunque no tenga fecha. Lo demás aparece como pendiente solo si cierra. */
    private const array WORK = ['TASK', 'QUIZ'];

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private CourseStanding $standing, private StudentGrades $grades, private StudentAttendance $attendance, private ChildDays $kinder, private PersonalDates $dates) {}

    /**
     * @param  array{id: string, first_name: string, last_name: string, relationship: string}  $child
     * @return array<string, mixed>
     */
    public function of(array $child): array
    {
        return $this->context->elevate(function () use ($child): array {
            $titles = $this->courses->attended($child['id'], 'lessons');
            $ids = array_keys($titles);
            $attendance = $this->attendance->of($child['id'], $ids);
            $standing = [];
            foreach ($ids as $id) {
                $standing[$id] = $this->standing->of($id, $child['id'])[0] ?? null;
            }

            return [...$child, 'kinder' => $this->kinder->of($child['id'], $titles), 'attendance' => $attendance['total'], 'pending' => $this->pending($child['id'], $titles, $standing),
                'courses' => array_map(fn (array $c): array => [
                    'id' => $c['id'], 'title' => $c['title'], 'graded' => $c['graded'], 'total' => $c['total'], 'final' => $c['final'],
                    'finished' => $standing[$c['id']]['finished'] ?? 0, 'required' => $standing[$c['id']]['required'] ?? 0, 'percent' => $standing[$c['id']]['percent'] ?? 0,
                ], $this->grades->list($child['id']))];
        });
    }

    /** @return array<string, mixed> */
    public function attendance(string $studentId): array
    {
        return $this->context->elevate(function () use ($studentId): array {
            $titles = $this->courses->attended($studentId, 'lessons');
            $found = $this->attendance->of($studentId, array_keys($titles));

            return ['total' => $found['total'],
                'courses' => array_map(fn (string $id): array => ['id' => $id, 'title' => $titles[$id], 'counts' => $found['courses'][$id]], array_keys($found['courses'])),
                'days' => array_map(fn (array $d): array => [...$d, 'course' => $titles[$d['course_id']]], $found['days'])];
        });
    }

    /** @return array<string, mixed> sus notas en un curso y qué terminó de él */
    public function course(string $studentId, string $courseId): array
    {
        return $this->context->elevate(function () use ($studentId, $courseId): array {
            $grades = $this->grades->course($studentId, $courseId);
            $done = array_flip($this->standing->of($courseId, $studentId)[0]['done'] ?? []);

            return ['grades' => $grades, 'work' => array_map(fn (array $i): array => [
                'id' => $i['id'], 'title' => $i['title'], 'type' => $i['type'], 'section' => $i['section'], 'required' => $i['required'], 'done' => isset($done[$i['id']]),
            ], $this->standing->seenBy($studentId, $this->standing->items([$courseId])))];
        });
    }

    /**
     * Lo obligatorio que ya se abrió y no terminó: primero lo que vence antes y al final lo que no tiene fecha.
     *
     * @param  array<string, string>  $titles
     * @param  array<string, array{done: list<string>}|null>  $standing
     * @return list<array{id: string, title: string, type: string, course_id: string, course: string, at: string|null, state: string}>
     */
    private function pending(string $studentId, array $titles, array $standing): array
    {
        $now = Carbon::now();
        $past = fn (?string $at): bool => $at !== null && $now->gte(Carbon::parse($at));
        $list = [];
        $items = $this->standing->seenBy($studentId, $this->standing->items(array_keys($titles)));
        $dues = $this->dates->dues($items, $studentId);
        $closes = $this->dates->closes($items, $studentId);
        foreach ($items as $item) {
            $item['closes_at'] = $closes[$item['id']];
            $at = $dues[$item['id']] ?? $item['closes_at'];
            if (! $item['required'] || in_array($item['id'], $standing[$item['course_id']]['done'] ?? [], true) || ($at === null && ! in_array($item['type'], self::WORK, true)) || ($item['opens_at'] !== null && ! $past($item['opens_at']))) {
                continue;
            }
            $list[] = ['id' => $item['id'], 'title' => $item['title'], 'type' => $item['type'], 'course_id' => $item['course_id'], 'course' => $titles[$item['course_id']],
                'at' => $at === null ? null : Carbon::parse($at)->toIso8601String(),
                'state' => match (true) {
                    $past($item['closes_at']) => 'CLOSED',
                    $past($at) => 'LATE',
                    default => 'OPEN',
                }];
        }
        usort($list, fn (array $a, array $b): int => [$a['at'] === null, $a['at'] === null ? 0 : Carbon::parse($a['at'])->getTimestamp(), $a['title']] <=> [$b['at'] === null, $b['at'] === null ? 0 : Carbon::parse($b['at'])->getTimestamp(), $b['title']]);

        return $list;
    }
}
