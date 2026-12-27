<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Courses\Application\Contracts\AuthoredCourses;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El curso que alguien está creando con IA, uno a la vez. Pasa por tres momentos: la IA propone los temas, la persona
 * los corrige, y cada tema se escribe y se cobra aparte. Al final se vuelve un curso sin publicar.
 */
final readonly class CourseDrafts
{
    public const int TOPICS = 10;

    public function __construct(private TenantContext $context, private CurrentPerson $me, private Credits $credits, private AuthoredCourses $courses, private AuditTrail $audit) {}

    /** @return array<string, mixed>|null el que tiene a medias quien pregunta */
    public function show(): ?array
    {
        $draft = $this->mine();
        if ($draft === null) {
            return null;
        }
        $brief = CourseBrief::from($draft->brief);
        $topics = $this->topics($draft->id);
        $outline = $draft->outline_job_id === null ? null : DB::table('ai_jobs')->where('id', $draft->outline_job_id)->first(['status', 'problem']);

        return [
            'id' => $draft->id, 'title' => $draft->title, 'summary' => $draft->summary, 'example' => $draft->outline_job_id === null,
            'brief' => ['audience' => $brief->audience, 'level' => $brief->level, 'count' => $brief->count, 'length' => $brief->length, 'questions' => $brief->questions, 'material' => $brief->material],
            'stage' => match (true) {
                $outline?->status === 'RESERVED' => 'OUTLINING',
                $topics === [] => 'FAILED',
                array_filter($topics, fn (stdClass $t): bool => $t->state !== 'WAITING') === [] => 'TOPICS',
                default => 'WRITING',
            },
            'problem' => $outline?->problem,
            'topics' => array_map(fn (stdClass $t): array => [
                'title' => $t->title, 'aim' => $t->aim, 'state' => $t->state, 'problem' => $t->problem, 'questions' => count($t->result['questions'] ?? []), 'discarded' => $t->result['discarded'] ?? 0,
            ], $topics),
        ];
    }

    /** Pide los temas. La misma clave es el mismo pedido; otra, empieza de nuevo. */
    public function start(string $key, string $title, CourseBrief $brief): void
    {
        DB::transaction(function () use ($key, $title, $brief): void {
            $job = $this->credits->reserve($key, 'OUTLINE', ['OUTLINE' => 1], Str::limit("Temas de: $title", 137), null);
            if (! $job['is_new']) {
                return;
            }
            $this->replace($title, $brief, $job['id']);
            dispatch(new WriteOutline((string) $this->context->tenantId(), $this->me->id(), $job['id'], $title, $brief))->afterCommit();
        });
    }

    /** Uno ya escrito, para ver cómo queda sin gastar. */
    public function example(bool $story): void
    {
        $example = CourseExample::of($story);
        DB::transaction(function () use ($example, $story): void {
            $id = $this->replace($example['title'], new CourseBrief('', 1, count($example['topics']), 'SHORT', 0, '', $story), null);
            DB::table('ai_course_drafts')->where('id', $id)->update(['summary' => $example['summary']]);
            foreach ($example['topics'] as $i => $topic) {
                DB::table('ai_course_draft_topics')->insert(['tenant_id' => $this->context->tenantId(), 'draft_id' => $id, 'position' => $i + 1, 'title' => $topic['title'], 'aim' => $topic['aim'],
                    'example_json' => json_encode(['text' => $topic['text'], 'questions' => array_map(fn (array $q): array => ['raw' => $q, 'doubt' => null], $topic['questions']), 'discarded' => 0, 'checked' => true], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
            }
        });
    }

    /**
     * Escribe los temas como quedaron corregidos.
     *
     * @param  list<array{title: string, aim: string, from: int|null}>  $topics  from: cuál era, en el ejemplo
     */
    public function write(string $title, array $topics): void
    {
        DB::transaction(function () use ($title, $topics): void {
            $draft = $this->mine(lock: true) ?? abort(404);
            $now = $this->topics($draft->id);
            abort_if($now === [] || array_filter($now, fn (stdClass $t): bool => $t->state !== 'WAITING') !== [], 409, 'Los temas de este curso ya se están escribiendo.');
            DB::table('ai_course_drafts')->where('id', $draft->id)->update(['title' => $title]);
            DB::table('ai_course_draft_topics')->where('draft_id', $draft->id)->delete();
            foreach ($topics as $i => $topic) {
                $written = $draft->outline_job_id === null ? ($now[($topic['from'] ?? 0) - 1]->example_json ?? throw ValidationException::withMessages(['topics' => 'El ejemplo no incluye los temas que agregaste.'])) : null;
                DB::table('ai_course_draft_topics')->insert(['tenant_id' => $this->context->tenantId(), 'draft_id' => $draft->id, 'position' => $i + 1, 'title' => $topic['title'], 'aim' => $topic['aim'], 'example_json' => $written]);
            }
            $draft->outline_job_id === null || $this->order($draft->id, $title, CourseBrief::from($draft->brief));
        });
    }

    /** Otra vez, solo los que no se pudieron. */
    public function retry(): void
    {
        DB::transaction(function (): void {
            $draft = $this->mine(lock: true) ?? abort(404);
            $draft->outline_job_id === null || $this->order($draft->id, $draft->title, CourseBrief::from($draft->brief));
        });
    }

    /** @return string el curso, con lo que se llegó a escribir esperando revisión */
    public function finish(): string
    {
        return DB::transaction(function (): string {
            $draft = $this->mine(lock: true) ?? abort(404);
            $topics = $this->topics($draft->id);
            $ready = array_values(array_filter($topics, fn (stdClass $t): bool => $t->result !== null));
            if ($ready === [] || in_array('WRITING', array_column($topics, 'state'), true)) {
                abort(409, 'Todavía no terminan de escribirse los temas.');
            }
            $brief = CourseBrief::from($draft->brief);
            $course = $this->courses->create(['title' => $draft->title, 'summary' => $draft->summary, 'difficulty' => $brief->difficulty()], array_column($ready, 'title'));
            $position = 0;
            foreach ($ready as $i => $topic) {
                $row = ['tenant_id' => $this->context->tenantId(), 'course_id' => $course['id'], 'section_id' => $course['sections'][$i]];
                $items = [['LESSON', $brief->story ? $topic->title : "Lección: {$topic->title}", ['text' => $topic->result['text']]]];
                if ($topic->result['questions'] !== []) {
                    $items[] = ['QUIZ', Str::limit("Comprueba: {$topic->title}", 157), ['topic' => $topic->title, 'level' => $brief->questionLevel(), 'questions' => $topic->result['questions'], 'checked' => $topic->result['checked']]];
                }
                foreach ($items as [$kind, $title, $content]) {
                    DB::table('ai_review_items')->insert([...$row, 'kind' => $kind, 'title' => $title, 'content_json' => json_encode($content, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'position' => ++$position]);
                }
            }
            DB::table('ai_course_drafts')->where('id', $draft->id)->delete();
            $this->audit->note('course.ai_created', 'course', $course['id']);

            return $course['id'];
        });
    }

    public function discard(): void
    {
        DB::table('ai_course_drafts')->where('user_id', $this->me->id())->delete();
    }

    /** Aparta y encarga todos los temas que faltan, o ninguno. */
    private function order(string $draftId, string $title, CourseBrief $brief): void
    {
        $topics = $this->topics($draftId);
        $missing = array_filter($topics, fn (stdClass $t): bool => in_array($t->state, ['WAITING', 'FAILED'], true));
        if ($missing === []) {
            return;
        }
        $this->credits->demand($this->me, $brief->items(count($missing)));
        foreach ($missing as $topic) {
            $job = $this->credits->reserve((string) Str::uuid7(), 'LESSON', $brief->items(), Str::limit("«{$title}», tema {$topic->position}: {$topic->title}", 137), null);
            DB::table('ai_course_draft_topics')->where('draft_id', $draftId)->where('position', $topic->position)->update(['job_id' => $job['id']]);
            $others = array_values(array_map(fn (stdClass $t): string => $t->title, array_filter($topics, fn (stdClass $t): bool => $t->position !== $topic->position)));
            dispatch(new WriteTopic((string) $this->context->tenantId(), $this->me->id(), $job['id'], $draftId, $title, ['title' => $topic->title, 'aim' => $topic->aim, 'number' => $topic->position, 'others' => $others], $brief))->afterCommit();
        }
    }

    private function replace(string $title, CourseBrief $brief, ?string $jobId): string
    {
        $old = $this->mine(lock: true);
        if ($old !== null) {
            abort_if(in_array('WRITING', array_column($this->topics($old->id), 'state'), true), 409, 'Tu otro curso con IA todavía se está escribiendo. Espera a que termine.');
            DB::table('ai_course_drafts')->where('id', $old->id)->delete();
        }
        $id = (string) Str::uuid7();
        DB::table('ai_course_drafts')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $this->me->id(), 'title' => $title, 'brief_json' => json_encode($brief, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'outline_job_id' => $jobId]);

        return $id;
    }

    private function mine(bool $lock = false): ?stdClass
    {
        $draft = DB::table('ai_course_drafts')->where('user_id', $this->me->id())->when($lock, fn ($q) => $q->lockForUpdate())->first();
        $draft === null || $draft->brief = json_decode($draft->brief_json, true, flags: JSON_THROW_ON_ERROR);

        return $draft;
    }

    /** @return list<stdClass> con su estado, y lo escrito si ya está */
    private function topics(string $draftId): array
    {
        return array_values(DB::table('ai_course_draft_topics as t')->leftJoin('ai_jobs as j', 'j.id', '=', 't.job_id')->where('t.draft_id', $draftId)->orderBy('t.position')
            ->get(['t.position', 't.title', 't.aim', 't.example_json', 'j.status', 'j.problem', 'j.result_json'])
            ->map(function (stdClass $t): stdClass {
                $json = $t->example_json ?? $t->result_json;
                $t->result = $json === null ? null : json_decode($json, true, flags: JSON_THROW_ON_ERROR);
                $t->state = match (true) {
                    // El ejemplo no tiene pedido: ya viene escrito, pero primero se corrigen sus temas
                    $t->status === null => 'WAITING',
                    $t->status === 'RESERVED' => 'WRITING',
                    default => $t->result === null ? 'FAILED' : 'DONE',
                };

                return $t;
            })->all());
    }
}
