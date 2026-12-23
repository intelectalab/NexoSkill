<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\QuestionStore;
use App\Modules\Questions\Domain\KindCatalog;
use App\Shared\Files\UnreadableFile;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Trae a un banco las preguntas de un archivo. Entran como borrador: ningún alumno las ve hasta que alguien las
 * revisa y las publica. Una con problemas no detiene a las demás, y una que ya está no entra dos veces.
 */
final readonly class ImportQuestions
{
    /** Por archivo: más no terminan en lo que dura una petición. */
    public const int MAX = 500;

    public function __construct(private Banks $banks, private QuestionStore $questions, private TenantContext $context, private CurrentPerson $person) {}

    /**
     * @param  int  $level  para las que no lo traen
     * @param  string  $unit  la materia de los temas nuevos que no la traen
     * @param  bool  $save  si no, solo cuenta qué pasaría
     * @return array{saved: bool, ready: list<array{number: int, name: string, kind: string, topic: string, notes: list<string>}>, errors: list<array{number: int, name: string, message: string}>, repeated: int, new_topics: list<string>}
     *
     * @throws UnreadableFile
     */
    public function __invoke(string $bankId, string $path, string $extension, int $level, string $unit, bool $save): array
    {
        $found = $extension === 'xml' ? MoodleXml::read($path) : QuestionSheet::read($path, $extension);
        if ($found === []) {
            throw new UnreadableFile('El archivo no tiene preguntas.');
        }
        if (count($found) > self::MAX) {
            throw new UnreadableFile('El archivo tiene más de '.self::MAX.' preguntas. Divídelo en varios.');
        }

        return DB::transaction(function () use ($bankId, $found, $level, $unit, $save): array {
            if ($save) {
                // Dos veces el mismo archivo a la vez: la segunda espera y ya las encuentra
                DB::table('question_banks')->where('id', $bankId)->lockForUpdate()->value('id');
            }
            $topics = $this->topics($bankId);
            $known = $this->known($bankId, $found);
            $ready = $errors = $new = [];
            $repeated = 0;

            foreach ($found as $one) {
                $title = $one->topic === '' ? 'Importadas' : Str::squish($one->topic);
                $key = self::key($title);
                try {
                    if ($one->data === null) {
                        throw new NotConverted($one->error);
                    }
                    if (mb_strlen($title) > 150) {
                        throw new NotConverted('El tema admite hasta 150 letras.');
                    }
                    $this->questions->compose($one->data, 1);
                } catch (NotConverted $e) {
                    $errors[] = ['number' => $one->number, 'name' => $one->name, 'message' => $e->getMessage()];

                    continue;
                } catch (ValidationException $e) {
                    $errors[] = ['number' => $one->number, 'name' => $one->name, 'message' => (string) collect($e->errors())->flatten()->first()];

                    continue;
                }

                $print = self::print($one->data['kind'], $one->data['stem'], $one->data['content']);
                if (isset($known[$print])) {
                    $repeated++;

                    continue;
                }
                $known[$print] = true;

                if (! isset($topics[$key])) {
                    $in = Str::limit($one->unit === '' ? $unit : $one->unit, 150, '');
                    $new[] = "$in · $title";
                    $topics[$key] = $save ? $this->banks->saveTopic($bankId, null, ['unit' => $in, 'title' => $title]) : '';
                }
                if ($save) {
                    $this->questions->save($bankId, null, [...$one->data, 'topic_id' => $topics[$key], 'level' => $one->level ?? $level]);
                }
                $ready[] = ['number' => $one->number, 'name' => $one->name, 'kind' => $one->data['kind'], 'topic' => $title, 'notes' => $one->notes];
            }

            if ($save && $ready !== []) {
                DB::table('audit_events')->insert([
                    'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'question.imported',
                    'subject_type' => 'question_bank', 'subject_id' => $bankId, 'changes_json' => json_encode(['count' => count($ready)], JSON_THROW_ON_ERROR),
                ]);
            }

            return ['saved' => $save, 'ready' => $ready, 'errors' => $errors, 'repeated' => $repeated, 'new_topics' => $new];
        });
    }

    /** @return array<string, string> por su título, sin tildes ni mayúsculas */
    private function topics(string $bankId): array
    {
        $out = [];
        foreach (DB::table('skills')->where('bank_id', $bankId)->where('status', 'ACTIVE')->orderBy('order_index')->get(['id', 'title']) as $topic) {
            $out[self::key($topic->title)] ??= $topic->id;
        }

        return $out;
    }

    private static function key(string $title): string
    {
        return Str::of($title)->ascii()->lower()->squish()->value();
    }

    /**
     * Las del banco que tienen el mismo enunciado que alguna del archivo.
     *
     * @param  list<Found>  $found
     * @return array<string, true>
     */
    private function known(string $bankId, array $found): array
    {
        $stems = array_values(array_unique(array_map(fn (Found $f): string => trim($f->data['stem'] ?? ''), $found)));
        $rows = DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_versions as v', 'v.question_id', '=', 'q.id')
            ->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
            ->where('t.bank_id', $bankId)->where('q.status', '<>', 'ARCHIVED')->whereIn(DB::raw("v.prompt_json->>'stem'"), $stems)
            ->get(['v.kind', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']);
        $known = [];
        foreach ($rows as $row) {
            $version = QuestionStore::decode($row);
            $known[self::print($version['kind'], $version['prompt']['stem'], KindCatalog::get($version['kind'])->form($version['prompt'], $version['secret'], $version['feedback']))] = true;
        }

        return $known;
    }

    /**
     * Dos preguntas son la misma si dicen lo mismo, en cualquier orden.
     *
     * @param  array<array-key, mixed>  $content
     */
    private static function print(string $kind, string $stem, array $content): string
    {
        $texts = [];
        array_walk_recursive($content, function (mixed $value, int|string $key) use (&$texts): void {
            if ($key !== 'feedback' && is_string($value) && trim($value) !== '' && trim($value) !== '0') {
                $texts[] = trim($value);
            }
        });
        sort($texts);

        return hash('sha256', json_encode([$kind, trim($stem), $texts], JSON_THROW_ON_ERROR));
    }
}
