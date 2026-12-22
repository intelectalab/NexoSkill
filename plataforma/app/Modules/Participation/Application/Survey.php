<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Se responde una vez. En una anónima se guarda aparte quién respondió y qué se respondió.
 *
 * @phpstan-type Question array{id: string, kind: string, text: string, required: bool, options: list<array{id: string, text: string}>}
 */
final readonly class Survey
{
    /** Los resultados de una anónima aparecen de 3 en 3: de a uno dirían de quién son. Al cerrar, aparecen todos. */
    private const int ANONYMOUS_BATCH = 3;

    public function __construct(private TenantContext $context, private Rooms $rooms, private CourseDirectory $courses) {}

    /** @return array<string, mixed> */
    public function show(Room $room): array
    {
        $base = ['text' => $room->content['text'], 'anonymous' => $room->content['anonymous'], 'questions' => $room->content['questions'], 'staff' => $room->staff];

        return $room->staff ? [...$base, ...$this->results($room)]
            : [...$base, 'open' => ! $room->closed, 'answered' => DB::table('survey_participants')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->exists()];
    }

    /** @param array<array-key, mixed> $answers por pregunta */
    public function answer(Room $room, array $answers): void
    {
        abort_if($room->staff, 403);
        $room->requireOpen();
        $clean = $this->read($room->content['questions'], $answers);

        $this->context->elevate(fn () => DB::transaction(function () use ($room, $clean): void {
            $place = ['tenant_id' => $this->context->tenantId(), 'activity_id' => $room->itemId, 'course_id' => $room->courseId];
            // Una petición repetida, o dos pestañas: la segunda no guarda nada
            if (DB::table('survey_participants')->insertOrIgnore([...$place, 'user_id' => $room->personId]) === 1) {
                // Una por una: el lugar de cada respuesta decide con cuáles se muestra
                DB::select('select pg_advisory_xact_lock(hashtextextended(?, 0))', [$room->itemId]);
                $before = DB::table('survey_responses')->where('activity_id', $room->itemId)->count();
                DB::table('survey_responses')->insert([...$place, 'batch' => intdiv($before, self::ANONYMOUS_BATCH), 'user_id' => $room->content['anonymous'] ? null : $room->personId, 'answers_json' => json_encode((object) $clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
            }
        }));
        $this->rooms->done($room);
    }

    /**
     * @param  list<Question>  $questions
     * @param  array<array-key, mixed>  $answers
     * @return array<string, mixed>
     */
    private function read(array $questions, array $answers): array
    {
        $clean = $errors = [];
        foreach ($questions as $q) {
            $raw = $answers[$q['id']] ?? null;
            $options = array_column($q['options'], 'id');
            $value = match ($q['kind']) {
                'ONE' => in_array($raw, $options, true) ? $raw : null,
                'MANY' => is_array($raw) ? array_values(array_intersect($options, $raw)) : null,
                'SCALE' => is_int($raw) && $raw >= 1 && $raw <= 5 ? $raw : null,
                default => is_string($raw) ? trim($raw) : null,
            };
            if ($value === null || $value === '' || $value === []) {
                if ($q['required']) {
                    $errors["answers.{$q['id']}"] = 'Responde esta pregunta.';
                }
            } elseif (is_string($value) && mb_strlen($value) > 2000) {
                $errors["answers.{$q['id']}"] = 'Hasta 2000 letras.';
            } else {
                $clean[$q['id']] = $value;
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $clean;
    }

    /** Para el personal la sala nunca cierra: la fecha está en lo publicado. */
    private function ended(Room $room): bool
    {
        foreach ($this->courses->published($room->courseId)['sections'] ?? [] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['id'] === $room->itemId) {
                    return $item['closes_at'] !== null && now()->gte(Carbon::parse($item['closes_at']));
                }
            }
        }

        return false;
    }

    /** @return array{answered: int, waiting: int, students: int, results: list<array<string, mixed>>} */
    private function results(Room $room): array
    {
        $rows = DB::table('survey_responses')->where('activity_id', $room->itemId)->orderBy('id')->get(['user_id', 'answers_json', 'batch']);
        $total = $rows->count();
        if ($room->content['anonymous'] && ! ($this->ended($room) && $total >= self::ANONYMOUS_BATCH)) {
            $rows = $rows->where('batch', '<', intdiv($total, self::ANONYMOUS_BATCH));
        }
        $waiting = $total - $rows->count();
        $hidden = $total > 0 && $rows->isEmpty();
        $rows = $rows->values()->map(fn (stdClass $r): array => ['user' => $r->user_id, 'answers' => (array) json_decode($r->answers_json, true, flags: JSON_THROW_ON_ERROR)]);
        $names = $this->rooms->authors($rows->pluck('user')->all());
        /** @var list<Question> $questions */
        $questions = $room->content['questions'];

        return ['answered' => $total, 'waiting' => $waiting, 'students' => count($this->courses->students($room->courseId)), 'results' => $hidden ? [] : array_map(function (array $q) use ($rows, $names): array {
            /** @var Collection<int, mixed> $given */
            $given = $rows->pluck("answers.{$q['id']}")->filter(fn (mixed $v): bool => $v !== null);
            $counts = $given->flatten()->countBy();

            return ['id' => $q['id'], 'answers' => $given->count(), ...match ($q['kind']) {
                'TEXT' => ['texts' => $rows->filter(fn (array $r): bool => isset($r['answers'][$q['id']]))
                    ->map(fn (array $r): array => ['text' => $r['answers'][$q['id']], 'name' => $names[$r['user'] ?? '']['name'] ?? null])->values()->all()],
                'SCALE' => ['average' => $given->isEmpty() ? null : round((float) $given->avg(), 1), 'counts' => array_map(fn (int $n): int => $counts[$n] ?? 0, range(1, 5))],
                default => ['counts' => array_map(fn (array $o): int => $counts[$o['id']] ?? 0, $q['options'])],
            }];
        }, $questions)];
    }
}
