<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Application\Contracts\DatedItems;
use App\Modules\Courses\Domain\Events\DraftChanged;
use App\Modules\Courses\Domain\Events\ItemMoved;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Participation\Application\Contracts\SharedItems;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class ItemDates implements DatedItems
{
    public function __construct(private CourseAccess $access, private CourseDraft $draft, private TenantContext $context, private GradedItems $graded, private SharedItems $shared, private Clock $clock) {}

    public function places(): array
    {
        $courses = $this->mine();
        $sections = DB::table('course_sections')->whereIn('course_id', $courses->keys())->orderBy('position')->orderBy('id')->get(['id', 'course_id', 'title'])->groupBy('course_id');

        return array_values($courses->map(fn (stdClass $c): array => ['id' => $c->id, 'title' => $c->title, 'mode' => $c->mode,
            'sections' => array_values(($sections->get($c->id) ?? new Collection)->map(fn (stdClass $s): array => ['id' => $s->id, 'title' => $s->title])->all())])->all());
    }

    public function drafts(): array
    {
        $courses = $this->mine();
        $rows = DB::table('course_items as i')->join('course_item_rules as r', fn ($j) => $j->whereRaw('coalesce(r.resource_id, r.activity_id) = i.id'))->join('course_sections as s', 's.id', '=', 'i.section_id')
            ->whereIn('i.course_id', $courses->keys())->where('i.type', '<>', ItemType::Text->value)->where('r.is_hidden', false)->where('s.is_hidden', false)
            ->where(fn ($q) => $q->whereNotNull('r.available_from')->orWhereNotNull('r.available_until')->orWhereIn('i.type', [ItemType::Task->value, ItemType::Live->value]))
            // Lo que ya está en la foto publicada se lee de ahí, aunque el borrador diga otra cosa
            ->whereNotExists(fn ($q) => $q->from('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->whereColumn('c.id', 'i.course_id')
                ->whereRaw("jsonb_path_exists(v.snapshot, '$.sections[*].items[*] ? (@.id == \$id)', jsonb_build_object('id', i.id::text))"))
            ->get(['i.id', 'i.course_id', 'i.title', 'i.type', 'r.available_from', 'r.available_until']);
        $due = [];
        foreach ($rows->where('type', ItemType::Task->value)->groupBy('course_id') as $courseId => $tasks) {
            /** @var list<string> $ids */
            $ids = $tasks->pluck('id')->values()->all();
            foreach ($this->graded->load((string) $courseId, $ids) as $id => $task) {
                $due[$id] = $task['due_at'] ?? null;
            }
        }

        return array_values($rows->map(fn (stdClass $r): array => ['course_id' => $r->course_id, 'course' => $courses[$r->course_id]->title, 'id' => $r->id, 'title' => $r->title, 'type' => $r->type,
            'opens_at' => $r->available_from, 'closes_at' => $r->available_until, 'due_at' => $due[$r->id] ?? null])->all());
    }

    public function terms(array $courseIds): array
    {
        return array_values(DB::table('courses')->whereIn('id', $courseIds)->where(fn ($q) => $q->whereNotNull('starts_on')->orWhereNotNull('ends_on'))->get(['id', 'starts_on', 'ends_on'])
            ->map(fn (stdClass $c): array => ['id' => $c->id, 'starts_on' => $c->starts_on, 'ends_on' => $c->ends_on])->all());
    }

    public function create(string $courseId, array $item): string
    {
        $this->access->authorize($courseId);
        $zone = $this->clock->zone();
        // En el reloj de la institución: lo de las 7 sigue a las 7 aunque cambie la hora
        $week = fn (?CarbonImmutable $at, int $n): ?string => $at?->setTimezone($zone)->addWeeks($n)->utc()->toIso8601String();

        return DB::transaction(function () use ($courseId, $item, $week): string {
            $section = $item['section_id'] ?? DB::table('course_sections')->where('course_id', $courseId)->orderByDesc('position')->value('id') ?? $this->draft->addSection($courseId, 'Módulo 1');
            $first = null;
            for ($n = 0; $n < $item['times']; $n++) {
                [$opens, $closes] = [$week($item['opens_at'], $n), $week($item['closes_at'], $n)];
                $id = $this->draft->saveItem($courseId, null, [
                    'type' => $item['type'], 'section_id' => $section, 'title' => $item['times'] === 1 ? $item['title'] : mb_substr($item['title'], 0, 155).' '.($n + 1),
                    ...match ($item['type']) {
                        'TASK' => ['rule' => ['opens_at' => $opens], 'graded' => ['later' => true, 'text' => $item['text'], 'due_at' => $closes, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => true,
                            'types' => ['PDF', 'IMAGE', 'WORD'], 'max_files' => 3, 'max_mb' => 10, 'criteria' => [], 'weight' => 10]],
                        'QUIZ' => ['rule' => ['opens_at' => $opens, 'closes_at' => $closes], 'graded' => ['later' => true, 'questions' => [], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => true, 'answers' => 'END', 'weight' => 10]],
                        'LIVE' => ['shared' => ['text' => $item['text'], 'url' => $item['url'], 'starts_at' => $opens, 'minutes' => $item['minutes'], 'cancelled' => false]],
                    },
                ]);
                $first ??= $id;
            }

            return (string) $first;
        });
    }

    public function move(string $courseId, string $itemId, string $kind, CarbonImmutable $to): void
    {
        $this->access->authorize($courseId);
        $moved = DB::transaction(function () use ($courseId, $itemId, $kind, $to): ?ItemMoved {
            DB::table('courses')->where('id', $courseId)->lockForUpdate()->value('id');
            $course = DB::table('courses as c')->leftJoin('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)
                ->sole(['c.tenant_id', 'c.title', 'c.draft_changed_at', 'c.published_version_id', 'v.published_at', 'v.snapshot']);
            $item = DB::table('course_items')->where('id', $itemId)->where('course_id', $courseId)->whereNotNull('section_id')->first(['title', 'type', 'section_id']) ?? abort(404);
            $changes = $course->published_at === null || $course->draft_changed_at > $course->published_at;
            $before = $this->change($courseId, $itemId, $item, $kind, $to);

            $snapshot = $course->snapshot === null ? null : LearnerCourse::decode((string) $course->snapshot);
            $shown = $snapshot === null ? null : self::redated($snapshot, $itemId, $kind, $to->toIso8601String());
            if ($shown !== null && $kind !== 'CLASS') {
                $version = (string) Str::uuid7();
                DB::table('course_versions')->insert(['id' => $version, 'tenant_id' => $course->tenant_id, 'course_id' => $courseId, 'published_by' => $this->context->userId(),
                    'number' => (int) DB::table('course_versions')->where('course_id', $courseId)->max('number') + 1, 'snapshot' => json_encode($shown, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
                DB::insert('insert into course_version_files (tenant_id, version_id, course_id, item_id, file_id) select tenant_id, ?, course_id, item_id, file_id from course_version_files where version_id = ?', [$version, $course->published_version_id]);
                // Lo que estaba sin publicar sigue sin publicar
                DB::table('courses')->where('id', $courseId)->update(['published_version_id' => $version, 'draft_changed_at' => DB::raw($changes ? 'clock_timestamp()' : "now() - interval '1 microsecond'")]);
            } elseif ($shown === null) {
                DB::table('courses')->where('id', $courseId)->update(['draft_changed_at' => DB::raw('clock_timestamp()')]);
                event(new DraftChanged($courseId));
            }
            DB::table('audit_events')->insert(['tenant_id' => $course->tenant_id, 'actor_user_id' => $this->context->userId(), 'action' => 'course.date_moved',
                'ip_address' => request()->ip(), 'subject_type' => 'course', 'subject_id' => $courseId, 'changes_json' => json_encode(['name' => $item->title, 'from' => $before, 'to' => $to->toIso8601String()], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
            $type = ItemType::from($item->type);

            return $shown !== null && ($type->isGraded() || $type === ItemType::Live) ? new ItemMoved($courseId, $itemId, $item->title, $kind, $before, $to->toIso8601String()) : null;
        });
        $moved === null || event($moved);
    }

    /** En el borrador. Devuelve la fecha que tenía. */
    private function change(string $courseId, string $itemId, stdClass $item, string $kind, CarbonImmutable $to): ?string
    {
        if ($kind === 'CLASS') {
            return $item->type === ItemType::Live->value ? $this->shared->moveClass($itemId, $to) : abort(404);
        }
        $rule = DB::table('course_item_rules')->whereRaw('coalesce(resource_id, activity_id) = ?', [$itemId])->sole(['id', 'available_from', 'available_until']);
        $isTask = $item->type === ItemType::Task->value;
        abort_if($kind === ($isTask ? 'CLOSES' : 'DUE'), 404);
        $end = $isTask ? $this->graded->load($courseId, [$itemId])[$itemId]['due_at'] ?? null : $rule->available_until;
        if ($kind === 'OPENS') {
            $module = DB::table('course_sections')->where('id', $item->section_id)->value('opens_at');
            if ($module !== null && $to->lt(CarbonImmutable::parse($module))) {
                throw ValidationException::withMessages(['at' => 'Su módulo se abre después. Cambia primero la fecha del módulo, en el curso.']);
            }
        }
        [$from, $until] = $kind === 'OPENS' ? [$to, $end] : [$rule->available_from, $to];
        if ($from !== null && $until !== null && CarbonImmutable::parse($from)->gte(CarbonImmutable::parse($until))) {
            throw ValidationException::withMessages(['at' => 'El cierre tiene que ser después de la apertura.']);
        }
        if ($kind === 'DUE') {
            $this->graded->moveDue($itemId, $to);
        } else {
            DB::table('course_item_rules')->where('id', $rule->id)->update([$kind === 'OPENS' ? 'available_from' : 'available_until' => $to]);
        }

        return $kind === 'OPENS' ? $rule->available_from : $end;
    }

    /**
     * La foto con esa fecha cambiada, o null si los alumnos no ven ese elemento.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array<string, mixed>|null
     */
    private static function redated(array $snapshot, string $itemId, string $kind, string $to): ?array
    {
        foreach ($snapshot['sections'] ?? [] as $s => $section) {
            foreach ($section['items'] as $i => $item) {
                if ($item['id'] !== $itemId || $item['hidden']) {
                    continue;
                }
                if ($kind === 'DUE') {
                    $snapshot['sections'][$s]['items'][$i]['content']['due_at'] = $to;
                } elseif ($kind !== 'CLASS') {
                    $snapshot['sections'][$s]['items'][$i][$kind === 'OPENS' ? 'opens_at' : 'closes_at'] = $to;
                }

                return $snapshot;
            }
        }

        return null;
    }

    /** @return Collection<string, stdClass> */
    private function mine(): Collection
    {
        $person = $this->access->person();
        if ($person->role() === 'STUDENT') {
            return new Collection;
        }

        /** @var Collection<string, stdClass> */
        return DB::table('courses')->where('status', '<>', 'ARCHIVED')
            ->when(! $person->isAdministrator(), fn ($q) => $q->whereIn('id', fn ($t) => $t->select('course_id')->from('course_teachers')->where('user_id', $person->id())))
            ->orderBy('title')->get(['id', 'title', 'mode'])->keyBy('id');
    }
}
