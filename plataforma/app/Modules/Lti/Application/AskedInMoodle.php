<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Questions\Application\Contracts\RemoteQuestions;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use stdClass;

/** Cada pregunta de cada intento de un cuestionario de Moodle: qué versión le tocó y cómo le fue. */
final readonly class AskedInMoodle
{
    /** Un examen largo puede volver a pedir una imagen que el navegador ya no guarda. */
    private const int FILE_HOURS = 6;

    public function __construct(private RemoteQuestions $questions, private TenantContext $context) {}

    /** @return array{version: string, title: string, kind: string}|null */
    public function find(string $question): ?array
    {
        return $this->context->elevate(fn (): ?array => $this->questions->find($question));
    }

    /** @return array{kind: string, prompt: array<string, mixed>} */
    public function show(string $site, string $question, string $ref): array
    {
        return $this->context->elevate(function () use ($site, $question, $ref): array {
            $one = $this->one($site, $question, $ref);

            return $this->questions->show($one->question_version_id, (int) $one->seed,
                fn (string $file): string => URL::temporarySignedRoute('qtype.file', now()->startOfHour()->addHours(self::FILE_HOURS), ['file' => $file], absolute: false));
        });
    }

    /**
     * @param  array<array-key, mixed>  $response
     * @param  bool  $keep  falso: solo para mostrar la corrección
     * @return array{fraction: float, result: array<string, mixed>}
     */
    public function grade(string $site, string $question, string $ref, array $response, bool $keep): array
    {
        // Fuera de la transacción: el servicio de matemática puede tardar
        $one = $this->context->elevate(fn (): stdClass => $this->one($site, $question, $ref));
        $graded = $this->context->elevate(fn (): array => $this->questions->grade($one->question_version_id, (int) $one->seed, $response));
        if ($keep) {
            $this->context->elevate(fn () => DB::table('qtype_instances')->where('id', $one->id)
                ->update(['response_json' => json_encode($response, JSON_THROW_ON_ERROR), 'score_fraction' => round($graded['fraction'], 5), 'graded_at' => now()]));
        }

        return $graded;
    }

    /** La misma referencia da siempre la misma pregunta, con los mismos números. */
    private function one(string $site, string $question, string $ref): stdClass
    {
        $find = fn (): ?stdClass => DB::table('qtype_instances as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->where('i.site_id', $site)->where('i.attempt_ref', $ref)->first(['i.id', 'i.question_version_id', 'i.seed', 'v.question_id']);
        $one = $find();
        if ($one === null) {
            $version = $this->questions->current($question) ?? PluginSites::refuse('Esta pregunta ya no existe. Avisa a tu docente.', 404);
            DB::table('qtype_instances')->insertOrIgnore(['id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'site_id' => $site, 'attempt_ref' => $ref,
                'question_version_id' => $version, 'seed' => random_int(1, PHP_INT_MAX)]);
            $one = $find() ?? abort(409);
        }
        $one->question_id === $question || abort(409, 'Esa referencia es de otra pregunta.');

        return $one;
    }
}
