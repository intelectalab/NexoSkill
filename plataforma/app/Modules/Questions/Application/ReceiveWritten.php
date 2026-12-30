<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Modules\Questions\Application\Import\Found;
use App\Modules\Questions\Application\Import\ImportQuestions;
use App\Modules\Questions\Application\Import\Wanted;
use App\Modules\Questions\Domain\Variants;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** @phpstan-import-type Written from WrittenQuestions */
final readonly class ReceiveWritten implements WrittenQuestions
{
    /** Ninguno: no hay temas ni preguntas repetidas que mirar. */
    private const string NO_BANK = '00000000-0000-0000-0000-000000000000';

    public function __construct(private Banks $banks, private ImportQuestions $import, private QuestionStore $questions, private ProveWritten $prove) {}

    public function place(string $bankId, ?string $topicId): array
    {
        $course = $this->banks->authorize($bankId);
        $topic = $topicId === null ? '' : DB::table('skills')->where('id', $topicId)->where('bank_id', $bankId)->where('status', 'ACTIVE')->value('title');

        return ['course_id' => $course, 'topic' => $topic ?? throw ValidationException::withMessages(['topic_id' => 'Esa categoría ya no está en el banco. Elige otra.'])];
    }

    public function look(string $bankId, array $list): array
    {
        if ($list === []) {
            return ['ready' => [], 'discarded' => []];
        }
        $seen = ($this->import)($bankId, self::found($list), new Wanted);
        $discarded = array_map(fn (array $e): array => ['number' => $e['number'], 'name' => $e['name'], 'message' => $e['message']], $seen['errors']);
        foreach ($seen['repeats'] as $r) {
            $discarded[] = ['number' => $r['number'], 'name' => $r['name'], 'message' => 'Ya está en el banco.'];
        }

        // Está bien escrita; falta ver que la respuesta sea la de esa pregunta
        $ready = [];
        foreach ($seen['ready'] as $one) {
            $problem = $this->prove->problem($list[$one['number'] - 1]);
            if ($problem === null) {
                $ready[] = $one;
            } else {
                $discarded[] = ['number' => $one['number'], 'name' => $one['name'], 'message' => $problem];
            }
        }

        return ['ready' => $ready, 'discarded' => $discarded];
    }

    public function check(array $list): array
    {
        return $this->look(self::NO_BANK, $list);
    }

    public function bankOf(string $courseId): string
    {
        return $this->banks->idFor($courseId);
    }

    public function worked(array $question): array
    {
        $version = Variants::pick($this->questions->compose($question, 1, explained: false)['version'], 1);

        return ['asked' => (string) $version['prompt']['stem'], 'value' => (float) $version['secret']['answer'], 'unit' => (string) $version['secret']['unit']];
    }

    public function solve(array $question): array
    {
        return $this->prove->solve($question);
    }

    public function keep(string $bankId, array $list, ?string $topicId, string $topic, int $level): array
    {
        $this->banks->authorize($bankId);

        $seen = ($this->import)($bankId, self::found($list), new Wanted(save: true, level: $level, unit: 'Creadas con IA', topicId: $topicId, topic: $topic, byAi: true));

        return array_map(fn (array $q): array => ['id' => (string) $q['id'], 'kind' => (string) $q['kind'], 'stem' => (string) $q['stem'], 'published' => ! in_array($q['kind'], ProveWritten::KINDS, true)], $seen['ready']);
    }

    /**
     * @param  list<Written>  $list
     * @return list<Found>
     */
    private static function found(array $list): array
    {
        return array_map(fn (array $q, int $i): Found => new Found($i + 1, Found::nameOf($q['kind'] === 'tf' ? $q['content']['statements'][0]['text'] : $q['stem']), data: ['kind' => $q['kind'], 'stem' => $q['stem'], 'hint' => $q['hint'], 'explanation' => $q['explanation'], 'content' => $q['content']]), $list, array_keys($list));
    }
}
