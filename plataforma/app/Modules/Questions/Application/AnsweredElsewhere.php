<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\RemoteQuestions;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Variants;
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

        return ['fraction' => min(1.0, max(0.0, $checked['fraction'] ?? abort(422, 'Esta pregunta la califica un docente.'))), 'result' => $checked['result']];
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
                $data[$key] = $key === 'image' && is_string($value['id'] ?? null) && ($value['url'] ?? null) !== null ? [...$value, 'url' => $link($value['id'])] : self::links($value, $link);
            }
        }

        return $data;
    }
}
