<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Clued;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Escribe preguntas. Una versión publicada no se toca más: cambiarla crea otra, que se usa desde que se
 * publica. Los intentos ya rendidos conservan la suya, y con ella su nota.
 *
 * @phpstan-import-type Version from Judge
 */
final readonly class QuestionStore
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private Banks $banks, private QuestionAudio $audio, private QuestionImages $images, private MathService $math, private Plan $plan, private SaidMedia $said) {}

    /**
     * Valida y separa lo visible de lo secreto, sin guardar nada. También arma la vista previa.
     *
     * @param  array<string, mixed>  $data
     * @param  bool  $explained  si tiene que llevar explicación. Una que vino de un archivo puede no traerla
     * @return array{version: Version, max_points: float}
     */
    public function compose(array $data, int $seed, bool $explained = true): array
    {
        $common = validator($data, [
            'kind' => ['required', Rule::in(KindCatalog::codes())],
            'stem' => ['required', 'string', 'max:4000'],
            'hint' => ['nullable', 'string', 'max:1000'],
            'explanation' => [$explained ? 'required' : 'nullable', 'string', 'max:4000'],
            'case' => ['nullable', 'string', 'max:4000'],
            'figures' => ['nullable', 'array', 'list', 'max:4'],
            'figures.*.image.id' => ['required', 'uuid'],
            'figures.*.image.ratio' => ['required', 'numeric', 'between:0.001,1000'],
            'figures.*.print' => ['nullable', 'string', 'regex:/^[0-9a-f]{16}$/'],
            'content' => ['required', 'array'],
        ], [
            'kind.*' => 'Elige un tipo de actividad.',
            'stem.*' => 'Escribe la pregunta, de hasta 4000 letras.',
            'hint.*' => 'La pista admite hasta 1000 letras.',
            'case.*' => 'El caso admite hasta 4000 letras.',
            'figures.*' => 'Una pregunta admite hasta 4 imágenes. Elígelas de la biblioteca.',
            'explanation.*' => 'Escribe la retroalimentación general, de hasta 4000 letras: el alumno la lee al terminar la pregunta.',
        ]);

        // Los errores de las dos partes juntos: el docente los corrige de una vez
        $errors = $common->errors()->toArray();
        $built = null;
        if (! isset($errors['kind']) && ! isset($errors['content'])) {
            try {
                $kind = KindCatalog::get($data['kind']);
                $built = $kind->build($data['content'], new Ids($seed));
                if ($kind instanceof Clued) {
                    $answers = $kind->answers($built->prompt, $built->secret);
                    $built = new Built($this->images->quiet($built->prompt, $answers), $this->images->quiet($built->secret, $answers), $built->feedback, $built->maxPoints);
                }
            } catch (ValidationException $e) {
                $errors = [...$errors, ...$e->errors()];
            }
        }
        // Lo que va entre llaves en los textos comunes tiene que poder calcularse en todas las variantes
        $values = array_column($built->secret['variants'] ?? [], 'values');
        foreach (['stem', 'case', 'hint', 'explanation'] as $field) {
            $problem = is_string($data[$field] ?? null) ? FormulaText::problem($data[$field]) ?? Variants::problem($data[$field], $values) : null;
            if ($problem !== null) {
                $errors[$field] = [$problem];
            }
        }
        foreach (Arr::dot(is_array($data['content'] ?? null) ? $data['content'] : []) as $at => $text) {
            $problem = is_string($text) ? FormulaText::problem($text) : null;
            if ($problem !== null) {
                $errors["content.$at"] ??= [$problem];
            }
        }
        if ($errors !== [] || ! $built instanceof Built) {
            throw ValidationException::withMessages($errors);
        }

        return ['max_points' => $built->maxPoints, 'version' => [
            'kind' => $data['kind'],
            'prompt' => ['stem' => trim($data['stem']), ...self::around($data), ...$built->prompt],
            'secret' => $this->prepare($data['kind'], $built->secret),
            'feedback' => $built->feedback,
            'hint' => trim((string) ($data['hint'] ?? '')),
            'explanation' => trim((string) ($data['explanation'] ?? '')),
        ]];
    }

    /**
     * El caso que comparte con otras y las imágenes del enunciado, si los lleva.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private static function around(array $data): array
    {
        $case = trim((string) ($data['case'] ?? ''));
        $figures = array_map(fn (array $f): array => ['image' => ['id' => $f['image']['id'], 'ratio' => (float) $f['image']['ratio']], ...(isset($f['print']) ? ['print' => $f['print']] : [])], $data['figures'] ?? []);

        return [...($case === '' ? [] : ['case' => $case]), ...($figures === [] ? [] : ['figures' => $figures])];
    }

    /**
     * Calcula las respuestas que necesitan al servicio de matemática. Si no responde, no se guarda nada.
     *
     * @param  array<string, mixed>  $secret
     * @return array<string, mixed>
     */
    private function prepare(string $kind, array $secret): array
    {
        $kind = KindCatalog::get($kind);
        if (! $kind instanceof Calculated) {
            return $secret;
        }
        $results = [];
        foreach ($kind->toPrepare($secret) as $field => [$job, $data]) {
            try {
                $results[$field] = $this->math->run($job, $data);
            } catch (FormulaError $e) {
                throw ValidationException::withMessages(["content.$field" => $e->getMessage()]);
            }
        }

        return $kind->prepared($secret, $results);
    }

    /**
     * Crea o cambia una pregunta y, si se pide, la publica en el mismo paso.
     *
     * @param  array<string, mixed>  $data
     */
    public function save(string $bankId, ?string $questionId, array $data, bool $explained = true): string
    {
        return DB::transaction(function () use ($bankId, $questionId, $data, $explained): string {
            $latest = null;
            if ($questionId !== null) {
                DB::table('questions')->where('id', $questionId)->lockForUpdate()->value('id');
                $latest = $this->latest($questionId);
                // El tipo no cambia: sería otra pregunta
                $data['kind'] = $latest->kind;
                // Si vino de un archivo sin explicación, se puede corregir sin tener que inventar una
                $explained = $explained && $latest->explanation_text !== '';
            }

            $place = validator($data, [
                'topic_id' => ['nullable', 'uuid', Rule::exists('skills', 'id')->where('bank_id', $bankId)->where('status', 'ACTIVE')],
                'level' => ['nullable', 'integer', 'between:1,5'],
                'publish' => ['boolean'],
                'exam_only' => ['boolean'],
            ], ['topic_id.*' => 'Esa categoría ya no está. Elige otra.', 'level.*' => 'Elige un nivel del 1 al 5, o déjalo vacío.']);
            try {
                $composed = $this->compose($data, random_int(1, PHP_INT_MAX), $explained);
            } catch (ValidationException $e) {
                throw ValidationException::withMessages([...$place->errors()->toArray(), ...$e->errors()]);
            }
            $clean = $place->validate();
            $this->audio->check($composed['version']['prompt'], (bool) ($clean['publish'] ?? false));
            $this->audio->checkClips($data['content'], (bool) ($clean['publish'] ?? false));
            $this->said->check($data);
            $this->images->check($data['content'], sample: false);
            $this->images->check($composed['version']['prompt']['figures'] ?? [], sample: false);

            // Sin categoría no se detiene a nadie: queda en una aparte, y después se mueve
            $row = ['skill_id' => $clean['topic_id'] ?? $this->banks->place($bankId, [Banks::NONE]), 'complexity_level' => ($clean['level'] ?? null) === null ? null : (int) $clean['level'], ...(isset($clean['exam_only']) ? ['exam_only' => (bool) $clean['exam_only']] : [])];
            if ($questionId === null) {
                $needs = KindCatalog::planKey($data['kind']);
                $needs === null || $this->plan->demand($needs);
                $questionId = (string) Str::uuid7();
                DB::table('questions')->insert([...$row, 'id' => $questionId, 'tenant_id' => $this->context->tenantId(), 'created_by' => $this->person->id()]);
            } else {
                DB::table('questions')->where('id', $questionId)->update($row);
            }

            $this->writeVersion($questionId, $latest, $composed['version'], $composed['max_points']);
            if ($clean['publish'] ?? false) {
                $this->publish($questionId);
            }

            return $questionId;
        });
    }

    /** @return array<string, mixed> para el formulario */
    public function show(string $questionId): array
    {
        $place = $this->place($questionId);
        $latest = $this->latest($questionId);
        $version = self::decode($latest);

        return [
            'id' => $questionId,
            'bank_id' => $place->bank_id,
            'topic_id' => $place->skill_id,
            'level' => $place->complexity_level,
            'exam_only' => $place->exam_only,
            'status' => $place->status,
            'version' => $latest->version_number,
            'has_changes' => ! $latest->is_frozen,
            'can_change' => $this->banks->canChange($place->course_id, $place->created_by),
            'used_in' => $this->courses->activitiesWith($questionId),
            'kind' => $version['kind'],
            'stem' => $version['prompt']['stem'],
            'hint' => $version['hint'],
            'explanation' => $version['explanation'],
            'case' => $version['prompt']['case'] ?? '',
            'figures' => $this->images->linked(array_values($version['prompt']['figures'] ?? []), $this->person->id()),
            'content' => $this->images->linked(QuestionImages::whole(KindCatalog::get($version['kind'])->form($version['prompt'], $version['secret'], $version['feedback'])), $this->person->id()),
        ];
    }

    /** Se detiene si la pregunta no existe o si no puede cambiarla. */
    public function authorizeChange(string $questionId): stdClass
    {
        $place = $this->place($questionId);
        abort_unless($this->banks->canChange($place->course_id, $place->created_by), 403, 'Esta pregunta la cambia quien la creó o el administrador.');

        return $place;
    }

    /**
     * Publica varios borradores, o ninguno si uno no puede. Los que ya están publicados se quedan igual.
     *
     * @param  list<string>  $ids
     */
    public function publishMany(array $ids): void
    {
        foreach ($ids as $id) {
            $this->authorizeChange($id);
        }
        $this->publishAll($ids);
    }

    /**
     * De una vez, aunque sean mil. Quien llama ya comprobó que puede cambiarlas.
     *
     * @param  list<string>  $ids
     */
    public function publishAll(array $ids): void
    {
        sort($ids);   // en el mismo orden siempre: dos peticiones a la vez no se bloquean entre sí
        DB::transaction(function () use ($ids): void {
            foreach (array_chunk($ids, 500) as $chunk) {
                $drafts = DB::table('questions')->whereIn('id', $chunk)->where('status', 'DRAFT')->orderBy('id')->lockForUpdate()->pluck('id')->all();
                $latest = DB::table('question_versions')->whereIn('question_id', $drafts)->orderBy('version_number')->get(['id', 'question_id', 'version_number', 'is_frozen', DB::raw("prompt_json->'audio' as audio")])->keyBy('question_id');
                foreach ($latest->whereNotNull('audio') as $version) {
                    $this->audio->check(['audio' => (array) json_decode($version->audio, true, flags: JSON_THROW_ON_ERROR)], true);
                }
                $clips = DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->whereIn('v.id', $latest->pluck('id')->all())
                    ->where(fn ($q) => $q->whereRaw("v.prompt_json::text like '%\"media\"%'")->orWhereRaw("s.answer_key_json::text like '%\"media\"%'"))->get(['v.prompt_json', 's.answer_key_json']);
                foreach ($clips as $version) {
                    $this->audio->checkClips([json_decode($version->prompt_json, true, flags: JSON_THROW_ON_ERROR), json_decode($version->answer_key_json, true, flags: JSON_THROW_ON_ERROR)], true);
                }
                DB::table('question_versions')->whereIn('id', $latest->where('is_frozen', false)->pluck('id')->all())->update(['is_frozen' => true]);
                DB::update("update questions q set status = 'PUBLISHED', current_version_id = v.id from question_versions v where v.id = any (?::uuid[]) and q.id = v.question_id", ['{'.$latest->pluck('id')->implode(',').'}']);
                DB::table('audit_events')->insert(array_values($latest->map(fn (stdClass $v): array => [
                    'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'question.published', 'ip_address' => request()->ip(),
                    'subject_type' => 'question', 'subject_id' => $v->question_id, 'changes_json' => json_encode(['version' => $v->version_number], JSON_THROW_ON_ERROR),
                ])->all()));
            }
        });
    }

    /** Desde ahora los alumnos reciben la última versión, que ya no cambia. */
    private function publish(string $questionId): void
    {
        $latest = $this->latest($questionId);
        if (! $latest->is_frozen) {
            DB::table('question_versions')->where('id', $latest->id)->update(['is_frozen' => true]);
        }
        DB::table('questions')->where('id', $questionId)->update(['current_version_id' => $latest->id, 'status' => 'PUBLISHED']);
        $this->audit('question.published', $questionId, ['version' => $latest->version_number]);
    }

    /** Una que nunca se publicó ni se jugó se borra; las demás se archivan, porque puede haber respuestas. */
    public function remove(string $questionId): void
    {
        DB::transaction(function () use ($questionId): void {
            $question = DB::table('questions')->where('id', $questionId)->lockForUpdate()->sole(['current_version_id']);
            $used = $this->courses->activitiesWith($questionId);
            if ($used !== []) {
                throw ValidationException::withMessages(['question' => 'Está en uso. Quítala antes de: '.implode(', ', $used).'.']);
            }
            DB::table('course_bank_questions')->where('question_id', $questionId)->delete();
            if ($question->current_version_id === null && $this->keepPlayed([$questionId]) === []) {
                DB::table('question_versions')->where('question_id', $questionId)->delete();
                DB::table('questions')->where('id', $questionId)->delete();

                return;
            }
            DB::table('questions')->where('id', $questionId)->update(['status' => 'ARCHIVED']);
            $this->audit('question.archived', $questionId, []);
        });
    }

    /**
     * Lo mismo que quitar una, con muchas. Quien llama ya comprobó que puede y que ninguna está en uso.
     *
     * @param  list<string>  $ids
     */
    public function removeAll(array $ids): void
    {
        foreach (array_chunk($ids, 1000) as $chunk) {
            DB::table('course_bank_questions')->whereIn('question_id', $chunk)->delete();
            /** @var list<string> $never */
            $never = DB::table('questions')->whereIn('id', $chunk)->whereNull('current_version_id')->pluck('id')->all();
            $never = array_values(array_diff($never, $this->keepPlayed($never)));
            DB::table('question_versions')->whereIn('question_id', $never)->delete();
            DB::table('questions')->whereIn('id', $never)->delete();
            DB::table('questions')->whereIn('id', $chunk)->update(['status' => 'ARCHIVED']);
        }
    }

    /**
     * De esos borradores, los que se jugaron en una partida o ya están en una publicada: quien la jugó todavía la mira.
     * Su última versión queda como la suya, así al recuperarlos se pueden usar.
     *
     * @param  list<string>  $drafts
     * @return list<string>
     */
    private function keepPlayed(array $drafts): array
    {
        if ($drafts === []) {
            return [];
        }
        /** @var list<string> $played */
        $played = $this->context->elevate(fn (): array => DB::table('question_versions as v')->whereIn('v.question_id', $drafts)
            ->where(fn (Builder $w) => $w->where('v.is_frozen', true)
                ->orWhereExists(fn (Builder $q) => $q->from('live_game_questions as g')->whereColumn('g.tenant_id', 'v.tenant_id')->whereColumn('g.question_version_id', 'v.id'))
                ->orWhereExists(fn (Builder $q) => $q->from('game_run_questions as r')->whereColumn('r.tenant_id', 'v.tenant_id')->whereColumn('r.question_version_id', 'v.id')))
            ->distinct()->pluck('v.question_id')->all());
        $played === [] || DB::update('update questions q set current_version_id = (select v.id from question_versions v where v.tenant_id = q.tenant_id and v.question_id = q.id order by v.version_number desc limit 1) where q.id = any (?::uuid[])', ['{'.implode(',', $played).'}']);

        return $played;
    }

    public function restore(string $questionId): void
    {
        DB::table('questions')->where('id', $questionId)->where('status', 'ARCHIVED')->update(['status' => 'PUBLISHED']);
    }

    /** Pasa una pregunta del curso al banco general. El curso la sigue teniendo, ahora como referencia. */
    public function makeGeneral(string $questionId, string $courseId, string $topicId): void
    {
        $general = $this->banks->idFor(null);
        if (DB::table('skills')->where('id', $topicId)->where('bank_id', $general)->where('status', 'ACTIVE')->doesntExist()) {
            throw ValidationException::withMessages(['topic_id' => 'Elige una categoría del banco general.']);
        }

        DB::transaction(function () use ($questionId, $courseId, $topicId): void {
            DB::table('questions')->where('id', $questionId)->update(['skill_id' => $topicId]);
            DB::table('course_bank_questions')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'question_id' => $questionId, 'added_by' => $this->person->id()]);
        });
    }

    /**
     * @return Version
     */
    public static function decode(stdClass $row): array
    {
        $json = fn (?string $text): array => $text === null ? [] : (array) json_decode($text, true, flags: JSON_THROW_ON_ERROR);

        return [
            'kind' => $row->kind,
            'prompt' => $json($row->prompt_json),
            'secret' => $json($row->answer_key_json),
            'feedback' => $json($row->distractor_feedback_json),
            'hint' => (string) ($json($row->hints_json)[0] ?? ''),
            'explanation' => $row->explanation_text,
        ];
    }

    /** @param Version $version */
    private function writeVersion(string $questionId, ?stdClass $latest, array $version, float $maxPoints): void
    {
        $json = fn (array $data): string => json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
        $visible = ['prompt_json' => $json($version['prompt']), 'max_points' => $maxPoints];
        $secret = [
            'answer_key_json' => $json($version['secret']),
            'distractor_feedback_json' => $version['feedback'] === [] ? null : $json($version['feedback']),
            'hints_json' => $json($version['hint'] === '' ? [] : [$version['hint']]),
            'explanation_text' => $version['explanation'],
        ];

        if ($latest !== null && ! $latest->is_frozen) {
            DB::table('question_versions')->where('id', $latest->id)->update($visible);
            DB::table('question_version_secrets')->where('question_version_id', $latest->id)->update($secret);

            return;
        }

        $id = (string) Str::uuid7();
        $tenant = $this->context->tenantId();
        DB::table('question_versions')->insert([...$visible, 'id' => $id, 'tenant_id' => $tenant, 'question_id' => $questionId,
            'version_number' => ($latest->version_number ?? 0) + 1, 'kind' => $version['kind']]);
        DB::table('question_version_secrets')->insert([...$secret, 'tenant_id' => $tenant, 'question_version_id' => $id]);
    }

    /**
     * Para mirarla sin abrir el formulario. Solo para quien puede entrar a su banco: trae la respuesta.
     *
     * @param  bool  $published  la que reciben hoy los alumnos, aunque ya se esté escribiendo otra
     * @return array{place: stdClass, version: Version}
     */
    public function look(string $questionId, bool $published): array
    {
        $place = $this->place($questionId);

        return ['place' => $place, 'version' => self::decode($this->latest($questionId, $published ? $place->current_version_id : null))];
    }

    private function latest(string $questionId, ?string $versionId = null): stdClass
    {
        return DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
            ->where('v.question_id', $questionId)->when($versionId, fn ($q) => $q->where('v.id', $versionId))->orderByDesc('v.version_number')
            ->firstOrFail(['v.id', 'v.version_number', 'v.kind', 'v.prompt_json', 'v.is_frozen', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']);
    }

    private function place(string $questionId): stdClass
    {
        $place = DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->where('q.id', $questionId)->first(['q.skill_id', 'q.complexity_level', 'q.exam_only', 'q.status', 'q.created_by', 'q.current_version_id', 't.bank_id', 't.title as topic', 'b.course_id']);
        abort_if($place === null, 404);
        $this->banks->authorize($place->bank_id);
        abort_unless($this->banks->withoutTheirExams(DB::table('questions as q')->where('q.id', $questionId))->exists(), 403, 'Esta pregunta puede salir en un examen de un curso que estudias.');

        return $place;
    }

    /** @param array<string, mixed> $changes */
    private function audit(string $action, string $questionId, array $changes): void
    {
        DB::table('audit_events')->insert([
            'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => $action,
            'ip_address' => request()->ip(), 'subject_type' => 'question', 'subject_id' => $questionId, 'changes_json' => json_encode($changes, JSON_THROW_ON_ERROR | JSON_FORCE_OBJECT),
        ]);
    }
}
