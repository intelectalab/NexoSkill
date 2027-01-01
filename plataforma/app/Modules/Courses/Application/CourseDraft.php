<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Courses\Domain\Completion;
use App\Modules\Courses\Domain\Events\DraftChanged;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Lti\Application\Contracts\ExternalItems;
use App\Modules\Participation\Application\Contracts\SharedItems;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Modules\Scorm\Application\Contracts\ScormItems;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * El borrador de un curso: lo que arma el docente. Los alumnos no lo ven hasta que se publica.
 * Quien llama ya comprobó con CourseAccess que puede editar el curso.
 */
final readonly class CourseDraft
{
    /** Cómo se abre un enlace: dentro del curso, en una ventana sobre él o en otra pestaña. SAME: sale del curso; solo lo conservan los de antes. */
    private const array SHOWN = ['PAGE', 'WINDOW', 'TAB', 'SAME'];

    public function __construct(private FileCatalog $files, private QuestionCatalog $questions, private GradedItems $graded, private SharedItems $shared, private Scenes $scenes, private PracticeBank $practice, private ScormItems $scorm, private ExternalItems $external, private TextFiles $texts, private CourseSales $sales, private QuestionStyles $styles) {}

    /** @return array<string, mixed> el borrador, con enlaces a las fotos para quien lo pide */
    public function show(string $courseId): array
    {
        $draft = $this->read($courseId);
        $slides = [];
        foreach ($draft['sections'] as $section) {
            $slides += array_filter(array_column($section['items'], 'slides', 'id'));
        }
        $linked = $this->scenes->linked(['cover' => $draft['cover'] ?? [], 'slides' => $slides]);
        $draft['cover'] = $linked['cover'] ?: null;
        // Quien arma el contenido no ve la venta: se le dice qué cuotas esperan un módulo
        $draft['empty_parts'] = $this->sales->emptyParts($courseId);
        $draft['keys'] = $this->sales->keys($courseId);
        foreach ($draft['sections'] as $s => $section) {
            foreach ($section['items'] as $i => $item) {
                $draft['sections'][$s]['items'][$i]['slides'] = $linked['slides'][$item['id']] ?? [];
            }
        }

        return $draft;
    }

    /** @return array<string, mixed> tal como está guardado */
    public function read(string $courseId): array
    {
        $course = DB::table('courses')->leftJoin('course_versions as v', 'v.id', '=', 'courses.published_version_id')
            ->where('courses.id', $courseId)
            ->sole(['courses.*', 'v.number', 'v.published_at']);
        $sections = DB::table('course_sections')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->get(['id', 'title', 'is_hidden', 'opens_at', 'opens_with', 'pass_percent', 'conditions_json']);
        $items = $this->items($courseId);

        return [
            'id' => $course->id,
            'title' => $course->title, 'short_name' => $course->short_name,
            'summary' => $course->summary,
            'sequential' => $course->sequential,
            'level' => $course->level,
            'drawing' => $course->drawing,
            'world' => $course->world,
            'category' => $course->category, 'difficulty' => $course->difficulty, 'goals' => $course->goals, 'mode' => $course->mode, 'has_practice' => $course->has_practice, 'has_ranking' => $course->has_ranking, 'has_mocks' => $course->has_mocks, 'is_template' => $course->is_template, 'hours' => $course->hours,
            'starts_on' => $course->starts_on, 'ends_on' => $course->ends_on, 'enroll_from' => $course->enroll_from, 'enroll_until' => $course->enroll_until,
            'access_days' => $course->access_days, 'after_end' => $course->after_end, 'after_days' => $course->after_days, 'seats' => $course->seats, 'enroll_key' => $course->enroll_key, 'ways' => CourseSetup::ways(), 'self_enroll' => $course->self_enroll, 'is_public' => $course->is_public, 'is_featured' => $course->is_featured,
            'publish_at' => $course->publish_at, 'publish_problem' => $course->publish_problem, 'archived' => $course->status === 'ARCHIVED',
            'cover' => $course->cover === null ? null : json_decode($course->cover, true),
            'version' => $course->number,
            'published_at' => $course->published_at,
            'has_changes' => $course->published_at === null || $course->draft_changed_at > $course->published_at,
            // Las secciones que puede tener cada elemento
            'groups' => DB::table('course_groups')->join('groups', 'groups.id', '=', 'course_groups.group_id')->where('course_groups.course_id', $courseId)->orderBy('groups.name')->get(['groups.id', 'groups.name'])->all(),
            'offers_scorm' => $this->scorm->offered(),
            'offers_external' => $this->external->offered(),
            'sections' => $sections->map(fn (object $s): array => [
                'id' => $s->id, 'title' => $s->title, 'hidden' => $s->is_hidden, 'opens_at' => $s->opens_at, 'opens_with' => $s->opens_with, 'pass_percent' => $s->pass_percent, 'conditions' => Conditions::decode($s->conditions_json), 'items' => array_values(array_filter($items, fn (array $i): bool => $i['section_id'] === $s->id)),
            ])->all(),
        ];
    }

    /**
     * Cada elemento con su contenido y su regla, en el orden de la sección.
     *
     * @return array<int, array<string, mixed>>
     */
    public function items(string $courseId): array
    {
        $rows = DB::table('course_items as i')->leftJoin('course_resources as r', 'r.id', '=', 'i.id')
            ->leftJoin('course_item_rules as x', fn (JoinClause $j) => $j->whereRaw('coalesce(x.resource_id, x.activity_id) = i.id'))
            ->where('i.course_id', $courseId)->whereIn('i.type', array_column(ItemType::cases(), 'value'))->orderBy('i.position')->orderBy('i.id')
            ->get(['i.id', 'i.section_id', 'i.type', 'i.title', 'r.content_json', 'r.url', 'r.file_id', 'x.id as rule_id', 'x.is_hidden', 'x.is_required', 'x.allows_comments', 'x.completion_rule', 'x.min_percent', 'x.available_from', 'x.available_until', 'x.conditions_json', DB::raw('array_to_json(x.only_groups) as only_groups')]);
        $ids = $rows->pluck('id')->all();

        $folders = DB::table('resource_files')->whereIn('resource_id', $ids)->orderBy('position')->get(['resource_id', 'file_id'])->groupBy('resource_id');
        $pages = DB::table('book_pages')->whereIn('resource_id', $ids)->orderBy('position')->get(['resource_id', 'title', 'body_text'])->groupBy('resource_id');
        $links = DB::table('resource_questions')->whereIn('resource_id', $ids)->orderBy('position')->get(['resource_id', 'question_id']);
        $questions = $this->questions->usable($courseId, array_values($links->pluck('question_id')->unique()->all()));
        $chosen = $links->groupBy('resource_id');
        $after = DB::table('course_item_prerequisites as p')->join('course_item_rules as req', 'req.id', '=', 'p.required_rule_id')
            ->where('req.course_id', $courseId)->selectRaw('coalesce(req.resource_id, req.activity_id) as item_id, p.rule_id')->pluck('item_id', 'rule_id');
        $graded = $this->graded->load($courseId, array_values($rows->filter(fn (object $r): bool => ItemType::from($r->type)->isGraded())->pluck('id')->all()));
        $shared = $this->shared->load($courseId, array_values($rows->filter(fn (object $r): bool => ItemType::from($r->type)->isShared())->pluck('id')->all()));
        $scorm = $this->scorm->load(array_values($rows->where('type', ItemType::Scorm->value)->pluck('id')->all()));
        $external = $this->external->load(array_values($rows->where('type', ItemType::External->value)->pluck('id')->all()));
        $fileIds = array_values(array_filter([...$rows->map(fn (object $r): ?string => $r->file_id)->all(), ...DB::table('resource_files')->whereIn('resource_id', $ids)->pluck('file_id')->all()]));
        $described = $this->files->describe($fileIds);

        return $rows->map(function (object $r) use ($folders, $pages, $after, $described, $chosen, $questions, $graded, $shared, $scorm, $external): array {
            /** @var array{text?: string, new_tab?: bool, show?: string, certificate_id?: string|null, layout?: string, style?: string, download?: bool, preview?: array{title: string, image: string|null}|null, slides?: list<array<string, mixed>>, practice?: array{topic_id: string, topic: string, level: int}} $content */
            $content = json_decode((string) ($r->content_json ?? '{}'), true) ?: [];

            return [
                'id' => $r->id,
                'section_id' => $r->section_id,
                'type' => $r->type,
                'title' => $r->title,
                'text' => $content['text'] ?? null,
                // Los enlaces de antes conservan cómo se abrían; lo demás siempre estuvo en la página
                'show' => $content['show'] ?? ($r->type !== ItemType::Link->value ? 'PAGE' : (($content['new_tab'] ?? true) ? 'TAB' : 'SAME')),
                'certificate_id' => $content['certificate_id'] ?? null,
                'layout' => $content['layout'] ?? 'AUTO',
                'style' => $content['style'] ?? 'PLAIN',
                'download' => $content['download'] ?? true,
                'preview' => $content['preview'] ?? null,
                'slides' => $content['slides'] ?? [],
                'practice' => $content['practice'] ?? null,
                'url' => $r->url,
                'file' => $r->file_id === null ? null : ($described[$r->file_id] ?? null),
                'files' => $folders->get($r->id)?->map(fn (object $f): ?array => $described[$f->file_id] ?? null)->filter()->values()->all() ?? [],
                'pages' => $pages->get($r->id)?->map(fn (object $p): array => ['title' => $p->title, 'body' => $p->body_text])->values()->all() ?? [],
                'questions' => $chosen->get($r->id)?->map(fn (object $q): ?array => $questions[$q->question_id] ?? null)->filter()->values()->all() ?? [],
                'graded' => $graded[$r->id] ?? null,
                'shared' => $shared[$r->id] ?? null,
                'scorm' => $scorm[$r->id] ?? null,
                'external' => $external[$r->id] ?? null,
                'rule' => [
                    'visible' => ! ($r->is_hidden ?? false),
                    'required' => (bool) ($r->is_required ?? true) && ItemType::from($r->type)->counts(),
                    'completion' => $r->completion_rule ?? Completion::View->value,
                    'min_percent' => ($r->min_percent ?? null) === null ? null : (float) $r->min_percent,
                    'comments' => (bool) ($r->allows_comments ?? false),
                    'opens_at' => $r->available_from,
                    'closes_at' => $r->available_until,
                    'after' => $r->rule_id === null ? null : ($after[$r->rule_id] ?? null),
                    'conditions' => Conditions::decode($r->conditions_json),
                    'groups' => $r->only_groups === null ? null : json_decode((string) $r->only_groups, true),
                ],
            ];
        })->values()->all();
    }

    /**
     * Null: vuelve a la de siempre, un color con su inicial.
     *
     * @param  array<array-key, mixed>|null  $cover
     */
    public function setCover(string $courseId, ?array $cover): void
    {
        DB::transaction(function () use ($courseId, $cover): void {
            $clean = $cover === null ? null : json_encode($this->scenes->clean($cover, 'cover'), JSON_THROW_ON_ERROR);
            DB::table('courses')->where('id', $courseId)->update(['cover' => $clean, 'draft_changed_at' => DB::raw('clock_timestamp()')]);
            event(new DraftChanged($courseId));
        });
    }

    public function addSection(string $courseId, string $title): string
    {
        $id = (string) Str::uuid7();
        DB::table('course_sections')->insert([
            'id' => $id, 'tenant_id' => $this->tenant($courseId), 'course_id' => $courseId, 'title' => $title,
            'position' => (int) DB::table('course_sections')->where('course_id', $courseId)->max('position') + 1,
        ]);
        $this->sales->adopt($courseId, $id);
        $this->touch($courseId);

        return $id;
    }

    public function renameSection(string $sectionId, string $title): void
    {
        DB::table('course_sections')->where('id', $sectionId)->update(['title' => $title]);
        $this->touch($this->courseOfSection($sectionId));
    }

    /** Lo mismo que otra sección en cómo se abre y con cuánto se aprueba. */
    public function openAs(string $sectionId, ?string $with, int $percent): void
    {
        DB::table('course_sections')->where('id', $sectionId)->update(['opens_with' => $with, 'pass_percent' => $percent]);
    }

    /** Lo que tiene que pasar para que se abra el módulo entero. */
    public function setConditions(string $sectionId, mixed $data): void
    {
        $courseId = $this->courseOfSection($sectionId);
        DB::transaction(function () use ($courseId, $sectionId, $data): void {
            DB::table('course_sections')->where('id', $sectionId)->update(['conditions_json' => Conditions::encode(Conditions::clean($courseId, null, $data, 'conditions'))]);
            Conditions::refuseCircles($courseId, 'conditions');
        });
        $this->touch($courseId);
    }

    /** Oculta, no llega a los alumnos nada de lo que lleva. */
    public function hideSection(string $sectionId, bool $hidden): void
    {
        $courseId = $this->courseOfSection($sectionId);
        // Ocultar o mostrar uno no corre los pagos de los demás
        $this->sales->keep($courseId);
        DB::table('course_sections')->where('id', $sectionId)->update(['is_hidden' => $hidden]);
        $hidden || $this->sales->adopt($courseId, $sectionId);
        $this->touch($courseId);
    }

    public function deleteSection(string $sectionId): void
    {
        $courseId = $this->courseOfSection($sectionId);
        $this->takeOut(DB::table('course_activities')->where('section_id', $sectionId)->pluck('id')->all());
        DB::table('course_sections')->where('id', $sectionId)->delete();
        $this->touch($courseId);
    }

    /** Sube o baja un lugar. Las posiciones se rehacen enteras: nunca quedan dos iguales. */
    public function moveSection(string $sectionId, int $direction): void
    {
        $courseId = $this->courseOfSection($sectionId);
        $this->sales->keep($courseId);
        foreach (self::swapped(DB::table('course_sections')->where('course_id', $courseId), $sectionId, $direction) as $position => $id) {
            DB::table('course_sections')->where('id', $id)->update(['position' => $position]);
        }
        $this->touch($courseId);
    }

    /** La suelta en otro lugar del curso. */
    public function placeSection(string $sectionId, int $position): void
    {
        $courseId = $this->courseOfSection($sectionId);
        $this->sales->keep($courseId);
        /** @var list<string> $ids */
        $ids = DB::table('course_sections')->where('course_id', $courseId)->where('id', '<>', $sectionId)->orderBy('position')->orderBy('id')->pluck('id')->all();
        array_splice($ids, $position, 0, [$sectionId]);
        foreach ($ids as $at => $id) {
            DB::table('course_sections')->where('id', $id)->update(['position' => $at]);
        }
        $this->touch($courseId);
    }

    public function moveItem(string $itemId, int $direction): void
    {
        $sectionId = (string) DB::table('course_items')->where('id', $itemId)->value('section_id');
        // Dos movimientos a la vez en la misma sección: uno después del otro
        DB::table('course_sections')->where('id', $sectionId)->lockForUpdate()->value('id');
        foreach (self::swapped(DB::table('course_items')->where('section_id', $sectionId), $itemId, $direction) as $position => $id) {
            foreach (['course_resources', 'course_activities'] as $table) {
                DB::table($table)->where('id', $id)->update(['position' => $position]);
            }
        }
        $this->touch($this->courseOfSection($sectionId));
    }

    /** Lo suelta en otro lugar, también de otra sección del mismo curso. */
    public function placeItem(string $itemId, string $sectionId, int $position): void
    {
        $courseId = $this->courseOfSection($sectionId);
        // Siempre en el mismo orden, para que dos movimientos cruzados no se esperen uno al otro
        DB::table('course_sections')->where('course_id', $courseId)->orderBy('id')->lockForUpdate()->get('id');
        /** @var list<string> $ids */
        $ids = DB::table('course_items')->where('section_id', $sectionId)->where('id', '<>', $itemId)->orderBy('position')->orderBy('id')->pluck('id')->all();
        array_splice($ids, $position, 0, [$itemId]);
        foreach ($ids as $at => $id) {
            foreach (['course_resources', 'course_activities'] as $table) {
                DB::table($table)->where('id', $id)->update(['section_id' => $sectionId, 'position' => $at]);
            }
        }
        $this->touch($courseId);
    }

    /** @return list<string> los ids en su nuevo orden */
    private static function swapped(Builder $rows, string $id, int $direction): array
    {
        /** @var list<string> $ids */
        $ids = $rows->orderBy('position')->orderBy('id')->pluck('id')->all();
        $at = (int) array_search($id, $ids, true);
        $to = max(0, min(count($ids) - 1, $at + $direction));
        [$ids[$at], $ids[$to]] = [$ids[$to], $ids[$at]];

        return array_values($ids);
    }

    /**
     * Crea o reemplaza un elemento con su contenido y su regla.
     *
     * @param  array<string, mixed>  $data
     */
    public function saveItem(string $courseId, ?string $itemId, array $data): string
    {
        $clean = $this->validateItem($courseId, $itemId, $data);
        $type = ItemType::from($clean['type']);
        $tenant = $this->tenant($courseId);
        $isNew = $itemId === null;
        $itemId ??= (string) Str::uuid7();

        $place = ['section_id' => $clean['section_id'], 'title' => $clean['title']];
        $row = [
            ...$place,
            'content_json' => match ($type) {
                ItemType::Text => json_encode(['text' => $clean['text']], JSON_THROW_ON_ERROR),
                ItemType::Page => json_encode(['text' => $clean['text'], 'show' => $clean['show']], JSON_THROW_ON_ERROR),
                ItemType::Slides => json_encode(['slides' => $clean['slides']], JSON_THROW_ON_ERROR),
                ItemType::Practice => json_encode(['practice' => $clean['practice'], 'text' => $clean['text']], JSON_THROW_ON_ERROR),
                ItemType::Link => json_encode(['text' => $clean['text'], 'show' => $clean['show'], 'preview' => $clean['preview']], JSON_THROW_ON_ERROR),
                ItemType::File => json_encode(['text' => $clean['text'], 'download' => $clean['download'], 'show' => $clean['show']], JSON_THROW_ON_ERROR),
                ItemType::Folder => json_encode(['text' => $clean['text'], 'download' => $clean['download']], JSON_THROW_ON_ERROR),
                ItemType::Audio => json_encode(['text' => $clean['text']], JSON_THROW_ON_ERROR),
                ItemType::Certificate => json_encode(['certificate_id' => $clean['certificate_id']], JSON_THROW_ON_ERROR),
                ItemType::Activity => json_encode(['layout' => $clean['layout'], 'style' => $clean['style']], JSON_THROW_ON_ERROR),
                default => null,
            },
            'url' => $type === ItemType::Link ? $clean['url'] : null,
            'file_id' => in_array($type, [ItemType::File, ItemType::Audio], true) ? $clean['file_id'] : null,
        ];

        if ($isNew) {
            $new = ['id' => $itemId, 'tenant_id' => $tenant, 'course_id' => $courseId, 'type' => $type->value,
                'position' => (int) DB::table('course_items')->where('section_id', $clean['section_id'])->max('position') + 1];
            DB::table($type->isActivity() ? 'course_activities' : 'course_resources')->insert([...($type->isActivity() ? $place : $row), ...$new]);
        } else {
            $table = $type->isActivity() ? 'course_activities' : 'course_resources';
            if (DB::table($table)->where('id', $itemId)->value('section_id') !== $clean['section_id']) {
                // Pasó a otro módulo: va al final
                $place['position'] = $row['position'] = (int) DB::table('course_items')->where('section_id', $clean['section_id'])->max('position') + 1;
            }
            DB::table($table)->where('id', $itemId)->update($type->isActivity() ? $place : $row);
        }

        if ($type->isActivity()) {
            $key = match (true) {
                $type === ItemType::Scorm => 'scorm',
                $type === ItemType::External => 'external',
                default => $type->isGraded() ? 'graded' : 'shared',
            };
            /** @var array<string, mixed> $settings */
            $settings = is_array($data[$key] ?? null) ? $data[$key] : [];
            match ($key) {
                'scorm' => $this->scorm->save($courseId, $itemId, $settings),
                'external' => $this->external->save($itemId, $settings),
                'graded' => $this->graded->save($courseId, $itemId, $type->value, $settings),
                'shared' => $this->shared->save($courseId, $itemId, $type->value, $settings),
            };
            $this->saveRule($courseId, $itemId, $type, $clean['rule']);
            $this->touch($courseId);

            return $itemId;
        }

        DB::table('resource_files')->where('resource_id', $itemId)->delete();
        foreach ($type === ItemType::Folder ? $clean['file_ids'] : [] as $position => $fileId) {
            DB::table('resource_files')->insert(['tenant_id' => $tenant, 'resource_id' => $itemId, 'file_id' => $fileId, 'position' => $position]);
        }

        DB::table('book_pages')->where('resource_id', $itemId)->delete();
        foreach ($type === ItemType::Book ? $clean['pages'] : [] as $position => $page) {
            DB::table('book_pages')->insert(['tenant_id' => $tenant, 'resource_id' => $itemId, 'position' => $position + 1, 'title' => $page['title'], 'body_text' => $page['body']]);
        }

        DB::table('resource_questions')->where('resource_id', $itemId)->delete();
        if ($type === ItemType::Activity) {
            DB::table('resource_questions')->insert(array_map(fn (string $id, int $i): array => [
                'tenant_id' => $tenant, 'resource_id' => $itemId, 'question_id' => $id, 'position' => $i + 1,
            ], $clean['question_ids'], array_keys($clean['question_ids'])));
            $this->questions->bring($courseId, $clean['question_ids']);
        }

        $this->saveRule($courseId, $itemId, $type, $clean['rule']);
        $this->touch($courseId);

        return $itemId;
    }

    public function deleteItem(string $itemId): void
    {
        $courseId = (string) DB::table('course_items')->where('id', $itemId)->value('course_id');
        $this->takeOut([$itemId]);
        DB::table('course_resources')->where('id', $itemId)->delete();
        $this->touch($courseId);
    }

    /**
     * Quita del borrador lo que vive en course_activities. La fila queda, porque la versión publicada los sigue usando.
     * Lo que ya hicieron los alumnos no se pierde por quitar un elemento.
     *
     * @param  array<array-key, mixed>  $ids
     */
    private function takeOut(array $ids): void
    {
        $ids = array_values(array_filter($ids, is_string(...)));
        if ($this->shared->hasWork($ids) || $this->scorm->hasWork($ids) || $this->external->hasWork($ids)) {
            throw ValidationException::withMessages(['item' => 'Ya participaron alumnos, así que no se puede quitar. Edítalo y desmarca «Visible para los alumnos».']);
        }
        if ($this->graded->hasWork($ids)) {
            throw ValidationException::withMessages(['item' => 'Ya tiene entregas o notas de alumnos, así que no se puede quitar. Edítalo y desmarca «Visible para los alumnos».']);
        }
        DB::table('course_item_rules')->whereIn('activity_id', $ids)->delete();
        DB::table('course_activities')->whereIn('id', $ids)->update(['section_id' => null, 'grade_group_id' => null]);
    }

    /** @param array{visible: bool, required: bool, completion: string, min_percent: float|null, comments: bool, opens_at: string|null, closes_at: string|null, after: string|null, groups: list<string>|null, conditions: mixed} $rule */
    private function saveRule(string $courseId, string $itemId, ItemType $type, array $rule): void
    {
        $owner = $type->isActivity() ? 'activity_id' : 'resource_id';
        $ruleId = DB::table('course_item_rules')->where($owner, $itemId)->value('id');
        $values = [
            'is_hidden' => ! $rule['visible'],
            // Lo que ven solo algunos no se le puede pedir a todos: queda optativo
            'is_required' => $type->counts() && $rule['required'] && $rule['groups'] === null,
            'only_groups' => $rule['groups'] === null ? null : '{'.implode(',', $rule['groups']).'}',
            'allows_comments' => $type !== ItemType::Text && $rule['comments'],
            'completion_rule' => $rule['completion'],
            'min_percent' => $rule['min_percent'],
            'available_from' => $rule['opens_at'],
            'available_until' => $rule['closes_at'],
            'conditions_json' => Conditions::encode(Conditions::clean($courseId, $itemId, $rule['conditions'], 'rule.conditions')),
        ];

        if ($ruleId === null) {
            $ruleId = (string) Str::uuid7();
            DB::table('course_item_rules')->insert([...$values, 'id' => $ruleId, 'tenant_id' => $this->tenant($courseId), 'course_id' => $courseId, $owner => $itemId]);
        } else {
            DB::table('course_item_rules')->where('id', $ruleId)->update($values);
        }

        DB::table('course_item_prerequisites')->where('rule_id', $ruleId)->delete();

        if ($rule['after'] !== null) {
            $required = DB::table('course_item_rules')->whereRaw('coalesce(resource_id, activity_id) = ?', [$rule['after']])->value('id')
                ?? throw ValidationException::withMessages(['rule.after' => 'Elige un elemento de este curso.']);
            try {
                DB::table('course_item_prerequisites')->insert(['tenant_id' => $this->tenant($courseId), 'rule_id' => $ruleId, 'required_rule_id' => $required]);
            } catch (QueryException $e) {
                // El disparador de la base rechaza los círculos: A después de B, y B después de A
                throw str_contains($e->getMessage(), 'círculo')
                    ? ValidationException::withMessages(['rule.after' => 'Esa condición forma un círculo: ninguno de los dos se abriría nunca.'])
                    : $e;
            }
        }
        $values['conditions_json'] === null || Conditions::refuseCircles($courseId, 'rule.conditions');
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{section_id: string, type: string, title: string, text: string|null, show: string, certificate_id: string|null, layout: string, style: string, download: bool, preview: array{title: string, image: string|null, frames: bool|null}|null, url: string|null, file_id: string|null, file_ids: list<string>, question_ids: list<string>, pages: list<array{title: string, body: string}>, slides: list<array<string, mixed>>, practice: array{topic_id: string, topic: string, level: int}|null, rule: array{visible: bool, required: bool, completion: string, min_percent: float|null, comments: bool, opens_at: string|null, closes_at: string|null, after: string|null, groups: list<string>|null, conditions: mixed}}
     */
    private function validateItem(string $courseId, ?string $itemId, array $data): array
    {
        $current = $itemId === null ? null : DB::table('course_items')->where('id', $itemId)->where('course_id', $courseId)->value('type');
        abort_if($itemId !== null && $current === null, 404);
        // El tipo no cambia: un enlace no se convierte en libro
        $data['type'] = $current ?? $data['type'] ?? null;
        $type = ItemType::tryFrom(is_string($data['type']) ? $data['type'] : '');

        $validator = validator($data, [
            'type' => ['required', Rule::enum(ItemType::class)],
            'section_id' => ['required', 'uuid', Rule::exists('course_sections', 'id')->where('course_id', $courseId)],
            'title' => ['required', 'string', 'max:160'],
            'text' => [in_array($type, [ItemType::Text, ItemType::Page], true) ? 'required' : 'nullable', 'string', 'max:20000'],
            // Salir del curso es solo para un enlace
            'show' => ['nullable', Rule::in($type === ItemType::Link ? self::SHOWN : array_diff(self::SHOWN, ['SAME']))],
            'certificate_id' => ['nullable', 'uuid'],
            'download' => ['boolean'],
            'preview' => ['nullable', 'array:title,image,frames'],
            'preview.title' => ['required_with:preview', 'string', 'max:200'],
            'preview.image' => ['nullable', 'uuid'],
            'preview.frames' => ['nullable', 'boolean'],
            'url' => [$type === ItemType::Link ? 'required' : 'nullable', 'string', 'max:500', 'url:https'],
            'file_id' => [in_array($type, [ItemType::File, ItemType::Audio], true) ? 'required' : 'nullable', 'uuid'],
            'file_ids' => [$type === ItemType::Folder ? 'required' : 'nullable', 'array', 'max:30'],
            'file_ids.*' => ['uuid', 'distinct'],
            'pages' => [$type === ItemType::Book ? 'required' : 'nullable', 'array', 'max:40'],
            'pages.*.title' => ['required', 'string', 'max:160'],
            'pages.*.body' => ['present', 'nullable', 'string', 'max:20000'],
            'slides' => [$type === ItemType::Slides ? 'required' : 'nullable', 'array', 'list', 'max:30'],
            'slides.*' => ['array'],
            'slides.*.text' => ['nullable', 'string', 'max:600'],
            'question_ids' => [$type === ItemType::Activity ? 'required' : 'nullable', 'array', 'max:20'],
            'question_ids.*' => ['uuid', 'distinct'],
            'layout' => ['nullable', 'in:AUTO,TILES,GRID,LIST'],
            'style' => ['nullable', 'string'],
            'topic_id' => [$type === ItemType::Practice ? 'required' : 'nullable', 'uuid'],
            'level' => [$type === ItemType::Practice ? 'required' : 'nullable', 'integer', 'between:1,5'],
            'rule' => ['array'],
            'rule.visible' => ['boolean'],
            'rule.required' => ['boolean'],
            'rule.comments' => ['boolean'],
            'rule.min_percent' => ['nullable', 'numeric', 'between:1,100'],
            'rule.completion' => $type?->canBePassed() === true ? [Rule::enum(Completion::class)] : ($type?->completion() !== null ? [] : [Rule::enum(Completion::class)->only([Completion::View, Completion::Manual, ...($type === ItemType::Book ? [Completion::Read] : [])])]),
            'rule.opens_at' => ['nullable', 'date'],
            'rule.closes_at' => ['nullable', 'date', 'after:rule.opens_at'],
            'rule.groups' => ['nullable', 'array', 'min:1', 'max:50', ...(self::isForEveryone($type, $data) ? ['prohibited'] : [])],
            'rule.groups.*' => ['uuid', 'distinct', Rule::exists('course_groups', 'group_id')->where('course_id', $courseId)],
            'rule.conditions' => ['nullable', 'array'],
            'rule.after' => ['nullable', 'uuid', Rule::exists('course_items', 'id')->where('course_id', $courseId), ...($itemId === null ? [] : [Rule::notIn([$itemId])])],
        ], [
            'title.*' => 'Escribe un título, de hasta 160 letras.',
            'text.max' => 'Es demasiado largo: hasta 20 000 letras.',
            'text.*' => 'Escribe el texto.',
            'url.*' => 'Escribe una dirección completa que empiece con https://',
            'file_id.*' => 'Sube el archivo.',
            'file_ids.required' => 'Sube al menos un archivo.',
            'file_ids.max' => 'Una carpeta lleva hasta 30 archivos.',
            'question_ids.required' => 'Elige al menos una pregunta.',
            'question_ids.max' => 'Una actividad lleva hasta 20 preguntas.',
            'pages.required' => 'Agrega al menos una página.',
            'pages.max' => 'Un libro lleva hasta 40 páginas.',
            'slides.required' => 'Agrega al menos una lámina.',
            'slides.max' => 'Lleva hasta 30 láminas.',
            'slides.*.text.*' => 'El texto que la acompaña admite hasta 600 letras.',
            'pages.*.title.*' => 'Cada página necesita un título.',
            'topic_id.*' => 'Elige una categoría.',
            'level.*' => 'Elige un nivel.',
            'rule.min_percent.*' => 'Un porcentaje, de 1 a 100, o déjalo vacío.',
            'rule.closes_at.after' => 'El cierre tiene que ser después de la apertura.',
            'rule.groups.min' => 'Elige al menos una sección.',
            'rule.groups.prohibited' => 'Lo que lleva nota lo ven todos los del curso.',
            'rule.groups.*' => 'Elige secciones de este curso.',
            'rule.groups.*.*' => 'Elige secciones de este curso.',
            'rule.after.*' => 'Elige otro elemento de este curso.',
            'section_id.*' => 'Elige un módulo de este curso.',
        ]);
        $clean = $validator->validate();

        // Materiales de curso de esta institución, del tipo que corresponde. Nunca la entrega de un alumno
        $fileIds = array_values(array_filter([$clean['file_id'] ?? null, ...($clean['file_ids'] ?? [])]));
        $described = $this->files->describe($fileIds, 'course_resource');
        $kind = ItemType::from($clean['type'])->fileKind();
        foreach ($fileIds as $fileId) {
            $file = $described[$fileId] ?? null;
            $ok = $file !== null && $file['status'] !== 'INFECTED' && ($kind !== 'audio' || str_starts_with($file['mime'], 'audio/'));
            if (! $ok) {
                throw ValidationException::withMessages([isset($clean['file_ids']) ? 'file_ids' : 'file_id' => 'Uno de los archivos no sirve aquí. Súbelo de nuevo.']);
            }
        }

        $questionIds = array_values($clean['question_ids'] ?? []);
        if (count($this->questions->usable($courseId, $questionIds)) !== count($questionIds)) {
            throw ValidationException::withMessages(['question_ids' => 'Una de las preguntas ya no está disponible. Quítala y elige otra.']);
        }

        $slides = [];
        // Lo que valida cada lámina son sus propias reglas, así que se lee de lo enviado
        foreach ($type === ItemType::Slides ? $data['slides'] : [] as $i => $slide) {
            $slides[] = [...$this->scenes->clean($slide, "slides.$i"), 'text' => trim((string) ($slide['text'] ?? '')) ?: null];
        }

        $practice = null;
        if ($type === ItemType::Practice) {
            $topic = $this->practice->topics([$courseId], all: true)[$clean['topic_id']] ?? null;
            if ($topic === null || ! in_array((int) $clean['level'], $topic['levels'], true)) {
                throw ValidationException::withMessages([$topic === null ? 'topic_id' : 'level' => 'Ahí no hay preguntas publicadas para practicar.']);
            }
            $practice = ['topic_id' => $topic['id'], 'topic' => $topic['title'], 'level' => (int) $clean['level']];
        }
        if (isset($clean['certificate_id']) && ! DB::table('certificate_settings')->where('id', $clean['certificate_id'])->where('course_id', $courseId)->exists()) {
            // Al copiarlo de otro curso todavía es el de allá: se enlaza al terminar la copia
            $clean['certificate_id'] = DB::table('certificate_settings')->where('id', $clean['certificate_id'])->exists() ? $clean['certificate_id'] : null;
        }

        /** @var array<string, mixed> $rule */
        $rule = $clean['rule'] ?? [];
        $passes = $type?->canBePassed() === true && ($rule['completion'] ?? null) === Completion::Pass->value;
        if ($passes && $type === ItemType::Video && ! in_array('QUESTION', array_column((array) ($data['shared']['pauses'] ?? []), 'kind'), true)) {
            throw ValidationException::withMessages(['rule.completion' => 'Agrega al menos una pregunta al video: de ahí sale la nota.']);
        }

        return [
            'section_id' => $clean['section_id'],
            'type' => $clean['type'],
            'title' => trim($clean['title']),
            'text' => $clean['text'] ?? null,
            'show' => (string) ($clean['show'] ?? 'PAGE'),
            'certificate_id' => $clean['certificate_id'] ?? null,
            'layout' => $clean['layout'] ?? 'AUTO',
            'style' => $this->styles->settle($clean['style'] ?? 'PLAIN'),
            'download' => (bool) ($clean['download'] ?? true),
            // La imagen es de esta institución; en la copia de otra no viene
            'preview' => isset($clean['preview']) ? ['title' => trim($clean['preview']['title']), 'image' => isset($clean['preview']['image']) && $this->texts->has($clean['preview']['image']) ? (string) $clean['preview']['image'] : null, 'frames' => $clean['preview']['frames'] ?? null] : null,
            'url' => $clean['url'] ?? null,
            'file_id' => $clean['file_id'] ?? null,
            'file_ids' => array_values($clean['file_ids'] ?? []),
            'question_ids' => $questionIds,
            'slides' => $slides,
            'practice' => $practice,
            'pages' => array_map(fn (array $p): array => ['title' => trim($p['title']), 'body' => (string) ($p['body'] ?? '')], array_values($clean['pages'] ?? [])),
            'rule' => [
                'visible' => (bool) ($rule['visible'] ?? true),
                // El certificado siempre es opcional: se entrega al cumplir lo demás
                'required' => $type !== ItemType::Certificate && (bool) ($rule['required'] ?? true),
                'completion' => $passes ? Completion::Pass->value : ($type?->completion()->value ?? (string) ($rule['completion'] ?? Completion::View->value)),
                'min_percent' => $passes && isset($rule['min_percent']) ? round((float) $rule['min_percent'], 2) : null,
                'comments' => (bool) ($rule['comments'] ?? false),
                'opens_at' => isset($rule['opens_at']) ? (string) $rule['opens_at'] : null,
                // Una tarea tiene su propio plazo, que puede aceptar entregas tardías
                'closes_at' => isset($rule['closes_at']) && $type !== ItemType::Task ? (string) $rule['closes_at'] : null,
                'after' => isset($rule['after']) ? (string) $rule['after'] : null,
                'groups' => isset($rule['groups']) ? array_values($rule['groups']) : null,
                'conditions' => $rule['conditions'] ?? null,
            ],
        ];
    }

    /**
     * Lo que lleva o puede llevar nota no se reparte por secciones: el promedio y el certificado son los mismos para todos.
     *
     * @param  array<string, mixed>  $data
     */
    private static function isForEveryone(?ItemType $type, array $data): bool
    {
        return $type === null || $type->isGraded() || in_array($type, [ItemType::Scorm, ItemType::External, ItemType::Certificate], true)
            || ($type === ItemType::Forum && ($data['shared']['weight'] ?? null) !== null);
    }

    private function touch(string $courseId): void
    {
        // La hora de la base, con microsegundos: se compara con la de la publicación
        DB::table('courses')->where('id', $courseId)->update(['draft_changed_at' => DB::raw('clock_timestamp()')]);
        event(new DraftChanged($courseId));
    }

    private function tenant(string $courseId): string
    {
        return (string) DB::table('courses')->where('id', $courseId)->value('tenant_id');
    }

    private function courseOfSection(string $sectionId): string
    {
        return (string) DB::table('course_sections')->where('id', $sectionId)->value('course_id');
    }
}
