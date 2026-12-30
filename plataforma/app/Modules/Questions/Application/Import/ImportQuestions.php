<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Judge;
use App\Modules\Questions\Application\ProveWritten;
use App\Modules\Questions\Application\QuestionImages;
use App\Modules\Questions\Application\QuestionStore;
use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Files\UnreadableFile;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Normalizer;
use stdClass;
use Throwable;

/**
 * Trae a un banco las preguntas de un archivo. Entran como borrador: ningún alumno las ve hasta que alguien las
 * revisa y las publica. Una con problemas no detiene a las demás, y una que ya está no entra dos veces.
 *
 * @phpstan-import-type Data from Found
 * @phpstan-import-type Version from Judge
 */
final readonly class ImportQuestions
{
    /** Por archivo: más no terminan en lo que dura una petición. */
    public const int MAX = 500;

    /** Cuántas se muestran como las verá el alumno. */
    private const int PREVIEWS = 30;

    public function __construct(private Banks $banks, private QuestionStore $questions, private QuestionImages $images, private Judge $judge, private TenantContext $context, private CurrentPerson $person) {}

    /**
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function open(string $path, string $extension): array
    {
        return match ($extension) {
            'xml' => MoodleXml::read($path),
            'txt' => QuestionText::read((string) file_get_contents($path)),
            'docx' => QuestionWord::read($path),
            default => QuestionSheet::read($path, $extension),
        };
    }

    /**
     * @param  list<Found>  $found
     * @return array{saved: bool, import: string|null, published: bool, ready: list<array<string, mixed>>, errors: list<array{number: int, line: int|null, name: string, message: string, before: string}>, repeated: int, repeats: list<array{number: int, line: int|null, name: string}>, replaced: int, new_topics: list<string>, images: int, people: bool}
     *
     * @throws UnreadableFile
     */
    public function __invoke(string $bankId, array $found, Wanted $wanted): array
    {
        if ($found === []) {
            throw new UnreadableFile('El archivo no tiene preguntas.');
        }
        if (count($found) > self::MAX) {
            throw new UnreadableFile('El archivo tiene más de '.self::MAX.' preguntas. Divídelo en varios.');
        }

        /** @var array<string, array{id: string, ratio: float}> $stored */
        $stored = [];
        try {
            return DB::transaction(function () use ($bankId, $found, $wanted, &$stored): array {
                return $this->run($bankId, $found, $wanted, $stored);
            });
        } catch (Throwable $e) {
            // Sus filas se deshicieron con lo demás; los archivos hay que quitarlos
            $this->images->forget(array_column($stored, 'id'));
            throw $e;
        }
    }

    /**
     * @param  list<Found>  $found
     * @param  array<string, array{id: string, ratio: float}>  $stored  las imágenes guardadas, por su huella
     * @return array{saved: bool, import: string|null, published: bool, ready: list<array<string, mixed>>, errors: list<array{number: int, line: int|null, name: string, message: string, before: string}>, repeated: int, repeats: list<array{number: int, line: int|null, name: string}>, replaced: int, new_topics: list<string>, images: int, people: bool}
     */
    private function run(string $bankId, array $found, Wanted $wanted, array &$stored): array
    {
        if ($wanted->save) {
            // Dos veces el mismo archivo a la vez: la segunda espera y ya las encuentra
            DB::table('question_banks')->where('id', $bankId)->lockForUpdate()->value('id');
        }
        [$byPath, $byTitle] = $this->topics($bankId);
        foreach ([$wanted->topicId, ...array_column($wanted->places, 'topic')] as $id) {
            if ($id !== null && ! in_array($id, $byPath, true)) {
                throw ValidationException::withMessages(['topic' => 'Esa categoría ya no está en el banco. Elige otra.']);
            }
        }
        $importId = null;
        if ($wanted->save) {
            $importId = (string) Str::uuid7();
            DB::table('question_imports')->insert(['id' => $importId, 'tenant_id' => $this->context->tenantId(), 'bank_id' => $bankId, 'user_id' => $this->person->id(),
                'name' => Str::limit($wanted->byAi ? 'Creadas con IA' : ($wanted->source ?: 'Texto pegado'), 195)]);
        }
        $places = [];
        $known = $this->known($bankId, $found);
        $ready = $errors = $new = $repeats = $prints = $done = $live = [];
        $replaced = 0;

        foreach ($found as $one) {
            $path = self::path($one, $wanted);
            $title = end($path);
            $wrong = function (string $message) use ($one, &$errors): void {
                $errors[] = ['number' => $one->number, 'line' => $one->line, 'name' => $one->name, 'message' => $message, 'before' => $one->before];
            };
            try {
                if ($one->data === null) {
                    throw new NotConverted($one->error);
                }
                if (mb_strlen($title) > 150) {
                    throw new NotConverted('El nombre de la categoría admite hasta 150 letras.');
                }
                $data = self::arranged($one, $wanted);
                $version = $this->questions->compose($data, $one->number, explained: false)['version'];
            } catch (NotConverted $e) {
                $wrong($e->getMessage());

                continue;
            } catch (ValidationException $e) {
                $wrong((string) collect($e->errors())->flatten()->first());

                continue;
            }

            $pictures = array_map(fn (array $p): string => substr(hash('sha256', $p['bytes']), 0, 16), $one->pictures);
            $print = self::print($data['kind'], $data['stem'], $data['content'], $pictures);
            $before = $known[$print] ?? null;
            $replaces = $before !== null && $wanted->repeated === 'replace' && $before['id'] !== '';
            if ($before !== null && $wanted->repeated !== 'keep' && ! $replaces) {
                $repeats[] = ['number' => $one->number, 'line' => $one->line, 'name' => $one->name];

                continue;
            }
            if ($replaces && ! $this->banks->canChange($before['course'], $before['author'])) {
                $wrong('Ya está en el banco y la escribió otra persona: no la puedes reemplazar.');

                continue;
            }
            $known[$print] ??= ['id' => '', 'course' => null, 'author' => null];
            $replaced += (int) $replaces;
            $prints = [...$prints, ...array_fill_keys($pictures, true)];

            $notes = array_values(array_diff($one->notes, [PeopleList::NOTE]));
            foreach ($one->pictures as $picture) {
                if ($picture['alt'] === '') {
                    $notes[] = 'Una imagen no traía descripción. Escríbela en la biblioteca: la oye quien no puede verla.';
                }
            }
            $topicId = $wanted->topicId;
            if ($topicId === null) {
                $named = implode(' › ', $path);
                if (! isset($places[$named])) {
                    // Si el archivo dice solo el tema, sirve una con ese nombre en cualquier parte del banco
                    $there = $byPath[self::key($named)] ?? ($one->path === [] ? $byTitle[self::key($title)] ?? null : null);
                    if ($there === null) {
                        $new[] = $named;
                        $change = $wanted->places[$named] ?? [];
                        $there = $change['topic'] ?? null;
                        if (trim($change['title'] ?? '') !== '') {
                            $path[count($path) - 1] = $title = Str::squish($change['title']);
                        }
                    }
                    $places[$named] = [$there ?? ($wanted->save ? $this->banks->place($bankId, $path, $importId) : ''), $title];
                }
                [$topicId, $title] = $places[$named];
            }
            $saved = null;
            if ($wanted->save) {
                $figures = [];
                foreach ($one->pictures as $i => $picture) {
                    $figures[] = ['image' => $stored[$pictures[$i]] ??= $this->store($picture, $one, $wanted), 'print' => $pictures[$i]];
                }
                $saved = $this->questions->save($bankId, $replaces ? $before['id'] : null, [...$data, 'figures' => $figures, 'topic_id' => $topicId, 'level' => $one->level ?? $wanted->level], explained: false);
                $replaces || DB::table('questions')->where('id', $saved)->update(['import_id' => $importId]);
                $done[] = $saved;
                // Una fórmula de la IA se revisa otra vez antes de que la vea un alumno
                if ($wanted->byAi ? ! in_array($data['kind'], ProveWritten::KINDS, true) : $wanted->publish) {
                    $live[] = $saved;
                }
                if ($wanted->byAi) {
                    DB::table('questions')->where('id', $saved)->update(['origin' => 'AI', 'reviewed_by' => $this->person->id(), 'reviewed_at' => now()]);
                }
            }
            $ready[] = [
                'number' => $one->number, 'line' => $one->line, 'name' => $one->name, 'kind' => $data['kind'], 'id' => $saved, 'stem' => $data['stem'],
                'topic' => $wanted->topicId === null ? $title : (string) DB::table('skills')->where('id', $wanted->topicId)->value('title'),
                'notes' => array_values(array_unique($notes)), 'before' => $one->before, 'kept' => $one->kept, 'images' => count($one->pictures),
                'traits' => Traits::of($data), 'print' => $print, 'shown' => self::shown($data),
                'preview' => ! $wanted->save && count($ready) < self::PREVIEWS ? $this->preview($version, $one) : null,
            ];
        }

        // Las de la IA las acaba de leer, con su respuesta, quien las guarda
        if ($live !== []) {
            $this->questions->publishMany($live);
        }
        // Las que reemplazan a otra no son de esta importación: no hay nada que deshacer
        if ($importId !== null && DB::table('questions')->where('import_id', $importId)->doesntExist()) {
            DB::table('question_imports')->where('id', $importId)->delete();
            $importId = null;
        }
        if ($wanted->save && $ready !== []) {
            DB::table('audit_events')->insert([
                'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => $wanted->byAi ? 'question.written_ai' : 'question.imported',
                'ip_address' => request()->ip(), 'subject_type' => 'question_bank', 'subject_id' => $bankId, 'changes_json' => json_encode(['count' => count($ready)], JSON_THROW_ON_ERROR),
            ]);
        }

        return ['saved' => $wanted->save, 'import' => $importId, 'published' => $live !== [], 'ready' => $ready, 'errors' => $errors, 'repeated' => count($repeats), 'repeats' => $repeats, 'replaced' => $replaced, 'new_topics' => $new, 'images' => count($prints),
            'people' => array_any($found, fn (Found $f): bool => in_array(PeopleList::NOTE, $f->notes, true))];
    }

    /**
     * Con lo que el docente decidió para ella: el caso que faltaba y el «¿» de apertura.
     *
     * @return Data
     */
    private static function arranged(Found $one, Wanted $wanted): array
    {
        assert($one->data !== null);
        $data = $one->data;
        if ($wanted->case !== '' && in_array($one->number, $wanted->caseFor, true)) {
            $data['case'] = $wanted->case;
        }
        if (in_array($one->number, $wanted->openings, true)) {
            if ($data['kind'] === 'tf') {
                $data['content']['statements'][0]['text'] = Traits::opened($data['content']['statements'][0]['text']);
            } else {
                $data['stem'] = Traits::opened($data['stem']);
            }
        }

        return $data;
    }

    /**
     * @param  array{name: string, bytes: string, alt: string}  $picture
     * @return array{id: string, ratio: float}
     */
    private function store(array $picture, Found $one, Wanted $wanted): array
    {
        try {
            return $this->images->addFrom($picture['bytes'], ['alt' => self::alt($picture, $one), 'author' => $wanted->imageAuthor, 'license' => $wanted->imageLicense, 'source' => $wanted->source]);
        } catch (ValidationException $e) {
            $names = ['author' => 'image_author', 'license' => 'image_license'];
            throw ValidationException::withMessages(collect($e->errors())->mapWithKeys(fn (array $m, string $field): array => [$names[$field] ?? 'file' => $m])->all());
        }
    }

    /** @param array{name: string, bytes: string, alt: string} $picture */
    private static function alt(array $picture, Found $one): string
    {
        return $picture['alt'] !== '' ? $picture['alt'] : Str::limit('Figura de: '.$one->name, 295);
    }

    /**
     * Como la recibirá el alumno, sin la respuesta.
     *
     * @param  Version  $version
     * @return array{kind: string, prompt: array<string, mixed>}
     */
    private function preview(array $version, Found $one): array
    {
        $version = Variants::pick($version, $one->number);
        $figures = array_map(fn (array $p): array => ['image' => $this->images->shownFrom($p['bytes'], self::alt($p, $one))], $one->pictures);

        return ['kind' => $version['kind'], 'prompt' => [...$this->judge->present($version, $one->number), ...($figures === [] ? [] : ['figures' => $figures])]];
    }

    /**
     * Cómo queda, para el docente: con la respuesta.
     *
     * @param  Data  $data
     * @return array{stem: string, case: string, explanation: string, lines: list<array{text: string, right: bool|null, to?: string}>}
     */
    private static function shown(array $data): array
    {
        /** @var array<string, mixed> $content */
        $content = $data['content'];
        $line = fn (string $text, ?bool $right = null): array => ['text' => $text, 'right' => $right];
        /** @var list<array{text: string, right: bool|null, to?: string}> $lines */
        $lines = match ($data['kind']) {
            'single', 'multi' => array_map(fn (array $o): array => $line($o['text'], $o['correct']), $content['options']),
            'tf' => [$line('Verdadero', $content['statements'][0]['value']), $line('Falso', ! $content['statements'][0]['value'])],
            'short_text' => [$line(implode(' o ', $content['accepted']), true)],
            'numeric' => [$line($content['value'].(($content['tolerance'] ?? '') === '' ? '' : " ± {$content['tolerance']}"), true)],
            'quantity' => [$line(trim("{$content['formula']} {$content['unit']}"), true)],
            'symbolic', 'letter_formula' => [$line($content['expected'], true)],
            'integral' => [$line("{$content['expected']} + C", true)],
            'value_set' => [$line(implode(' ; ', $content['items']), true)],
            'interval' => [$line((($content['with_low'] ?? false) ? '[' : '(')."{$content['low']}, {$content['high']}".(($content['with_high'] ?? false) ? ']' : ')'), true)],
            'matrix' => array_map(fn (array $row): array => $line(implode(' , ', $row), true), $content['operation'] === 'own' ? $content['result'] : []),
            'multi_stage' => array_map(fn (array $s): array => $line("{$s['text']} → {$s['formula']}", true), $content['stages']),
            'match' => array_map(fn (array $p): array => [...$line($p['left']), 'to' => $p['right']], $content['pairs']),
            'order' => array_map(fn (string $text): array => $line($text), $content['items']),
            'drag_words' => [$line($content['text'])],
            default => [],
        };

        return ['stem' => $data['kind'] === 'tf' ? (string) $content['statements'][0]['text'] : $data['stem'], 'case' => $data['case'] ?? '', 'explanation' => $data['explanation'], 'lines' => $lines];
    }

    /** @return array{array<string, string>, array<string, string>} por su camino y por su nombre, sin tildes ni mayúsculas */
    private function topics(string $bankId): array
    {
        $byPath = $byTitle = [];
        foreach ($this->banks->tree($bankId) as $topic) {
            $byPath[self::key($topic['path'])] ??= $topic['id'];
            // La de más adentro gana: «Fracciones» es el tema, no la materia que se llama igual
            $byTitle[self::key($topic['title'])] = $topic['id'];
        }

        return [$byPath, $byTitle];
    }

    /** @return non-empty-list<string> las categorías hasta la suya, como venían en el archivo */
    private static function path(Found $one, Wanted $wanted): array
    {
        $unit = Str::squish($one->unit);
        $path = $one->path !== [] ? $one->path : ($one->topic === '' ? [$wanted->unit, $wanted->topic] : [$unit === '' ? $wanted->unit : $unit, $one->topic]);
        $path = array_values(array_filter(array_map(Str::squish(...), $path), fn (string $p): bool => $p !== ''));

        return $path === [] ? [$wanted->topic] : $path;
    }

    private static function key(string $title): string
    {
        return Str::of($title)->ascii()->lower()->squish()->value();
    }

    /**
     * Las del banco que tienen el mismo enunciado que alguna del archivo, por su huella.
     *
     * @param  list<Found>  $found
     * @return array<string, array{id: string, course: string|null, author: string|null}>
     */
    private function known(string $bankId, array $found): array
    {
        $stems = array_fill_keys(array_map(fn (Found $f): string => self::normal($f->data['stem'] ?? ''), $found), true);
        $query = fn () => DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')->join('question_versions as v', 'v.question_id', '=', 'q.id')
            ->where('t.bank_id', $bankId)->where('q.status', '<>', 'ARCHIVED');
        $same = $query()->get(['v.id', DB::raw("v.prompt_json->>'stem' as stem")])->filter(fn (stdClass $v): bool => isset($stems[self::normal((string) $v->stem)]))->pluck('id');

        $known = [];
        foreach ($same->chunk(500) as $ids) {
            $rows = $query()->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->whereIn('v.id', $ids->all())
                ->get(['q.id', 'q.created_by', 'b.course_id', 'v.kind', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']);
            foreach ($rows as $row) {
                $version = QuestionStore::decode($row);
                $print = self::print($version['kind'], $version['prompt']['stem'], KindCatalog::get($version['kind'])->form($version['prompt'], $version['secret'], $version['feedback']), array_column($version['prompt']['figures'] ?? [], 'print'));
                $known[$print] = ['id' => $row->id, 'course' => $row->course_id, 'author' => $row->created_by];
            }
        }

        return $known;
    }

    /** Sin tildes, mayúsculas ni signos: «Cuál es?» y «¿Cuál es?» son la misma. Las fórmulas, tal cual. */
    private static function normal(string $text): string
    {
        $text = (string) preg_replace('/\[\[figura \d\]\]/', ' ', $text);

        return Str::squish(FormulaText::outside($text, function (string $part): string {
            $part = (string) preg_replace('/\p{Mn}+/u', '', (string) Normalizer::normalize(mb_strtolower($part), Normalizer::FORM_D));

            return (string) preg_replace(['/[¿?¡!"\'«»“”‘’]+/u', '/(?<!\d)[.,;:]+|[.,;:]+(?!\d)/u'], ['', ' '], $part);
        }));
    }

    /**
     * Dos preguntas son la misma si dicen lo mismo, en cualquier orden, y muestran las mismas imágenes.
     *
     * @param  array<array-key, mixed>  $content
     * @param  array<array-key, string>  $pictures
     */
    private static function print(string $kind, string $stem, array $content, array $pictures): string
    {
        $texts = [];
        array_walk_recursive($content, function (mixed $value, int|string $key) use (&$texts): void {
            if ($key !== 'feedback' && is_string($value) && trim($value) !== '' && trim($value) !== '0') {
                $texts[] = self::normal($value);
            }
        });
        sort($texts);
        $pictures = array_values($pictures);
        sort($pictures);

        return hash('sha256', json_encode([$kind, self::normal($stem), $texts, $pictures], JSON_THROW_ON_ERROR));
    }
}
