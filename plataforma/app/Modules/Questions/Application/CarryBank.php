<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Questions\Application\Contracts\BankParcels;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class CarryBank implements BankParcels
{
    public function __construct(private TenantContext $context, private Banks $banks, private Plan $plan) {}

    public function pack(?string $courseId): array
    {
        return $this->context->elevate(function () use ($courseId): array {
            $questions = DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
                ->where('q.status', '<>', 'ARCHIVED')->where(fn (Builder $w) => $w->where('b.course_id', $courseId)
                ->when($courseId !== null, fn (Builder $w) => $w->orWhereIn('q.id', DB::table('course_bank_questions')->where('course_id', $courseId)->select('question_id'))))
                ->orderBy('q.created_at')->orderBy('q.id')->get('q.*');
            $versions = DB::table('question_versions')->whereIn('question_id', $questions->pluck('id'))->orderBy('version_number')->get()->groupBy('question_id');
            $chosen = [];
            foreach ($questions as $q) {
                /** @var stdClass|null $version */
                $version = $versions->get($q->id)?->firstWhere('id', $q->current_version_id) ?? $versions->get($q->id)?->last();
                $version === null || $chosen[] = [(array) $q, (array) $version];
            }
            $secrets = DB::table('question_version_secrets')->whereIn('question_version_id', array_column(array_column($chosen, 1), 'id'))->get()->keyBy('question_version_id');
            $topics = DB::table('skills')->whereIn('id', $questions->pluck('skill_id')->unique()->all())->orderBy('order_index')->get();

            return [
                'topics' => array_values($topics->map(fn (stdClass $t): array => (array) $t)->all()),
                'before' => array_values(DB::table('skill_prerequisites')->whereIn('skill_id', $topics->pluck('id'))->whereIn('prerequisite_skill_id', $topics->pluck('id'))->get(['skill_id', 'prerequisite_skill_id'])
                    ->map(fn (stdClass $p): array => ['skill_id' => (string) $p->skill_id, 'prerequisite_skill_id' => (string) $p->prerequisite_skill_id])->all()),
                'questions' => array_map(fn (array $c): array => ['question' => $c[0], 'version' => $c[1], 'secret' => (array) $secrets[$c[1]['id']]], $chosen),
            ];
        });
    }

    public function unpack(array $bank, ?string $courseId, string $owner, callable $newId): array
    {
        if ($bank['questions'] === []) {
            return ['questions' => [], 'topics' => [], 'added' => 0];
        }
        $bankId = $this->banks->idFor($courseId);

        return $this->context->elevate(function () use ($bank, $bankId, $owner, $newId): array {
            // Dos a la vez no crean el mismo tema dos veces
            DB::table('question_banks')->where('id', $bankId)->lockForUpdate()->value('id');
            $tenant = ['tenant_id' => $this->context->tenantId()];
            $order = (int) DB::table('skills')->where('bank_id', $bankId)->max('order_index');
            $topics = $fresh = [];
            foreach ($bank['topics'] as $t) {
                $there = DB::table('skills')->where('bank_id', $bankId)->where('unit_title', $t['unit_title'])->where('title', $t['title'])->first(['id', 'status']);
                $topics[(string) $t['id']] = $there === null ? (string) Str::uuid7() : (string) $there->id;
                if ($there === null) {
                    DB::table('skills')->insert([...$t, ...$tenant, 'id' => $topics[(string) $t['id']], 'bank_id' => $bankId, 'created_by' => $owner, 'order_index' => ++$order]);
                    $fresh[] = $t['id'];
                } elseif ($there->status !== 'ACTIVE') {
                    DB::table('skills')->where('id', $there->id)->update(['status' => 'ACTIVE']);
                }
            }
            foreach ($bank['before'] as $p) {
                // Entre temas nuevos no se puede cerrar un círculo: venían ordenados
                if (in_array($p['skill_id'], $fresh, true) && in_array($p['prerequisite_skill_id'], $fresh, true)) {
                    DB::table('skill_prerequisites')->insertOrIgnore([...$tenant, 'skill_id' => $topics[$p['skill_id']], 'prerequisite_skill_id' => $topics[$p['prerequisite_skill_id']]]);
                }
            }

            $ids = [];
            foreach ($bank['questions'] as $q) {
                $ids[(string) $q['question']['id']] = $newId((string) $q['question']['id']);
            }
            $there = DB::table('questions')->whereIn('id', array_values($ids))->pluck('id')->all();
            $new = array_values(array_filter($bank['questions'], fn (array $q): bool => ! in_array($ids[(string) $q['question']['id']], $there, true)));
            if ($new !== [] && ! $this->plan->fits('QUESTIONS', count($new))) {
                throw ValidationException::withMessages(['questions' => 'Sus '.count($new).' preguntas no caben en el plan de la institución.']);
            }
            foreach (array_chunk($new, 200) as $chunk) {
                $questions = $versions = $secrets = [];
                foreach ($chunk as $q) {
                    $version = (string) Str::uuid7();
                    $live = $q['question']['status'] === 'PUBLISHED';
                    $questions[] = [...$q['question'], ...$tenant, 'id' => $ids[(string) $q['question']['id']], 'skill_id' => $topics[(string) $q['question']['skill_id']], 'origin' => 'COPY', 'status' => $live ? 'PUBLISHED' : 'DRAFT',
                        'current_version_id' => $live ? $version : null, 'created_by' => $owner, 'reviewed_by' => null, 'reviewed_at' => null, 'created_at' => now()];
                    $versions[] = [...$q['version'], ...$tenant, 'id' => $version, 'question_id' => $ids[(string) $q['question']['id']], 'version_number' => 1, 'is_frozen' => false, 'created_at' => now()];
                    $secrets[] = [...$q['secret'], ...$tenant, 'question_version_id' => $version];
                }
                DB::table('questions')->insert($questions);
                DB::table('question_versions')->insert($versions);
                DB::table('question_version_secrets')->insert($secrets);
            }

            return ['questions' => $ids, 'topics' => $topics, 'added' => count($new)];
        });
    }
}
