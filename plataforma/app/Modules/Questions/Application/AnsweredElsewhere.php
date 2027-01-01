<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\RemoteQuestions;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Text\Marks;
use Closure;
use Illuminate\Support\Facades\DB;

/**
 * Quien llama ya está dentro de una transacción con permiso de servidor.
 *
 * @phpstan-import-type Version from Judge
 */
final readonly class AnsweredElsewhere implements RemoteQuestions
{
    public function __construct(private Judge $judge, private QuestionImages $images, private MathService $math) {}

    public function find(string $questionId): ?array
    {
        $row = DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')->where('q.id', $questionId)->where('q.status', 'PUBLISHED')
            ->whereIn('v.kind', KindCatalog::practicable())->first(['v.id', 'v.kind', 'v.prompt_json']);

        return $row === null ? null : ['version' => $row->id, 'kind' => $row->kind, 'title' => (string) (json_decode($row->prompt_json, true, flags: JSON_THROW_ON_ERROR)['stem'] ?? '')];
    }

    public function current(string $questionId): ?string
    {
        return DB::table('questions')->where('id', $questionId)->value('current_version_id');
    }

    public function show(string $versionId, int $seed, Closure $link): array
    {
        $version = $this->version($versionId, $seed);
        $prompt = $this->images->linked($this->judge->present($version, $seed), null);
        if (isset($prompt['audio'])) {
            $prompt['audio'] = $link($prompt['audio']);
        }

        return ['kind' => $version['kind'], 'prompt' => self::links($prompt, $link)];
    }

    public function grade(string $versionId, int $seed, array $response): array
    {
        $this->math->refuseIfTired();
        $checked = $this->judge->last($this->version($versionId, $seed), $response);
        /** @var list<array<string, mixed>> $owed */
        $owed = $checked['result']['owed'] ?? [];

        return ['fraction' => min(1.0, max(0.0, $checked['fraction'] ?? abort(422, 'Esta pregunta la califica un docente.'))), 'result' => [...SaidMedia::each($checked['result'], self::outside(...)), ...($owed === [] ? [] : ['owed' => $this->images->linked($owed, null)])]];
    }

    /** En Moodle no hay sesión de aquí: de un archivo subido queda su nombre, y de un sitio, su enlace. Lo demás se ve igual. */
    private static function outside(string $text): string
    {
        foreach (Marks::embeds($text) as $line) {
            $text = match (true) {
                Marks::files($line) !== [] => str_replace($line, trim(Marks::plain($line).' (se ve en NexoSkill)'), $text),
                str_starts_with($line, '[[sitio:') => str_replace($line, Marks::plain($line), $text),
                default => $text,
            };
        }

        return $text;
    }

    /** @return Version */
    private function version(string $id, int $seed): array
    {
        return Variants::pick(QuestionStore::decode(DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->where('v.id', $id)
            ->sole(['v.kind', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text'])), $seed);
    }

    /**
     * @template K of array-key
     *
     * @param  array<K, mixed>  $data
     * @param  Closure(string): string  $link
     * @return array<K, mixed>
     */
    private static function links(array $data, Closure $link): array
    {
        foreach ($data as $key => $value) {
            if (is_array($value)) {
                $data[$key] = in_array($key, ['image', 'audio', 'video'], true) && is_string($value['id'] ?? null) && ($value['url'] ?? null) !== null ? [...$value, 'url' => $link($value['id'])] : self::links($value, $link);
            }
        }

        return $data;
    }
}
