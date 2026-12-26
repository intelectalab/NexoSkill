<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Assessment\Application\Contracts\Deadlines;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Notices\Domain\AutomaticMail;
use App\Modules\Notices\Domain\DeadlineFacts;
use App\Modules\Notices\Domain\DeadlineMessage;
use App\Modules\Notices\Domain\ReminderMoments;
use App\Modules\Practice\Application\Contracts\WeakTopics;
use App\Shared\Tenancy\Level;
use DateTimeImmutable;
use Illuminate\Support\Facades\DB;

/**
 * A quién se le recuerda lo que está por cerrar. Todo lo de un día va en un solo aviso y, como mucho, en un correo.
 *
 * @phpstan-import-type Deadline from Deadlines
 *
 * @phpstan-type Line array{key: string, ripe: bool, hours: int, last: bool, urgent: bool, due: DateTimeImmutable, state: string, answered: int, student: string, child: bool, item: Deadline}
 */
final readonly class StudentReminders
{
    /** A quien empezó y no envió: ya no hay tiempo para un correo. */
    private const int URGENT = 2;

    /** Más tarde, «ya se abrió» no es noticia. */
    private const int OPENED = 12;

    /** Lo que esa persona no puede abrir no se le recuerda. Si solo espera a que termine lo anterior, sí: la fecha corre igual. */
    private const array SHUT = ['TRIAL', 'MODULE', 'PAYMENT', 'OPENS', 'STARTS', 'ENDED', 'CLOSED', 'GONE'];

    public function __construct(private Deadlines $deadlines, private CourseStanding $standing, private CourseItems $items, private WeakTopics $weak, private StudentDirectory $people, private Guardianship $families, private ReminderRules $rules, private AutomaticMails $mails, private Notifier $notifier) {}

    public function opened(DateTimeImmutable $now): void
    {
        $hours = $this->rules->reader();
        foreach ($this->deadlines->opened($now->modify('-'.self::OPENED.' hours'), $now) as $item) {
            if ($hours($item['course_id'], 'DUE') === []) {
                continue;
            }
            $same = [];
            $key = RemindDeadlines::key('opened', $item['id'], 0, new DateTimeImmutable((string) $item['opens_at']));
            $told = DB::table('notifications')->where('dedupe_key', $key)->pluck('user_id')->flip()->all();
            foreach ($item['people'] as $student => $p) {
                if ($p['state'] !== 'NONE' || isset($told[$student]) || $this->isShut($student, $item)) {
                    continue;
                }
                $due = $p['due'] === '' ? null : self::here($p['due'], $now);
                if ($due !== null && $due <= $now) {
                    continue;
                }
                $has = array_filter([$p['minutes'] === null ? null : self::count($p['minutes'], 'minuto', 'minutos'), $p['attempts'] === null ? null : self::count($p['attempts'], 'intento', 'intentos')]);
                $body = implode(' ', array_filter(["Es de {$item['course']}.", $due === null ? null : 'Se cierra el '.DeadlineMessage::exact($due).'.', $has === [] ? null : 'Tienes '.implode(' y ', $has).'.']));
                // Si además cierra pronto, este aviso ya lo dice
                $slot = $due === null ? null : ReminderMoments::today($due, $now, $hours($item['course_id'], 'DUE'));
                $covers = $slot === null ? [] : [RemindDeadlines::key('due', $item['id'], $slot['hours'], $due)];
                $same[$body.implode('', $covers)][] = [$student, $body, $covers];
            }
            foreach ($same as $list) {
                $this->notifier->send(array_column($list, 0), 'DATE', 'Ya se abrió '.DeadlineMessage::quote($item['title']), $list[0][1], "/cursos/{$item['course_id']}/{$item['id']}", $key, action: 'Verlo', covers: $list[0][2]);
            }
        }
    }

    public function closing(DateTimeImmutable $now): void
    {
        $waiting = $this->waiting($now);
        $ripe = array_filter($waiting, fn (array $lines): bool => array_filter($lines, fn (array $l): bool => $l['ripe']) !== []);
        if ($ripe === []) {
            return;
        }
        [$told, $mailed] = $this->told(array_map(strval(...), array_keys($ripe)), $now);
        $ready = [];
        foreach ($ripe as $person => $lines) {
            $lines = array_values(array_filter($lines, fn (array $l): bool => ! isset($told[$person][$l['key']]) && ! $this->isShut($l['student'], $l['item'])));
            if (array_filter($lines, fn (array $l): bool => $l['ripe']) !== []) {
                usort($lines, fn (array $a, array $b): int => $a['due'] <=> $b['due']);
                $ready[$person] = $lines;
            }
        }
        $this->write($ready, $mailed, $now);
    }

    /** @return array<string, list<Line>> lo de hoy, por quien lo recibe: el alumno, su familia o los dos */
    private function waiting(DateTimeImmutable $now): array
    {
        $hours = $this->rules->reader();
        $moments = $hours(null, 'DUE');
        if ($moments === []) {
            return [];
        }
        $items = $this->deadlines->between($now, $now->modify('+'.(max($moments) + 24).' hours'));
        $about = $this->standing->about(array_values(array_unique(array_column($items, 'course_id'))));
        $day = ReminderMoments::isDaytime($now);
        $lines = $young = [];
        foreach ($items as $item) {
            if ($hours($item['course_id'], 'DUE') === []) {
                continue;
            }
            $level = $about[$item['course_id']]['level'] ?? null;
            foreach ($item['people'] as $student => $p) {
                $due = self::here($p['due'], $now);
                if ($p['state'] === 'DONE' || $due <= $now) {
                    continue;
                }
                $urgent = $p['state'] === 'STARTED' && $due <= $now->modify('+'.self::URGENT.' hours');
                $slot = $urgent ? ['hours' => self::URGENT, 'ripe' => true, 'last' => true] : ($day ? ReminderMoments::today($due, $now, $moments) : null);
                // Quien ya empezó no necesita que se lo recuerden días antes
                if ($slot === null || (! $slot['last'] && $p['state'] === 'STARTED')) {
                    continue;
                }
                $line = [...$slot, 'key' => RemindDeadlines::key('due', $item['id'], $slot['hours'], $due), 'urgent' => $urgent, 'due' => $due, 'state' => $p['state'], 'answered' => $p['answered'], 'student' => (string) $student, 'child' => false, 'item' => $item];
                $level === Level::Kinder->value || $lines[(string) $student][] = $line;
                in_array($level, [Level::Kinder->value, Level::Primary->value], true) && $young[(string) $student][] = $line;
            }
        }
        foreach ($young === [] ? [] : $this->families->familiesOf(array_map(strval(...), array_keys($young))) as $family => $children) {
            foreach ($children as $child) {
                foreach ($young[$child] ?? [] as $line) {
                    $lines[$family][] = [...$line, 'key' => "{$line['key']}:$child", 'child' => true];
                }
            }
        }

        return $lines;
    }

    /**
     * @param  array<string, list<Line>>  $ready
     * @param  array<string, true>  $mailed
     */
    private function write(array $ready, array $mailed, DateTimeImmutable $now): void
    {
        $names = $this->people->describe(array_values(array_unique(array_merge([], ...array_map(fn (array $l): array => array_column(array_filter($l, fn (array $x): bool => $x['child']), 'student'), array_values($ready))))));
        $weak = $this->weakest($ready);
        $dated = $this->mails->mentions(AutomaticMail::Due, 'cuando');
        $same = [];
        foreach ($ready as $person => $lines) {
            $messages = array_map(fn (array $l): DeadlineMessage => DeadlineMessage::write(new DeadlineFacts(
                $l['item']['kind'], $l['item']['title'], $l['item']['course'], $l['due'], $l['state'] === 'STARTED' ? ($l['item']['kind'] === 'QUIZ' ? $l['answered'] : 1) : null, $l['item']['total'], $l['item']['minutes'],
                $l['item']['kind'] === 'QUIZ' ? $weak[$l['item']['course_id']][$l['student']] ?? null : null, $l['item']['late'] !== 'NO', $l['item']['late'] === 'PENALTY', $l['child'] ? $names[$l['student']]['first_name'] ?? '' : null,
            ), $now), $lines);
            $one = count($lines) === 1;
            $body = $one ? $messages[0]->body : implode("\n", array_map(fn (DeadlineMessage $m): string => "{$m->title}. {$m->body}", $messages));
            $titles = array_map(fn (array $l): string => $l['item']['title'].($l['child'] ? ', de '.($names[$l['student']]['first_name'] ?? '') : ''), $lines);
            $first = $lines[0]['item'];
            $notice = [
                'title' => $one ? $messages[0]->title : 'Se cierran pronto '.RemindDeadlines::join(array_map(fn (string $t): string => DeadlineMessage::quote($t), $titles)), 'body' => $body,
                'path' => match (true) {
                    $lines[0]['child'] => '/',
                    ! $one => '/calendario',
                    $messages[0]->action === 'Repasar primero' => "/cursos/{$first['course_id']}/practicar",
                    default => "/cursos/{$first['course_id']}/{$first['id']}",
                },
                'action' => $one ? $messages[0]->action : ($lines[0]['child'] ? 'Ver cómo va' : 'Ver mi calendario'),
                'severity' => array_filter($lines, fn (array $l): bool => $l['urgent']) !== [] ? 'URGENT' : (array_filter($lines, fn (array $l): bool => $l['last']) !== [] ? 'WARNING' : 'INFO'),
                'email' => ! isset($mailed[$person]) && array_filter($lines, fn (array $l): bool => ! $l['urgent']) !== [] && $this->mails->isEnabled(AutomaticMail::Due),
                // Lo que escribió la institución antes de que hubiera varios momentos dice «mañana»: solo sirve si es mañana
                'mail' => $dated || array_filter($lines, fn (array $l): bool => $l['due']->modify('-1 minute')->format('Y-m-d') !== $now->modify('+1 day')->format('Y-m-d')) === [] ? AutomaticMail::Due : null,
                'values' => ['actividad' => RemindDeadlines::join($titles), 'cuando' => $one ? $messages[0]->when : 'se cierran pronto', 'detalle' => $body],
                'covers' => array_column($lines, 'key'),
            ];
            $id = md5(serialize($notice));
            $same[$id]['notice'] = $notice;
            $same[$id]['people'][] = (string) $person;
        }
        foreach ($same as ['notice' => $n, 'people' => $people]) {
            $this->notifier->send($people, 'REMINDER', $n['title'], $n['body'], $n['path'], $n['covers'][0], $n['email'], $n['mail'], $n['values'], $n['severity'], $n['action'], $n['covers']);
        }
    }

    /**
     * @param  array<string, list<Line>>  $ready
     * @return array<string, array<string, string>> por curso y alumno
     */
    private function weakest(array $ready): array
    {
        $students = [];
        foreach (array_merge([], ...array_values($ready)) as $line) {
            $line['item']['kind'] !== 'QUIZ' || $line['state'] !== 'NONE' || $students[$line['item']['course_id']][$line['student']] = true;
        }
        $weak = [];
        foreach ($students as $course => $ids) {
            $weak[$course] = $this->weak->of((string) $course, array_map(strval(...), array_keys($ids)));
        }

        return $weak;
    }

    /**
     * @param  list<string>  $people
     * @return array{array<string, array<string, true>>, array<string, true>} lo que ya se le dijo a cada quien, y a quién le salió hoy un correo
     */
    private function told(array $people, DateTimeImmutable $now): array
    {
        $told = $mailed = [];
        foreach (DB::table('notifications')->whereIn('user_id', $people)->where('created_at', '>', $now->modify('-32 days'))->whereRaw("payload ?? 'covers'")->get(['user_id', 'template_code', 'payload', 'created_at']) as $row) {
            $payload = json_decode((string) $row->payload, true, flags: JSON_THROW_ON_ERROR);
            $told[$row->user_id] = [...$told[$row->user_id] ?? [], ...array_fill_keys($payload['covers'], true)];
            if ($row->template_code === 'REMINDER' && $payload['mailed'] && self::here($row->created_at, $now)->format('Y-m-d') === $now->format('Y-m-d')) {
                $mailed[$row->user_id] = true;
            }
        }

        return [$told, $mailed];
    }

    /** @param Deadline $item */
    private function isShut(string $student, array $item): bool
    {
        return in_array($this->items->lockOf($student, $item['course_id'], $item['id']), self::SHUT, true);
    }

    private static function here(string $at, DateTimeImmutable $now): DateTimeImmutable
    {
        return (new DateTimeImmutable($at))->setTimezone($now->getTimezone());
    }

    private static function count(int $n, string $one, string $many): string
    {
        return $n === 1 ? "1 $one" : "$n $many";
    }
}
