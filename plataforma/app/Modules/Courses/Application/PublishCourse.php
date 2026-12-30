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
 * Saca una foto del borrador. Desde ese momento los alumnos ven la foto; el docente puede
 * seguir cambiando el borrador sin que nadie lo note hasta la siguiente publicación.
 */
final readonly class PublishCourse
{
    public function __construct(private CourseDraft $draft, private TenantContext $context, private GradedItems $graded, private SharedItems $shared, private Levels $levels, private PaidModules $modules, private ScormItems $scorm, private ExternalItems $external) {}

    /** Con lo que empieza el aviso de un archivo que todavía se revisa. */
    public const string SCANNING = 'El antivirus todavía revisa';

    /**
     * @param  bool  $quiet  se publica solo, por un cambio: en el historial queda una vez por hora y persona, no una por cada toque
     * @return int el número de la versión
     */
    public function __invoke(string $courseId, bool $quiet = false): int
    {
        return DB::transaction(function () use ($courseId, $quiet): int {
            // Dos publicaciones a la vez darían el mismo número: la segunda espera a la primera
            $course = DB::table('courses')->where('id', $courseId)->lockForUpdate()->sole(['tenant_id', 'title', 'summary', 'sequential', 'level', 'drawing', 'world', 'category', 'difficulty', 'goals', 'mode', 'hours', 'status', 'published_version_id']);
            if ($course->status === 'ARCHIVED') {
                throw ValidationException::withMessages(['publish' => 'Este curso está archivado. Sácalo del archivo para publicarlo.']);
            }
            $since = $this->since($course->published_version_id);
            $draft = $this->draft->read($courseId);
            $shared = $this->shared->publish($courseId, self::shared($draft['sections']));
            $files = [];
            $problems = [];
            $kinder = $this->levels->isKinder($course->level);

            $sections = array_map(function (array $section) use (&$files, &$problems, $shared, $kinder, $since, $courseId): array {
                $items = [];
                foreach ($section['items'] as $item) {
                    $item['rule']['visible'] = $item['rule']['visible'] && ! $section['hidden'];
                    $item['rule']['opens_at'] = self::later($item['rule']['opens_at'], $section['opens_at']);
                    // Entre niños pequeños no se conversa por escrito
                    $item['rule']['comments'] = $item['rule']['comments'] && ! $kinder;
                    if ($kinder && $item['rule']['visible'] && ! ItemType::from($item['type'])->isForChildren()) {
                        $problems[] = "«{$item['title']}» no va en un curso de kinder: ocúltalo o quítalo.";
                    }
                    // Los que se crearon desde el calendario y nadie completó
                    if ($item['rule']['visible'] && $item['type'] === ItemType::Quiz->value && ($item['graded']['questions'] ?? []) === [] && ($item['graded']['picks'] ?? []) === []) {
                        $problems[] = "«{$item['title']}» todavía no tiene preguntas: agrégalas u ocúltalo.";
                    }
                    $exam = $item['rule']['visible'] && $item['type'] === ItemType::Quiz->value ? $this->graded->problem($courseId, $item['graded'] ?? [], $item['rule']['opens_at'], $item['rule']['closes_at']) : null;
                    $exam === null || $problems[] = "«{$item['title']}»: $exam";
                    if ($item['rule']['visible'] && $item['type'] === ItemType::Task->value && trim((string) ($item['graded']['text'] ?? '')) === '') {
                        $problems[] = "«{$item['title']}» todavía no dice qué hay que hacer: escríbelo u ocúltala.";
                    }
                    if ($item['type'] === ItemType::Scorm->value) {
                        $problem = $item['rule']['visible'] ? $this->scorm->problem($item['scorm'] ?? []) : null;
                        $problem === null || $problems[] = "«{$item['title']}»: $problem";
                        $shared[$item['id']] = $this->scorm->snapshot($item['scorm'] ?? []);
                    }
                    if ($item['type'] === ItemType::External->value) {
                        $problem = $item['rule']['visible'] ? $this->external->problem($item['external'] ?? []) : null;
                        $problem === null || $problems[] = "«{$item['title']}»: $problem";
                        $shared[$item['id']] = $this->external->snapshot($item['external'] ?? []);
                    }
                    foreach (array_filter([$item['file'], ...$item['files'], ...($item['graded']['files'] ?? []), $item['shared']['file'] ?? null]) as $file) {
                        if ($file['status'] !== 'CLEAN') {
                            $problems[] = $file['status'] === 'INFECTED'
                                ? "«{$item['title']}» tiene un archivo con virus: cámbialo."
                                : self::SCANNING." los archivos de «{$item['title']}». Prueba en un minuto.";
                        }
                        $files[] = ['item_id' => $item['id'], 'file_id' => $file['id']];
                    }
                    $items[] = [...self::itemForStudents($item, $shared[$item['id']] ?? []), 'since' => $since === null ? null : ($since[$item['id']] ?? now()->toIso8601String())];
                }

                return ['id' => $section['id'], 'title' => $section['title'], 'opens_with' => $kinder ? null : $section['opens_with'], 'pass_percent' => $section['pass_percent'], 'conditions' => $section['conditions'], 'items' => $items];
            }, $draft['sections']);

            // Quien paga todo tiene que poder entrar a todo
            $seen = LearnerCourse::modules(['sections' => $sections]);
            $titles = array_column($seen, 'title', 'id');
            foreach ($this->modules->unopened($courseId, $seen) as $closed) {
                $problems[] = "«{$titles[$closed]}» no se abre con ningún pago: elige cuál lo abre en «Venta y pagos».";
            }
            if ($problems !== []) {
                throw ValidationException::withMessages(['publish' => array_values(array_unique($problems))]);
            }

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

            foreach (array_chunk(array_unique($files, SORT_REGULAR), 500) as $chunk) {
                DB::table('course_version_files')->insert(array_map(fn (array $f): array => [
                    ...$f, 'tenant_id' => $course->tenant_id, 'version_id' => $versionId, 'course_id' => $courseId,
                ], $chunk));
            }

            // draft_changed_at queda justo antes de la publicación: «sin cambios»
            DB::table('courses')->where('id', $courseId)->update(['published_version_id' => $versionId, 'status' => 'PUBLISHED', 'publish_at' => null, 'publish_by' => null, 'publish_problem' => null, 'draft_changed_at' => DB::raw("now() - interval '1 microsecond'")]);
            $noted = $quiet && $this->context->elevate(fn (): bool => DB::table('audit_events')->where('action', 'course.published')->where('subject_id', $courseId)->where('actor_user_id', $this->context->userId())->where('created_at', '>', now()->subHour())->exists());
            $noted || DB::table('audit_events')->insert([
                'tenant_id' => $course->tenant_id, 'actor_user_id' => $this->context->userId(), 'action' => 'course.published',
                'ip_address' => request()->ip(), 'subject_type' => 'course', 'subject_id' => $courseId, 'changes_json' => json_encode(['version' => $number], JSON_THROW_ON_ERROR),
            ]);
            event(new CoursePublished($courseId));

            return $number;
        });
    }

    /** Un elemento no se abre antes que su módulo. */
    private static function later(?string $item, ?string $section): ?string
    {
        return $item === null || $section === null ? $item ?? $section : (Carbon::parse($item)->gt(Carbon::parse($section)) ? $item : $section);
    }

    /**
     * Desde cuándo está a la vista cada elemento, para marcar lo nuevo. En la primera publicación nada lo es.
     *
     * @return array<string, string|false>|null false: ya estaba y nunca fue nuevo
     */
    private function since(?string $versionId): ?array
    {
        if ($versionId === null) {
            return null;
        }
        $snapshot = LearnerCourse::decode((string) DB::table('course_versions')->where('id', $versionId)->value('snapshot'));
        $shown = [];
        foreach (array_merge([], ...array_column($snapshot['sections'], 'items')) as $item) {
            // Lo que estaba oculto y ahora se muestra es nuevo para el alumno
            if (! $item['hidden']) {
                $shown[$item['id']] = $item['since'] ?? false;
            }
        }

        return $shown;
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
                ItemType::Forum, ItemType::Wall, ItemType::Choice, ItemType::Survey, ItemType::Glossary, ItemType::Video, ItemType::Live, ItemType::Scorm, ItemType::External => $shared,
                ItemType::Practice => ['practice' => $item['practice'], 'text' => $item['text']],
                ItemType::Certificate => ['certificate_id' => $item['certificate_id']],
                ItemType::Activity => ['question_ids' => array_column($item['questions'], 'id')],
            },
        ];
    }
}
