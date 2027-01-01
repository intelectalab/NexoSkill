<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\LiveGames\Application\Contracts\PlayedGames;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** La partida como actividad de un módulo: el alumno la hace al responder, y a quien faltó se la marca su docente. */
final readonly class GameItem implements PlayedGames
{
    public const string TYPE = 'GAME';

    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseItems $items, private CourseProgress $progress, private CourseStanding $standing, private StudentDirectory $people) {}

    /**
     * @param  list<array{id: string, course_id: string, title: string, code: string, players: int}>  $games  las abiertas en esta actividad
     * @return array<string, mixed>
     */
    public function show(string $courseId, string $itemId, array $games): array
    {
        $me = $this->person->id();
        if ($this->person->role() === 'STUDENT') {
            $open = $this->items->open($me, $courseId, $itemId, self::TYPE);
            $done = array_any($this->standing->of($courseId, $me), fn (array $s): bool => in_array($itemId, $s['done'], true));

            // El código no hace falta: se entra desde aquí
            return ['staff' => false, 'text' => $open['content']['text'] ?? '', 'done' => $done, 'closed' => $open['closed'], 'games' => array_map(fn (array $g): array => ['id' => $g['id'], 'title' => $g['title'], 'players' => $g['players']], $games), ...self::kind($open['content'], $open['closes_at'])];
        }
        $this->courses->authorize($courseId);
        $item = $this->published($courseId, $itemId);

        return ['staff' => true, 'text' => $item['content']['text'] ?? '', 'closed' => self::isOver($item), 'games' => $games, 'people' => $this->attendance($courseId, $itemId, $item), ...self::kind($item['content'], $item['closes_at'])];
    }

    /**
     * @param  array<string, mixed>  $content
     * @return array<string, mixed>
     */
    private static function kind(array $content, ?string $closes): array
    {
        return GameSettings::isScheduled($content) ? ['mode' => GameSettings::SCHEDULED, 'seconds' => (int) $content['seconds'], 'total' => count($content['questions']), 'closes_at' => $closes] : ['mode' => 'CLASS'];
    }

    /** El título para la partida. Se detiene si no es una partida de este curso o si sus fechas no lo permiten. */
    public function toPlay(string $courseId, string $itemId): string
    {
        $item = $this->published($courseId, $itemId);
        if (GameSettings::isScheduled($item['content'])) {
            Games::refuse('SCHEDULED', 'Esta partida es programada: cada alumno la juega solo, cuando puede. Para jugarla en clase, cámbialo en la actividad.');
        }
        if ($item['hidden'] || self::isOver($item) || ($item['opens_at'] !== null && now()->lt(Carbon::parse($item['opens_at'])))) {
            Games::refuse('ITEM_NOT_OPEN', $item['hidden'] ? 'Esta actividad está oculta. Muéstrala a tus alumnos para jugarla.' : (self::isOver($item) ? 'Esta actividad ya cerró. Cambia su fecha de cierre para jugarla.' : 'Esta actividad todavía no se abre. Cambia su fecha para jugarla.'));
        }

        return $item['title'];
    }

    /** ¿Puede entrar este alumno a la partida de esa actividad? Si cerró mientras se jugaba, se termina. */
    public function isOpenFor(string $courseId, string $itemId): bool
    {
        return in_array($this->items->lockOf($this->person->id(), $courseId, $itemId), [null, 'CLOSED'], true);
    }

    /** Respondió: la actividad queda hecha. */
    public function done(string $courseId, string $itemId): void
    {
        $this->progress->complete($this->person->id(), $courseId, $itemId);
    }

    /**
     * El docente la da por hecha a quien faltó.
     *
     * @param  list<string>  $studentIds
     */
    public function mark(string $courseId, string $itemId, array $studentIds): void
    {
        $this->courses->authorize($courseId);
        $item = $this->published($courseId, $itemId);
        abort_if(array_diff($studentIds, $this->standing->among($item['groups'] ?? null, $this->courses->students($courseId))) !== [], 404);
        foreach ($studentIds as $id) {
            $this->progress->complete($id, $courseId, $itemId);
        }
    }

    public function played(array $itemIds): bool
    {
        return $itemIds !== [] && $this->context->elevate(fn (): bool => DB::table('live_game_answers as a')->join('live_games as g', 'g.id', '=', 'a.game_id')->whereIn('g.activity_id', $itemIds)->exists()
            || DB::table('game_runs')->whereIn('activity_id', $itemIds)->exists());
    }

    /**
     * @param  array<string, mixed>  $item
     * @return list<array{id: string, name: string, state: 'PLAYED'|'MARKED'|'MISSING'}>
     */
    private function attendance(string $courseId, string $itemId, array $item): array
    {
        $standing = array_column($this->standing->of($courseId), 'done', 'student_id');
        $ids = $this->standing->among($item['groups'] ?? null, array_map(strval(...), array_keys($standing)));
        $played = $this->context->elevate(fn (): array => DB::table('live_game_answers as a')->join('live_games as g', 'g.id', '=', 'a.game_id')->where('g.activity_id', $itemId)->distinct()->pluck('a.user_id')
            ->merge(DB::table('game_runs')->where('activity_id', $itemId)->pluck('user_id'))->flip()->all());
        $rows = [];
        foreach ($this->people->describe($ids) as $id => $p) {
            $rows[] = ['id' => $id, 'name' => trim("{$p['first_name']} {$p['last_name']}"), 'state' => ! in_array($itemId, $standing[$id], true) ? 'MISSING' : (isset($played[$id]) ? 'PLAYED' : 'MARKED')];
        }
        // Primero quien falta: es a quien hay que mirar
        usort($rows, fn (array $a, array $b): int => [$a['state'] !== 'MISSING', $a['name']] <=> [$b['state'] !== 'MISSING', $b['name']]);

        return $rows;
    }

    /** @return array<string, mixed> como la tienen publicada los alumnos */
    private function published(string $courseId, string $itemId): array
    {
        abort_unless(($this->courses->items([$itemId])[$itemId]['type'] ?? null) === self::TYPE, 404);
        foreach (array_merge([], ...array_column($this->courses->lastPublished($courseId)['sections'] ?? [], 'items')) as $item) {
            if ($item['id'] === $itemId) {
                return $item;
            }
        }
        Games::refuse('NOT_PUBLISHED', 'Muestra el curso a tus alumnos para poder abrirla.');
    }

    /** @param array<string, mixed> $item */
    private static function isOver(array $item): bool
    {
        return $item['closes_at'] !== null && now()->gte(Carbon::parse($item['closes_at']));
    }
}
