<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Participation\Domain\SurveyFlow;
use Illuminate\Support\Collection;

/**
 * Los números de una encuesta, pregunta por pregunta.
 *
 * @phpstan-import-type Question from SurveyFlow
 *
 * @phpstan-type Row array{user: string|null, answers: array<string, mixed>}
 */
final readonly class SurveyResults
{
    public function __construct(private Rooms $rooms, private FileCatalog $files, private CourseDirectory $courses) {}

    /**
     * @param  Collection<int, Row>  $rows
     * @return list<array<string, mixed>>
     */
    public function of(Room $room, Collection $rows): array
    {
        $names = $this->rooms->authors($rows->pluck('user')->all());
        /** @var list<Question> $questions */
        $questions = $room->content['questions'];

        return array_map(function (array $q) use ($rows, $names, $room): array {
            /** @var Collection<int, mixed> $given */
            $given = $rows->map(fn (array $r): mixed => $r['answers'][$q['id']] ?? null)->filter(fn (mixed $v): bool => $v !== null)->values();
            $counts = $given->flatten()->countBy();
            $average = fn (Collection $of): ?float => $of->isEmpty() ? null : round((float) $of->avg(), 1);
            $from = fn (Collection $of, int $a, int $b): array => array_map(fn (int $n): int => $of->countBy()[$n] ?? 0, range($a, $b));

            return ['id' => $q['id'], 'answers' => $given->count(), ...match ($q['kind']) {
                'SHORT', 'TEXT', 'DATE' => ['texts' => $this->written($rows, $q['id'], $names)],
                'FILE' => ['files' => $this->attached($room, $rows, $q['id'], $names)],
                'SCALE', 'STARS' => ['average' => $average($given), 'counts' => $from($given, 1, 5)],
                // Quienes marcan 9 o 10 son los que lo recomendarían
                'NPS' => ['average' => $average($given), 'counts' => $from($given, 0, 10), 'recommend' => $given->isEmpty() ? null : (int) round(100 * $given->filter(fn (mixed $n): bool => $n >= 9)->count() / $given->count())],
                'YESNO' => ['counts' => [$counts['YES'] ?? 0, $counts['NO'] ?? 0]],
                'TABLE' => ['rows' => array_map(function (array $row) use ($given, $average, $from): array {
                    $marks = $given->map(fn (mixed $v): mixed => is_array($v) ? $v[$row['id']] ?? null : null)->filter(fn (mixed $v): bool => $v !== null);

                    return ['average' => $average($marks), 'counts' => $from($marks, 1, 5)];
                }, $q['rows'] ?? [])],
                // En qué lugar queda cada una, en promedio
                'ORDER' => ['places' => array_map(fn (array $o): ?float => $average($given->map(fn (mixed $v): int => (int) array_search($o['id'], (array) $v, true) + 1)), $q['options'])],
                default => ['counts' => array_map(fn (array $o): int => $counts[$o['id']] ?? 0, $q['options'])],
            }];
        }, $questions);
    }

    /**
     * Las demás encuestas de esta persona que hacen alguna de las mismas preguntas.
     *
     * @return list<array{course: string, item: string, title: string, course_title: string, same: int}>
     */
    public function comparable(Room $room): array
    {
        $mine = self::keys($room->content['questions']);
        $found = [];
        foreach ($this->courses->taught() as $courseId => $courseTitle) {
            $snapshot = $this->courses->lastPublished($courseId);
            foreach (array_merge([], ...array_column($snapshot['sections'] ?? [], 'items')) as $item) {
                $same = $item['type'] === 'SURVEY' && $item['id'] !== $room->itemId ? count(array_intersect_key($mine, self::keys($item['content']['questions']))) : 0;
                if ($same > 0) {
                    $found[] = ['course' => $courseId, 'item' => $item['id'], 'title' => $item['title'], 'course_title' => $courseTitle, 'same' => $same];
                }
            }
        }

        return $found;
    }

    /**
     * Los resultados de otra, puestos en las preguntas de esta.
     *
     * @param  Collection<int, Row>  $rows
     * @return array<string, array<string, mixed>>
     */
    public function against(Room $mine, Room $other, Collection $rows): array
    {
        $theirs = self::keys($other->content['questions']);
        $results = array_column($this->of($other, $rows), null, 'id');
        $found = [];
        foreach (self::keys($mine->content['questions']) as $key => $q) {
            if (isset($theirs[$key], $results[$theirs[$key]['id']])) {
                // Solo números: lo que se escribió se lee en su propia encuesta
                $found[$q['id']] = array_diff_key($results[$theirs[$key]['id']], ['texts' => true, 'files' => true, 'id' => true]);
            }
        }

        return $found;
    }

    /**
     * Dos preguntas son la misma si se responden igual y dicen lo mismo, con las mismas opciones en el mismo orden.
     *
     * @param  list<Question>  $questions
     * @return array<string, Question>
     */
    private static function keys(array $questions): array
    {
        $keys = [];
        foreach ($questions as $q) {
            $words = array_map(fn (string $t): string => mb_strtolower(trim($t)), [$q['text'], ...array_column($q['options'], 'text'), ...array_column($q['rows'] ?? [], 'text')]);
            $keys[$q['kind'].'|'.implode('|', $words)] = $q;
        }

        return $keys;
    }

    /**
     * @param  Collection<int, Row>  $rows
     * @param  array<string, array{name: string, staff: bool, me: bool}>  $names
     * @return list<array{text: string, name: string|null}>
     */
    private function written(Collection $rows, string $id, array $names): array
    {
        return array_values($rows->filter(fn (array $r): bool => isset($r['answers'][$id]))
            ->map(fn (array $r): array => ['text' => (string) $r['answers'][$id], 'name' => $names[$r['user'] ?? '']['name'] ?? null])->all());
    }

    /**
     * @param  Collection<int, Row>  $rows
     * @param  array<string, array{name: string, staff: bool, me: bool}>  $names
     * @return list<array<string, mixed>>
     */
    private function attached(Room $room, Collection $rows, string $id, array $names): array
    {
        $described = $this->files->describe(array_values(array_filter($rows->flatMap(fn (array $r): array => (array) ($r['answers'][$id] ?? []))->all(), is_string(...))));
        $found = [];
        foreach ($rows as $r) {
            foreach ((array) ($r['answers'][$id] ?? []) as $fileId) {
                if (isset($described[$fileId]) && $described[$fileId]['status'] !== 'INFECTED') {
                    $found[] = [...$described[$fileId], 'by' => $names[$r['user'] ?? '']['name'] ?? null,
                        'url' => $described[$fileId]['status'] === 'CLEAN' ? $this->files->temporaryLink($fileId, $room->personId) : null];
                }
            }
        }

        return $found;
    }
}
