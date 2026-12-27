<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Assessment\Application\Contracts\Deadlines;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Notices\Domain\DeadlineMessage;
use App\Modules\Notices\Domain\ReminderMoments;
use App\Modules\Reports\Application\Contracts\NeedsAttention;
use App\Shared\Tenancy\TenantContext;
use DateTimeImmutable;
use Illuminate\Support\Facades\Cache;

/**
 * Lo que ayuda a quien enseña: cuántos faltan antes de un cierre, cómo salió y con qué empieza su semana. Sin correos.
 *
 * @phpstan-import-type Deadline from Deadlines
 */
final readonly class TeacherReminders
{
    /** Más tarde, «cerró» ya no es noticia. */
    private const int CLOSED = 12;

    private const int NAMED = 3;

    public function __construct(private TenantContext $context, private Deadlines $deadlines, private CourseStanding $standing, private CourseDirectory $courses, private CourseResults $results, private NeedsAttention $attention, private ReminderRules $rules, private Notifier $notifier) {}

    public function closing(DateTimeImmutable $now): void
    {
        if ($this->rules->reader()(null, 'TEACHER') === [] || ! ReminderMoments::isDaytime($now)) {
            return;
        }
        foreach ($this->deadlines->between($now, $now->modify('+48 hours')) as $item) {
            $due = self::closes($item, $now);
            $slot = $due === null ? null : ReminderMoments::today($due, $now, [24]);
            $left = count(array_filter($item['people'], fn (array $p): bool => $p['state'] !== 'DONE'));
            if ($due === null || $slot === null || ! $slot['ripe'] || $item['kind'] === 'OTHER' || $left === 0) {
                continue;
            }
            $none = count(array_filter($item['people'], fn (array $p): bool => $p['state'] === 'NONE'));
            $all = count($item['people']);
            $it = $item['kind'] === 'TASK' ? 'la' : 'lo';
            $this->tell($item, DeadlineMessage::quote($item['title']).' '.DeadlineMessage::when($due, $now),
                "Es de {$item['course']}. ".($all - $left === 0 ? 'Todavía nadie entregó.' : self::delivered($all - $left, $all)).($none === 0 || $none === $all ? '' : ($none === 1 ? ' 1 no '.$it.' ha empezado.' : " $none no $it han empezado.")),
                'Escribirles o dar más plazo', RemindDeadlines::key('teacher', $item['id'], 24, $due));
        }
    }

    public function closed(DateTimeImmutable $now): void
    {
        if ($this->rules->reader()(null, 'TEACHER') === []) {
            return;
        }
        foreach ($this->deadlines->between($now->modify('-'.self::CLOSED.' hours'), $now) as $item) {
            $due = self::closes($item, $now);
            // Un rato después: los exámenes que se quedaron abiertos se cierran solos en ese tiempo
            if ($due === null || $due > $now->modify('-5 minutes') || $item['kind'] === 'OTHER' || $item['people'] === []) {
                continue;
            }
            $done = count(array_filter($item['people'], fn (array $p): bool => $p['state'] === 'DONE'));
            $found = $this->deadlines->outcome($item['course_id'], $item['id']);
            $this->tell($item, 'Cerró '.DeadlineMessage::quote($item['title']), implode(' ', array_filter([
                "Es de {$item['course']}.", $done === 0 ? 'Nadie entregó.' : self::delivered($done, count($item['people'])), $found['average'] === null ? null : "Promedio: {$found['average']}.",
                $found['hardest'] === null ? null : "La pregunta {$found['hardest']['number']} la falló el {$found['hardest']['failed']} %.", $found['waiting'] === 0 ? null : "{$found['waiting']} por calificar.",
            ])), 'Ver resultados', RemindDeadlines::key('closed', $item['id'], 0, $due));
        }
    }

    /** Los lunes por la mañana: qué espera y a quién mirar primero. */
    public function week(DateTimeImmutable $now): void
    {
        $day = $now->format('Y-m-d');
        if ($now->format('N') !== '1' || ! ReminderMoments::isDaytime($now) || $this->rules->reader()(null, 'WEEK') === [] || ! Cache::add("teacher-week:{$this->context->tenantId()}:$day", true, now()->addDay())) {
            return;
        }
        $titles = $this->standing->published();
        foreach ($this->courses->teachers(array_map(strval(...), array_keys($titles))) as $teacher => $mine) {
            $waiting = array_sum($this->results->ungraded($mine));
            $oldest = $waiting === 0 ? null : $this->deadlines->oldestUngraded($mine);
            $people = $this->attention->of(array_intersect_key($titles, array_flip($mine)));
            if ($waiting === 0 && $people === []) {
                continue;
            }
            $lines = [];
            if ($waiting > 0) {
                $days = $oldest === null ? 0 : (int) (new DateTimeImmutable($oldest))->setTimezone($now->getTimezone())->setTime(0, 0)->diff($now->setTime(0, 0))->format('%a');
                $lines[] = "Por calificar: $waiting.".($days > 1 ? " Lo más antiguo espera hace $days días." : '');
            }
            foreach (array_slice($people, 0, self::NAMED) as $p) {
                $lines[] = "{$p['name']}, en {$p['course']}: ".RemindDeadlines::join($p['reasons']).'.';
            }
            if (count($people) > self::NAMED) {
                $lines[] = 'Y '.(count($people) - self::NAMED).' más.';
            }
            $this->notifier->send([(string) $teacher], 'REMINDER', $people === [] ? 'Tu semana empieza con entregas por calificar' : (count($people) === 1 ? 'Una persona necesita tu atención' : count($people).' personas necesitan tu atención'),
                implode("\n", $lines), $people === [] ? '/por-calificar' : '/alumnos', "week:$day", email: false, action: $people === [] ? 'Calificar' : 'Ver quiénes');
        }
    }

    /** @param Deadline $item */
    private function tell(array $item, string $title, string $body, string $action, string $key): void
    {
        $this->notifier->send(array_map(strval(...), array_keys($this->courses->teachers([$item['course_id']]))), 'REMINDER', $title, $body, "/cursos/{$item['course_id']}/{$item['id']}", $key, email: false, action: $action);
    }

    /**
     * La fecha de todos: quien tiene más plazo es otra historia.
     *
     * @param  Deadline  $item
     */
    private static function closes(array $item, DateTimeImmutable $now): ?DateTimeImmutable
    {
        return $item['closes_at'] === null ? null : (new DateTimeImmutable((string) $item['closes_at']))->setTimezone($now->getTimezone());
    }

    private static function delivered(int $done, int $all): string
    {
        return $done === 1 ? "1 de $all ya entregó." : "$done de $all ya entregaron.";
    }
}
