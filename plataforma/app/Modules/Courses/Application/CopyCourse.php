<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Modules\Questions\Application\Contracts\BankCopies;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Empezar un curso desde otro: se copia todo lo que se armó y nada de lo que hicieron los alumnos. */
final readonly class CopyCourse
{
    /** Lo que es de esa edición y no se repite: su clave, su publicación y sus inscripciones. */
    private const array LEFT_OUT = ['id', 'title', 'status', 'published_version_id', 'created_by', 'created_at', 'draft_changed_at', 'enroll_key', 'publish_at', 'publish_by', 'publish_problem', 'everyone'];

    public function __construct(private TenantContext $context, private CourseDraft $draft, private BankCopies $banks, private GradedItems $graded) {}

    /**
     * Las fechas se corren lo mismo que el inicio. Si uno de los dos no tiene inicio, se copian iguales.
     *
     * @param  bool  $teaches  quien lo copia lo dicta; si no, quedan los docentes del original
     * @return string el curso nuevo
     */
    public function __invoke(string $from, string $title, ?string $startsOn, bool $teaches): string
    {
        return DB::transaction(function () use ($from, $title, $startsOn, $teaches): string {
            $row = (array) DB::table('courses')->where('id', $from)->sole();
            $days = $startsOn === null || $row['starts_on'] === null ? 0 : (int) Carbon::parse($row['starts_on'])->diffInDays(Carbon::parse($startsOn));
            $day = fn (?string $value): ?string => $value === null ? null : Carbon::parse($value)->addDays($days)->toDateString();
            $id = (string) Str::uuid7();
            DB::table('courses')->insert([...array_diff_key($row, array_flip(self::LEFT_OUT)), 'id' => $id, 'title' => $title, 'created_by' => $this->context->userId(),
                'starts_on' => $startsOn ?? $row['starts_on'], 'ends_on' => $day($row['ends_on']), 'enroll_from' => $day($row['enroll_from']), 'enroll_until' => $day($row['enroll_until'])]);
            $teachers = $teaches ? [$this->context->userId()] : DB::table('course_teachers')->where('course_id', $from)->pluck('user_id')->all();
            DB::table('course_teachers')->insert(array_map(fn (mixed $user): array => ['tenant_id' => $row['tenant_id'], 'course_id' => $id, 'user_id' => $user], $teachers));

            $map = $this->banks->copy($from, $id);
            $items = $this->content($from, $id, $map, $days);
            $this->graded->copyGrading($from, $id, $items);
            event(new CourseCopied($from, $id, $map['questions'], $map['topics'], $days));
            DB::table('audit_events')->insert(['tenant_id' => $row['tenant_id'], 'actor_user_id' => $this->context->userId(), 'action' => 'course.copied',
                'subject_type' => 'course', 'subject_id' => $id, 'changes_json' => json_encode(['from' => $row['title']], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);

            return $id;
        });
    }

    /**
     * @param  array{questions: array<string, string>, topics: array<string, string>}  $map
     * @return array<string, string> el elemento nuevo de cada uno
     */
    private function content(string $from, string $to, array $map, int $days): array
    {
        $moment = fn (?string $at): ?string => $at === null ? null : Carbon::parse($at)->addDays($days)->utc()->toIso8601String();
        $question = fn (string $id): string => $map['questions'][$id] ?? $id;
        $new = $after = [];
        foreach ($this->draft->read($from)['sections'] as $section) {
            $sectionId = $this->draft->addSection($to, $section['title']);
            $section['hidden'] && $this->draft->hideSection($sectionId, true);
            $opens = $moment($section['opens_at']);
            $opens === null || DB::table('course_sections')->where('id', $sectionId)->update(['opens_at' => $opens]);

            foreach ($section['items'] as $item) {
                if ($item['rule']['after'] !== null) {
                    $after[$item['id']] = $item['rule']['after'];
                }
                $graded = $item['graded'];
                $shared = $item['shared'];
                if (isset($graded['questions'])) {
                    $graded['questions'] = array_map(fn (array $q): array => [...$q, 'id' => $question($q['id'])], $graded['questions']);
                }
                if (isset($graded['due_at'])) {
                    $graded['due_at'] = $moment($graded['due_at']);
                }
                if (isset($shared['starts_at'])) {
                    $shared['starts_at'] = $moment($shared['starts_at']);
                    // La grabación es de la clase que ya se dio
                    $shared['recording_url'] = $days === 0 ? $shared['recording_url'] : null;
                }
                if (isset($shared['pauses'])) {
                    $shared['pauses'] = array_map(fn (array $p): array => [...$p, 'question_id' => ($p['question_id'] ?? null) === null ? null : $question($p['question_id'])], $shared['pauses']);
                }
                $practice = $item['practice'];
                try {
                    $new[$item['id']] = $this->draft->saveItem($to, null, [
                        'type' => $item['type'], 'section_id' => $sectionId, 'title' => $item['title'], 'text' => $item['text'], 'new_tab' => $item['new_tab'], 'download' => $item['download'], 'url' => $item['url'],
                        'file_id' => $item['file']['id'] ?? null, 'file_ids' => array_column($item['files'], 'id'), 'pages' => $item['pages'], 'slides' => $item['slides'],
                        'question_ids' => array_map($question, array_column($item['questions'], 'id')),
                        'topic_id' => $practice === null ? null : ($map['topics'][$practice['topic_id']] ?? $practice['topic_id']), 'level' => $practice['level'] ?? null,
                        'graded' => $graded, 'shared' => $shared,
                        'rule' => [...$item['rule'], 'after' => null, 'opens_at' => $moment($item['rule']['opens_at']), 'closes_at' => $moment($item['rule']['closes_at'])],
                    ]);
                } catch (ValidationException $e) {
                    throw ValidationException::withMessages(['copy' => "No se pudo copiar «{$item['title']}»: ".collect($e->errors())->flatten()->first().' Corrígelo en el curso original y vuelve a intentar.']);
                }
            }
        }
        $this->conditions($new, $after);

        return $new;
    }

    /**
     * Lo que se abre después de otra cosa. Al final, cuando ya están todos.
     *
     * @param  array<string, string>  $new
     * @param  array<string, string>  $after
     */
    private function conditions(array $new, array $after): void
    {
        $rules = DB::table('course_item_rules')->whereRaw('coalesce(resource_id, activity_id) = any(?::uuid[])', ['{'.implode(',', $new).'}'])
            ->selectRaw('id, tenant_id, coalesce(resource_id, activity_id) as item_id')->get()->keyBy('item_id');
        foreach ($after as $item => $required) {
            $rule = $rules[$new[$item]];
            isset($new[$required]) && DB::table('course_item_prerequisites')->insert(['tenant_id' => $rule->tenant_id, 'rule_id' => $rule->id, 'required_rule_id' => $rules[$new[$required]]->id]);
        }
    }
}
