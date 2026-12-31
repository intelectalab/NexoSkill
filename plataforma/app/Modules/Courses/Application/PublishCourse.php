<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Modules\Courses\Domain\Events\CoursePublished;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Lti\Application\Contracts\ExternalItems;
use App\Modules\Participation\Application\Contracts\SharedItems;
use App\Modules\Scorm\Application\Contracts\ScormItems;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Saca una foto de lo armado: es lo que ven los alumnos. Nada la detiene. Lo que está a medio escribir —un cuestionario
 * sin preguntas— sigue como lo veían, o no aparece si nunca lo vieron, y el curso dice qué le falta.
 */
final readonly class PublishCourse
{
    public function __construct(private CourseDraft $draft, private TenantContext $context, private GradedItems $graded, private SharedItems $shared, private Levels $levels, private PaidModules $modules, private ScormItems $scorm, private ExternalItems $external) {}

    /** Con lo que empieza el aviso de un archivo que todavía se revisa. */
    public const string SCANNING = 'El antivirus todavía revisa';

    /** El paquete SCORM también tarda en revisarse. */
    public const string CHECKING = 'todavía se está revisando';

    /**
     * @param  bool  $quiet  se publica solo, por un cambio: en el historial queda una vez por hora y persona, no una por cada toque
     * @param  int  $attempt  cuántas veces se volvió a intentar por un archivo que se revisaba
     * @return array{version: int|null, problem: string|null} «problem»: lo que los alumnos todavía no ven, y por qué
     */
    public function __invoke(string $courseId, bool $quiet = false, int $attempt = 0): array
    {
        return DB::transaction(function () use ($courseId, $quiet, $attempt): array {
            // Dos publicaciones a la vez darían el mismo número: la segunda espera a la primera
            $course = DB::table('courses')->where('id', $courseId)->lockForUpdate()->sole(['tenant_id', 'title', 'summary', 'sequential', 'level', 'drawing', 'world', 'category', 'difficulty', 'goals', 'mode', 'hours', 'status']);
            if ($quiet && $course->status !== 'PUBLISHED') {
                // Lo ocultaron mientras tanto
                return ['version' => null, 'problem' => null];
            }
            if ($course->status === 'ARCHIVED') {
                throw ValidationException::withMessages(['publish' => 'Este curso está archivado. Sácalo del archivo para mostrarlo.']);
            }
            $last = LastVersion::get($courseId);
            $before = self::seen($last['snapshot'] ?? null);
            $draft = $this->draft->read($courseId);
            ['content' => $shared, 'problems' => $sharedProblems] = $this->shared->publish($courseId, self::shared($draft['sections']));
            $files = $keep = [];
            $problems = [];
            $kinder = $this->levels->isKinder($course->level);

            $sections = array_map(function (array $section) use (&$files, &$keep, &$problems, $shared, $sharedProblems, $kinder, $before, $courseId): array {
                $items = [];
                foreach ($section['items'] as $item) {
                    $why = isset($sharedProblems[$item['id']]) ? ["«{$item['title']}»: {$sharedProblems[$item['id']]}"] : [];
                    $item['rule']['visible'] = $item['rule']['visible'] && ! $section['hidden'];
                    $item['rule']['opens_at'] = self::later($item['rule']['opens_at'], $section['opens_at']);
                    // Entre niños pequeños no se conversa por escrito
                    $item['rule']['comments'] = $item['rule']['comments'] && ! $kinder;
                    $notForChildren = $kinder && ! ItemType::from($item['type'])->isForChildren();
                    if ($notForChildren) {
                        $why[] = "«{$item['title']}» no va en un curso de kinder: ocúltalo o quítalo.";
                    }
                    // Los que se crearon desde el calendario y nadie completó
                    if ($item['rule']['visible'] && $item['type'] === ItemType::Quiz->value && ($item['graded']['questions'] ?? []) === [] && ($item['graded']['picks'] ?? []) === []) {
                        $why[] = "«{$item['title']}» todavía no tiene preguntas: agrégalas u ocúltalo.";
                    }
                    $exam = $item['rule']['visible'] && $item['type'] === ItemType::Quiz->value ? $this->graded->problem($courseId, $item['graded'] ?? [], $item['rule']['opens_at'], $item['rule']['closes_at']) : null;
                    $exam === null || $why[] = "«{$item['title']}»: $exam";
                    if ($item['rule']['visible'] && $item['type'] === ItemType::Task->value && trim((string) ($item['graded']['text'] ?? '')) === '') {
                        $why[] = "«{$item['title']}» todavía no dice qué hay que hacer: escríbelo u ocúltala.";
                    }
                    if ($item['type'] === ItemType::Scorm->value) {
                        $problem = $item['rule']['visible'] ? $this->scorm->problem($item['scorm'] ?? []) : null;
                        $problem === null || $why[] = "«{$item['title']}»: $problem";
                        $shared[$item['id']] = $this->scorm->snapshot($item['scorm'] ?? []);
                    }
                    if ($item['type'] === ItemType::External->value) {
                        $problem = $item['rule']['visible'] ? $this->external->problem($item['external'] ?? []) : null;
                        $problem === null || $why[] = "«{$item['title']}»: $problem";
                        $shared[$item['id']] = $this->external->snapshot($item['external'] ?? []);
                    }
                    $clean = [];
                    foreach (array_filter([$item['file'], ...$item['files'], ...($item['graded']['files'] ?? []), $item['shared']['file'] ?? null]) as $file) {
                        if ($file['status'] !== 'CLEAN') {
                            $why[] = $file['status'] === 'INFECTED'
                                ? "«{$item['title']}» tiene un archivo con virus: cámbialo."
                                : self::SCANNING." los archivos de «{$item['title']}».";
                        } else {
                            $clean[] = ['item_id' => $item['id'], 'file_id' => $file['id']];
                        }
                    }
                    if ($item['rule']['visible'] && $why !== []) {
                        array_push($problems, ...$why);
                        $known = $notForChildren ? null : $before[$item['id']] ?? null;
                        if ($known !== null && $known['type'] === $item['type']) {
                            // Los alumnos siguen con lo que ya veían
                            $items[] = $known;
                            $keep[] = $item['id'];

                            continue;
                        }
                        $item['rule']['visible'] = false;
                    }
                    array_push($files, ...$clean);
                    // Lo que estaba oculto y ahora se muestra es nuevo para el alumno. La primera vez nada lo es
                    $items[] = [...self::itemForStudents($item, $shared[$item['id']] ?? []), 'since' => $before === null ? null : (isset($before[$item['id']]) ? $before[$item['id']]['since'] ?? false : now()->toIso8601String())];
                }

                return ['id' => $section['id'], 'title' => $section['title'], 'opens_with' => $kinder ? null : $section['opens_with'], 'pass_percent' => $section['pass_percent'], 'conditions' => $section['conditions'], 'items' => $items];
            }, $draft['sections']);

            // Quien paga todo tiene que poder entrar a todo: un módulo nuevo que ningún pago abre todavía no aparece
            $unopened = array_flip($this->modules->unopened($courseId, LearnerCourse::modules(['sections' => $sections])));
            $known = $last === null ? [] : array_column(LearnerCourse::modules($last['snapshot']), 'id', 'id');
            foreach ($sections as $s => $section) {
                if (isset($unopened[$section['id']])) {
                    $problems[] = "«{$section['title']}» no se abre con ningún pago: elige cuál lo abre en «Venta y pagos».";
                    isset($known[$section['id']]) || $sections[$s]['items'] = array_map(fn (array $i): array => [...$i, 'hidden' => true], $section['items']);
                }
            }
            // Primero lo que se revisa solo: el texto se corta en 500 y de ahí se sabe si hay que volver a intentar
            usort($problems, fn (string $a, string $b): int => self::isChecking($b) <=> self::isChecking($a));
            $problem = $problems === [] ? null : mb_substr(implode(' ', array_unique($problems)), 0, 500);

            $number = (int) DB::table('course_versions')->where('course_id', $courseId)->max('number') + 1;
            $versionId = (string) Str::uuid7();
            DB::table('course_versions')->insert([
                'id' => $versionId, 'tenant_id' => $course->tenant_id, 'course_id' => $courseId, 'number' => $number,
                'published_by' => $this->context->userId(),
                'snapshot' => json_encode([
                    'course' => ['title' => $course->title, 'summary' => $course->summary, 'sequential' => $course->sequential, 'level' => $course->level, 'drawing' => $course->drawing, 'world' => $course->world, 'cover' => $draft['cover'],
                        'category' => $course->category, 'difficulty' => $course->difficulty, 'goals' => $course->goals, 'mode' => $course->mode, 'hours' => $course->hours],
                    'sections' => $sections,
                    'grading' => $this->graded->grading($courseId),
                ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            ]);

            if ($keep !== [] && $last !== null) {
                array_push($files, ...DB::table('course_version_files')->where('version_id', $last['id'])->whereIn('item_id', $keep)->get(['item_id', 'file_id'])->map(fn (object $f): array => ['item_id' => (string) $f->item_id, 'file_id' => (string) $f->file_id])->all());
            }
            foreach (array_chunk(array_unique($files, SORT_REGULAR), 500) as $chunk) {
                DB::table('course_version_files')->insert(array_map(fn (array $f): array => [
                    ...$f, 'tenant_id' => $course->tenant_id, 'version_id' => $versionId, 'course_id' => $courseId,
                ], $chunk));
            }

            // draft_changed_at queda justo antes de la publicación: «sin cambios»
            DB::table('courses')->where('id', $courseId)->update(['published_version_id' => $versionId, 'status' => 'PUBLISHED', 'publish_at' => null, 'publish_by' => null, 'publish_problem' => $problem, 'draft_changed_at' => DB::raw("now() - interval '1 microsecond'")]);
            $noted = $quiet && $this->context->elevate(fn (): bool => DB::table('audit_events')->where('action', 'course.published')->where('subject_id', $courseId)->where('actor_user_id', $this->context->userId())->where('created_at', '>', now()->subHour())->exists());
            $noted || DB::table('audit_events')->insert([
                'tenant_id' => $course->tenant_id, 'actor_user_id' => $this->context->userId(), 'action' => 'course.published',
                'ip_address' => request()->ip(), 'subject_type' => 'course', 'subject_id' => $courseId, 'changes_json' => json_encode(['version' => $number], JSON_THROW_ON_ERROR),
            ]);
            event(new CoursePublished($courseId));
            // La revisión de un archivo termina en segundos: entonces se intenta otra vez, sin que nadie vuelva
            if ($attempt < 6 && $problem !== null && self::isChecking($problem)) {
                RetryPublish::for($courseId, $attempt + 1);
            }

            return ['version' => $number, 'problem' => $problem];
        });
    }

    /** Un elemento no se abre antes que su módulo. */
    private static function later(?string $item, ?string $section): ?string
    {
        return $item === null || $section === null ? $item ?? $section : (Carbon::parse($item)->gt(Carbon::parse($section)) ? $item : $section);
    }

    public static function isChecking(string $problem): bool
    {
        return str_contains($problem, self::SCANNING) || str_contains($problem, self::CHECKING);
    }

    /**
     * Lo que los alumnos tenían a la vista la última vez.
     *
     * @param  array<string, mixed>|null  $snapshot
     * @return array<string, array<string, mixed>>|null por elemento; null: es la primera vez
     */
    private static function seen(?array $snapshot): ?array
    {
        return $snapshot === null ? null : array_column(array_filter(array_merge([], ...array_column($snapshot['sections'], 'items')), fn (array $i): bool => ! $i['hidden']), null, 'id');
    }

    /**
     * @param  array<array-key, array<string, mixed>>  $sections
     * @return array<string, array{type: string, title: string, settings: array<string, mixed>}>
     */
    private static function shared(array $sections): array
    {
        $found = [];
        foreach (array_merge([], ...array_column($sections, 'items')) as $item) {
            if (ItemType::from($item['type'])->isShared()) {
                $found[$item['id']] = ['type' => $item['type'], 'title' => $item['title'], 'settings' => $item['shared'] ?? []];
            }
        }

        return $found;
    }

    /**
     * Lo que el alumno puede llegar a ver. Lo oculto no entra: así no aparece ni en la respuesta.
     *
     * @param  array<string, mixed>  $item
     * @param  array<string, mixed>  $shared  lo que publica el módulo que lo lleva, si no es Courses
     * @return array<string, mixed>
     */
    private static function itemForStudents(array $item, array $shared): array
    {
        /** @var array{visible: bool, required: bool, completion: string, min_percent: float|null, comments: bool, opens_at: string|null, closes_at: string|null, after: string|null, groups: list<string>|null, conditions: array<string, mixed>|null} $rule */
        $rule = $item['rule'];
        $type = ItemType::from($item['type']);
        $file = fn (?array $f): ?array => $f === null ? null : ['id' => $f['id'], 'name' => $f['name'], 'size' => $f['size'], 'mime' => $f['mime']];

        return [
            'id' => $item['id'],
            'type' => $type->value,
            'title' => $item['title'],
            'hidden' => ! $rule['visible'],
            'required' => $rule['required'],
            'completion' => $rule['completion'],
            'min_percent' => $rule['min_percent'],
            'comments' => $rule['comments'],
            'opens_at' => $rule['opens_at'],
            'closes_at' => $rule['closes_at'],
            'after' => $rule['after'],
            'groups' => $rule['groups'],
            'conditions' => $rule['conditions'],
            'content' => match ($type) {
                ItemType::Text => ['text' => $item['text']],
                ItemType::Page => ['text' => $item['text'], 'show' => $item['show']],
                ItemType::Link => ['url' => $item['url'], 'text' => $item['text'], 'show' => $item['show'], 'preview' => $item['preview']],
                ItemType::File => ['file' => $file($item['file']), 'text' => $item['text'], 'download' => $item['download'], 'show' => $item['show']],
                ItemType::Audio => ['file' => $file($item['file']), 'text' => $item['text']],
                ItemType::Folder => ['files' => array_map($file, $item['files']), 'text' => $item['text'], 'download' => $item['download']],
                ItemType::Book => ['pages' => $item['pages']],
                ItemType::Slides => ['slides' => $item['slides']],
                // Solo cuáles: su contenido lo entrega el motor, sin la respuesta
                ItemType::Quiz, ItemType::Task => GradedItemSnapshot::of($item['graded'] ?? []),
                ItemType::Forum, ItemType::Wall, ItemType::Choice, ItemType::Survey, ItemType::Glossary, ItemType::Video, ItemType::Live, ItemType::Game, ItemType::Scorm, ItemType::External => $shared,
                ItemType::Practice => ['practice' => $item['practice'], 'text' => $item['text']],
                ItemType::Certificate => ['certificate_id' => $item['certificate_id']],
                ItemType::Activity => ['question_ids' => array_column($item['questions'], 'id'), 'layout' => $item['layout'], 'style' => $item['style']],
            },
        ];
    }
}
