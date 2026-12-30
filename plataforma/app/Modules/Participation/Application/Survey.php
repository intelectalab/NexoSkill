<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Modules\Participation\Domain\SurveyFlow;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Se responde una vez. En una anónima se guarda aparte quién respondió y qué se respondió.
 *
 * @phpstan-import-type Question from SurveyFlow
 */
final readonly class Survey
{
    /** Los resultados de una anónima aparecen de 5 en 5: de a uno dirían de quién son. Al cerrar, aparecen todos si son al menos 5. */
    public const int ENOUGH = 5;

    public function __construct(private TenantContext $context, private Rooms $rooms, private CourseDirectory $courses, private WorkStore $works, private FileCatalog $files, private SurveyResults $results) {}

    /** @return array<string, mixed> */
    public function show(Room $room): array
    {
        $content = $room->content;
        $base = ['text' => $content['text'], 'anonymous' => $content['anonymous'], 'change' => $content['change'] ?? false, 'staff' => $room->staff];
        if ($room->staff) {
            return [...$base, 'questions' => $content['questions'], ...$this->results($room)];
        }
        $answered = DB::table('survey_participants')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->exists();
        $change = ($content['change'] ?? false) && ! $room->closed;
        $sees = match ($content['results'] ?? 'NEVER') {
            'ANSWERED' => $answered,
            'CLOSED' => $room->closed,
            default => false,
        };

        return [...$base, 'questions' => array_values(array_filter($content['questions'], fn (array $q): bool => ! ($q['hidden'] ?? false))),
            'open' => ! $room->closed, 'answered' => $answered, 'can_change' => $answered && $change, 'shares' => $content['results'] ?? 'NEVER',
            ...($answered && $change ? $this->mine($room) : []),
            ...($sees ? $this->shared($room) : [])];
    }

    /** @param array<array-key, mixed> $answers por pregunta */
    public function answer(Room $room, array $answers): void
    {
        abort_if($room->staff, 403);
        $room->requireOpen();
        [$clean, $files] = $this->read($room, $answers);

        $this->context->elevate(fn () => DB::transaction(function () use ($room, $clean, $files): void {
            $place = ['tenant_id' => $this->context->tenantId(), 'activity_id' => $room->itemId, 'course_id' => $room->courseId];
            $json = json_encode((object) $clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
            // Una petición repetida, o dos pestañas: la segunda no guarda nada
            if (DB::table('survey_participants')->insertOrIgnore([...$place, 'user_id' => $room->personId]) === 1) {
                // Una por una: el lugar de cada respuesta decide con cuáles se muestra
                DB::select('select pg_advisory_xact_lock(hashtextextended(?, 0))', [$room->itemId]);
                $before = DB::table('survey_responses')->where('activity_id', $room->itemId)->count();
                DB::table('survey_responses')->insert([...$place, 'batch' => intdiv($before, self::ENOUGH), 'user_id' => $room->content['anonymous'] ? null : $room->personId, 'answers_json' => $json]);
            } elseif (($room->content['change'] ?? false) && ! $room->content['anonymous']) {
                DB::table('survey_responses')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->update(['answers_json' => $json]);
            } else {
                return;
            }
            DB::table('survey_files')->insertOrIgnore(array_map(fn (string $id): array => [...$place, 'file_id' => $id], $files));
        }));
        $this->rooms->done($room);
    }

    /**
     * Lo que se puede mostrar hoy: de una anónima, solo grupos completos.
     *
     * @return array{answered: int, waiting: int, students: int, rows: Collection<int, array{user: string|null, answers: array<string, mixed>}>, enough: bool}
     */
    public function visible(Room $room): array
    {
        $rows = $this->context->elevate(fn (): Collection => DB::table('survey_responses')->where('activity_id', $room->itemId)->orderBy('id')->get(['user_id', 'answers_json', 'batch']));
        $total = $rows->count();
        if ($room->content['anonymous'] && ! ($this->ended($room) && $total >= self::ENOUGH)) {
            $rows = $rows->where('batch', '<', intdiv($total, self::ENOUGH));
        }

        return ['answered' => $total, 'waiting' => $total - $rows->count(), 'students' => count($this->courses->students($room->courseId)), 'enough' => $rows->count() >= self::ENOUGH,
            'rows' => $rows->values()->map(function (stdClass $r): array {
                /** @var array{user: string|null, answers: array<string, mixed>} */
                return ['user' => $r->user_id, 'answers' => (array) json_decode($r->answers_json, true, flags: JSON_THROW_ON_ERROR)];
            })];
    }

    /**
     * @param  array<array-key, mixed>  $answers
     * @return array{array<string, mixed>, list<string>} lo que respondió y los archivos que trae
     */
    private function read(Room $room, array $answers): array
    {
        $clean = $errors = $files = [];
        $raw = [];
        /** @var list<Question> $questions */
        $questions = $room->content['questions'];
        foreach ($questions as $q) {
            $raw[$q['id']] = self::value($q, $answers[$q['id']] ?? null);
        }
        // Lo que no le tocaba, según lo que respondió, no se guarda aunque llegue
        foreach (SurveyFlow::asked($questions, $raw) as $q) {
            $value = $raw[$q['id']];
            $missing = $value === null || $value === '' || $value === [] || ($q['kind'] === 'TABLE' && is_array($value) && $q['required'] && count($value) < count($q['rows'] ?? []));
            $most = $q['kind'] === 'SHORT' ? 200 : 2000;
            if ($missing) {
                if ($q['required']) {
                    $errors["answers.{$q['id']}"] = $q['kind'] === 'TABLE' ? 'Responde todas las filas.' : 'Responde esta pregunta.';
                }
            } elseif (is_string($value) && mb_strlen($value) > $most) {
                $errors["answers.{$q['id']}"] = "Hasta $most letras.";
            } elseif ($q['kind'] === 'FILE') {
                /** @var list<string> $value */
                if (count($this->works->ownWork($value, $room->personId)) !== count($value)) {
                    $errors["answers.{$q['id']}"] = 'Uno de los archivos ya no sirve. Quítalo y súbelo de nuevo.';
                }
                $clean[$q['id']] = $value;
                $files = [...$files, ...$value];
            } else {
                $clean[$q['id']] = $value;
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return [$clean, $files];
    }

    /**
     * Lo que se entiende de una respuesta, o null.
     *
     * @param  Question  $q
     */
    private static function value(array $q, mixed $raw): mixed
    {
        $options = array_column($q['options'], 'id');
        $range = SurveyFlow::NUMBERS[$q['kind']] ?? [0, 0];

        return match ($q['kind']) {
            'ONE' => in_array($raw, $options, true) ? $raw : null,
            'YESNO' => in_array($raw, ['YES', 'NO'], true) ? $raw : null,
            'MANY' => is_array($raw) ? array_values(array_intersect($options, array_filter($raw, is_string(...)))) : null,
            // Todas, cada una una vez
            'ORDER' => is_array($raw) && array_filter($raw, is_string(...)) === $raw && count($raw) === count($options) && array_diff($options, $raw) === [] ? array_values($raw) : null,
            'SCALE', 'STARS', 'NPS' => is_int($raw) && $raw >= $range[0] && $raw <= $range[1] ? $raw : null,
            'TABLE' => is_array($raw) ? array_filter(array_intersect_key($raw, array_flip(array_column($q['rows'] ?? [], 'id'))), fn (mixed $v): bool => is_int($v) && $v >= 1 && $v <= 5) : null,
            'DATE' => is_string($raw) && preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $raw, $d) === 1 && checkdate((int) $d[2], (int) $d[3], (int) $d[1]) ? $raw : null,
            'FILE' => is_array($raw) && count($raw) <= 3 ? array_values(array_unique(array_filter($raw, fn (mixed $id): bool => is_string($id) && preg_match('/^[0-9a-f-]{36}$/', $id) === 1))) : null,
            default => is_string($raw) ? trim($raw) : null,
        };
    }

    /** @return array{mine: object, mine_files: list<array<string, mixed>>} lo que respondió quien mira, en una con nombre */
    private function mine(Room $room): array
    {
        $json = $this->context->elevate(fn (): mixed => DB::table('survey_responses')->where('activity_id', $room->itemId)->where('user_id', $room->personId)->value('answers_json'));

        $given = is_string($json) ? (array) json_decode($json, true, flags: JSON_THROW_ON_ERROR) : [];
        $ids = [];
        foreach ($room->content['questions'] as $q) {
            if ($q['kind'] === 'FILE') {
                $ids = [...$ids, ...array_values((array) ($given[$q['id']] ?? []))];
            }
        }

        return ['mine' => (object) $given, 'mine_files' => array_values($this->files->describe($ids))];
    }

    /** Para el personal la sala nunca cierra: la fecha está en lo publicado. */
    private function ended(Room $room): bool
    {
        foreach ($this->courses->lastPublished($room->courseId)['sections'] ?? [] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['id'] === $room->itemId) {
                    return $item['closes_at'] !== null && now()->gte(Carbon::parse($item['closes_at']));
                }
            }
        }

        return false;
    }

    /** @return array<string, mixed> */
    private function results(Room $room): array
    {
        ['answered' => $answered, 'waiting' => $waiting, 'students' => $students, 'rows' => $rows] = $this->visible($room);

        return ['answered' => $answered, 'waiting' => $waiting, 'students' => $students,
            'results' => $answered > 0 && $rows->isEmpty() ? [] : $this->results->of($room, $rows)];
    }

    /**
     * Lo que ve quien respondió: solo cuántos, nunca lo que escribió otro, y con 5 respuestas o más.
     *
     * @return array<string, mixed>
     */
    private function shared(Room $room): array
    {
        $visible = $this->visible($room);

        return ['total' => $visible['answered'], 'results' => $visible['enough']
            ? array_values(array_filter($this->results->of($room, $visible['rows']), fn (array $r): bool => ! isset($r['texts']) && ! isset($r['files']))) : []];
    }
}
