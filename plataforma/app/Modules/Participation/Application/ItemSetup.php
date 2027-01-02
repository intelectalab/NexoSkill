<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\LiveGames\Application\Contracts\GameSetup;
use App\Modules\LiveGames\Application\Contracts\PlayedGames;
use App\Modules\Participation\Application\Contracts\SharedItems;
use App\Modules\Participation\Domain\Events\ClassChanged;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El borrador se guarda en course_activities.settings_json. Al publicar pasa a la foto, y las reglas que
 * cumple la base (quién agrega, qué espera revisión, qué opciones hay) quedan iguales a ella.
 */
final readonly class ItemSetup implements SharedItems
{
    private const float DEFAULT_WEIGHT = 10;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private QuestionCatalog $questions, private SettingsForm $form, private ChildClassrooms $classrooms, private FileCatalog $files, private PlayedGames $games, private GameSetup $game) {}

    public function load(string $courseId, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $rows = DB::table('course_activities')->whereIn('id', $ids)->get(['id', 'type', 'weight', 'settings_json']);
        $classes = DB::table('class_sessions')->whereIn('activity_id', $ids)->get()->keyBy('activity_id');
        $waiting = DB::table('wall_posts')->whereIn('activity_id', $ids)->where('status', 'PENDING')->select('activity_id')
            ->unionAll(DB::table('glossary_entries')->whereIn('activity_id', $ids)->where('status', 'PENDING')->select('activity_id'))
            ->pluck('activity_id')->countBy();
        $settings = $rows->mapWithKeys(fn (stdClass $r): array => [$r->id => (array) json_decode($r->settings_json, true, flags: JSON_THROW_ON_ERROR)]);
        $usable = $this->questions->usable($courseId, array_values($settings->flatMap(fn (array $s): array => self::questionIds($s))->unique()->all()));

        $videos = $this->files->describe(array_values($settings->pluck('file_id')->filter()->all()));

        return $rows->mapWithKeys(fn (stdClass $r): array => [$r->id => [
            ...$settings[$r->id] ?? [],
            ...($r->type === 'VIDEO' ? ['pauses' => array_map(fn (array $p): array => [...$p, 'question' => $usable[$p['question_id'] ?? ''] ?? null], $settings[$r->id]['pauses'] ?? [])] : []),
            ...(isset($settings[$r->id]['file_id']) ? ['file' => $videos[$settings[$r->id]['file_id']] ?? null] : []),
            ...($classes->has($r->id) ? self::classSettings($classes[$r->id]) : []),
            ...($r->type === 'FORUM' ? ['policy' => $settings[$r->id]['policy'] ?? 'NONE', 'weight' => (float) $r->weight] : []),
            ...($r->type === 'GAME' ? $this->game->shown($courseId, $settings[$r->id] ?? []) : []),
            'waiting' => $waiting[$r->id] ?? 0,
        ]])->all();
    }

    public function save(string $courseId, string $itemId, string $type, array $data): void
    {
        $row = DB::table('course_activities')->where('id', $itemId)->sole(['tenant_id', 'settings_json']);
        /** @var array<string, mixed> $before */
        $before = json_decode($row->settings_json, true, flags: JSON_THROW_ON_ERROR);
        $settings = $type === 'GAME' ? $this->game->read($courseId, $data, $before)
            : $this->form->read($type, $data, array_values(array_filter([$before, Rooms::contents($this->courses->lastPublished($courseId))[$itemId] ?? null])));

        if ($type === 'LIVE') {
            $class = $settings['class'];
            unset($settings['class']);
            DB::table('class_sessions')->upsert([...$class, 'tenant_id' => $row->tenant_id, 'course_id' => $courseId, 'activity_id' => $itemId],
                ['tenant_id', 'activity_id'], ['starts_at', 'duration_minutes', 'provider', 'join_url', 'recording_url', 'status']);
            event(new ClassChanged($courseId, $itemId));
        }
        if ($type === 'VIDEO') {
            $file = $settings['file_id'] === null ? null : $this->files->describe([$settings['file_id']], 'course_resource')[$settings['file_id']] ?? null;
            if ($settings['file_id'] !== null && ($file === null || $file['status'] === 'INFECTED' || ! str_starts_with($file['mime'], 'video/'))) {
                throw ValidationException::withMessages(['shared.file_id' => 'Ese archivo ya no sirve. Súbelo de nuevo.']);
            }
            $ids = self::questionIds($settings);
            $usable = $this->questions->usable($courseId, $ids);
            foreach ($settings['pauses'] as $n => $pause) {
                if ($pause['kind'] === 'QUESTION' && ! isset($usable[$pause['question_id']])) {
                    throw ValidationException::withMessages(["shared.pauses.$n.question_id" => 'Esta pregunta ya no está disponible. Elige otra.']);
                }
                if ($pause['kind'] === 'QUESTION' && ! $this->questions->fitsInVideo($usable[$pause['question_id']]['kind'])) {
                    throw ValidationException::withMessages(["shared.pauses.$n.question_id" => 'Los juegos y los casos por pasos no caben en un video. Elige otra pregunta.']);
                }
            }
            $this->questions->bring($courseId, $ids);
        }

        $weight = [];
        if ($type === 'FORUM') {
            $asked = $settings['weight'];
            unset($settings['weight']);
            // Sin nota no pesa; al volver a contarla recupera el peso de siempre
            $weight = ['weight' => $settings['policy'] === 'NONE' ? 0 : ($asked === null || $asked === 0.0 && ($before['policy'] ?? 'NONE') === 'NONE' ? self::DEFAULT_WEIGHT : $asked)];
        }

        DB::table('course_activities')->where('id', $itemId)->update([...$weight, 'settings_json' => json_encode((object) $settings, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
    }

    public function moveClass(string $itemId, CarbonImmutable $to): string
    {
        $class = DB::table('class_sessions')->where('activity_id', $itemId)->lockForUpdate()->sole(['id', 'course_id', 'starts_at']);
        DB::table('class_sessions')->where('id', $class->id)->update(['starts_at' => $to]);
        event(new ClassChanged($class->course_id, $itemId));

        return $class->starts_at;
    }

    public function hasWork(array $ids): bool
    {
        if ($ids === []) {
            return false;
        }
        foreach (['forum_topics', 'wall_posts', 'glossary_entries', 'choice_votes', 'survey_participants'] as $table) {
            if (DB::table($table)->whereIn('activity_id', $ids)->exists()) {
                return true;
            }
        }

        return DB::table('submissions as s')->join('submission_items as i', 'i.submission_id', '=', 's.id')->whereIn('s.course_item_id', $ids)->whereNotNull('i.answered_at')->exists()
            || DB::table('class_session_joins as j')->join('class_sessions as c', 'c.id', '=', 'j.class_session_id')->whereIn('c.activity_id', $ids)->exists()
            || $this->games->played($ids);
    }

    public function publish(string $courseId, array $items): array
    {
        $problems = $content = [];
        $published = Rooms::contents($this->courses->lastPublished($courseId));

        foreach ($items as $id => ['type' => $type, 'settings' => $settings]) {
            unset($settings['waiting'], $settings['weight'], $settings['file']);
            if ($type === 'WALL' && $this->classrooms->isKinderCourse($courseId)) {
                // Entre niños pequeños nada se muestra sin que su docente lo haya visto
                $settings['review'] = true;
                $settings['comments'] = false;
            } elseif ($type === 'WALL') {
                $settings['comments'] = $settings['social'] ?? false;
            }
            if ($type === 'GLOSSARY') {
                $this->firstWords($courseId, $id, $settings['words'] ?? []);
                unset($settings['words']);
            }
            if ($type === 'GAME') {
                ['settings' => $settings, 'problem' => $changed] = $this->game->publish($courseId, $id, $settings);
            }
            $problem = match ($type) {
                'GAME' => $changed ?? null,
                'CHOICE' => $this->syncOptions($courseId, $id, $settings['options']),
                'SURVEY' => $this->changedSurvey($id, $published[$id] ?? null, $settings),
                'VIDEO' => array_filter($settings['pauses'], fn (array $p): bool => $p['kind'] === 'QUESTION' && $p['question'] === null) === [] ? null
                    : 'una de sus preguntas ya no está disponible. Quítala y elige otra.',
                default => null,
            };
            if ($problem !== null) {
                $problems[$id] = $problem;

                continue;
            }
            if (in_array($type, ['FORUM', 'WALL', 'GLOSSARY', 'CHOICE'], true)) {
                DB::table('activity_sharing')->upsert([
                    'tenant_id' => $this->context->tenantId(), 'activity_id' => $id, 'course_id' => $courseId,
                    'learners_can_add' => $settings['learners_add'] ?? true, 'learners_can_attach' => $settings['attach'] ?? true,
                    'needs_review' => $settings['review'] ?? false, 'results' => $settings['results'] ?? 'AFTER',
                    'can_change' => $settings['change'] ?? true, 'can_comment' => $settings['comments'] ?? true,
                ], ['tenant_id', 'activity_id'], ['learners_can_add', 'learners_can_attach', 'needs_review', 'results', 'can_change', 'can_comment']);
            }
            $content[$id] = match ($type) {
                // Ni la hora ni el enlace: se leen de la clase, y solo quien está en el curso
                'LIVE' => ['text' => $settings['text']],
                'VIDEO' => [...array_diff_key($settings, ['url' => true]), 'pauses' => array_map(fn (array $p): array => array_diff_key($p, ['question' => true]), $settings['pauses'])],
                default => $settings,
            };
        }

        return ['content' => $content, 'problems' => $problems];
    }

    /**
     * Las palabras que puso el docente en el formulario entran al publicar, una sola vez: después se cambian en el glosario.
     *
     * @param  list<array{term: string, meaning: string, category?: string|null}>  $words
     */
    private function firstWords(string $courseId, string $itemId, array $words): void
    {
        if ($words === []) {
            return;
        }
        DB::table('glossary_entries')->insertOrIgnore(array_map(fn (array $w): array => ['category' => null, ...$w, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'activity_id' => $itemId, 'author_id' => $this->context->userId()], $words));
        DB::table('course_activities')->where('id', $itemId)->update(['settings_json' => DB::raw("jsonb_set(settings_json, '{words}', '[]')")]);
    }

    /** @param list<array{id: string, label: string, capacity: int|null}> $options */
    private function syncOptions(string $courseId, string $itemId, array $options): ?string
    {
        $gone = DB::table('choice_options')->where('activity_id', $itemId)->whereNotIn('id', array_column($options, 'id'));
        // Con la fila bloqueada nadie vota por ella mientras se decide
        $voted = (clone $gone)->lockForUpdate()->get(['id', 'label'])->first(fn (stdClass $o): bool => DB::table('choice_votes')->where('option_id', $o->id)->exists());
        if ($voted !== null) {
            return "la opción «{$voted->label}» ya tiene votos, así que no se puede quitar. Vuelve a agregarla o crea otra elección.";
        }
        $gone->delete();
        foreach ($options as $i => $o) {
            DB::table('choice_options')->upsert(['id' => $o['id'], 'tenant_id' => $this->context->tenantId(), 'activity_id' => $itemId, 'course_id' => $courseId,
                'position' => $i + 1, 'label' => $o['label'], 'capacity' => $o['capacity']], ['id'], ['position', 'label', 'capacity']);
        }

        return null;
    }

    /**
     * Cambiar una pregunta que ya respondieron cambiaría lo que quisieron decir. Sí se puede ocultar, mover o agregar otras.
     *
     * @param  array<string, mixed>|null  $before
     * @param  array<string, mixed>  $settings
     */
    private function changedSurvey(string $itemId, ?array $before, array $settings): ?string
    {
        if ($before === null || ! DB::table('survey_participants')->where('activity_id', $itemId)->exists()) {
            return null;
        }
        if ($before['anonymous'] !== $settings['anonymous']) {
            return 'ya tiene respuestas, así que no se puede cambiar si es anónima.';
        }
        $now = array_column($settings['questions'], null, 'id');
        foreach ($before['questions'] as $q) {
            $same = isset($now[$q['id']]) && $now[$q['id']]['kind'] === $q['kind'] && $now[$q['id']]['text'] === $q['text']
                // Los dos vienen de jsonb: se compara el contenido, sin mirar el orden de las claves
                && $now[$q['id']]['options'] == $q['options'] && ($now[$q['id']]['rows'] ?? []) == ($q['rows'] ?? []);
            if (! $same) {
                return 'ya tiene respuestas, así que sus preguntas no se quitan ni se cambian. Déjalas como estaban: puedes ocultarlas y agregar otras.';
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $settings
     * @return list<string>
     */
    private static function questionIds(array $settings): array
    {
        /** @var list<string> */
        return array_values(array_unique(array_filter(array_column($settings['pauses'] ?? [], 'question_id'))));
    }

    /** @return array<string, mixed> */
    private static function classSettings(stdClass $class): array
    {
        return ['url' => $class->join_url, 'starts_at' => Carbon::parse($class->starts_at)->toIso8601String(), 'minutes' => $class->duration_minutes,
            'recording_url' => $class->recording_url, 'cancelled' => $class->status === 'CANCELLED'];
    }
}
