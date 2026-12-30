<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Lo que se hace con muchas a la vez: las elegidas, o todas las que cumplen un filtro, sin enviar mil identificadores.
 * Las que no se pueden cambiar se quedan igual, y se dice cuántas y por qué: no detienen a las demás.
 *
 * @phpstan-import-type Filter from QuestionList
 */
final readonly class SeveralQuestions
{
    private const int TOLD = 50;

    public function __construct(private TenantContext $context, private CurrentPerson $person, private Banks $banks, private QuestionList $list, private QuestionStore $questions, private CourseDirectory $courses) {}

    /**
     * @param  'publish'|'move'|'level'|'remove'  $what
     * @param  list<string>|null  $ids  null: todas las del filtro
     * @param  Filter  $filter
     * @return array{done: int, not_mine: int, in_use: int, stayed: list<array{stem: string, where: list<string>}>}
     */
    public function run(string $bankId, string $what, ?array $ids, array $filter, ?string $topicId, ?int $level): array
    {
        $course = $this->banks->authorize($bankId);
        if ($what === 'move' && ($topicId === null || DB::table('skills')->where('id', $topicId)->where('bank_id', $bankId)->where('status', 'ACTIVE')->doesntExist())) {
            throw ValidationException::withMessages(['topic_id' => 'Elige a qué categoría pasan.']);
        }

        return DB::transaction(function () use ($bankId, $what, $ids, $filter, $topicId, $level, $course): array {
            $wanted = $this->list->matching($bankId, $filter)->when($ids !== null, fn ($q) => $q->whereIn('q.id', $ids ?? []))
                ->when($what === 'publish', fn ($q) => $q->where('q.status', 'DRAFT'));
            $all = (clone $wanted)->count();
            /** @var list<string> $mine */
            $mine = $this->list->mine($bankId, $course, $wanted)->orderBy('q.id')->pluck('q.id')->all();
            $used = $what === 'remove' ? $this->courses->questionsInUse($mine) : [];
            $mine = array_values(array_diff($mine, $used));

            match ($what) {
                'publish' => $this->questions->publishAll($mine),
                'move' => $this->change($mine, ['skill_id' => $topicId]),
                'level' => $this->change($mine, ['complexity_level' => $level]),
                'remove' => $this->questions->removeAll($mine),
            };
            if ($mine !== [] && $what !== 'publish') {
                DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => ['move' => 'question.several_move', 'level' => 'question.several_level', 'remove' => 'question.several_remove'][$what], 'ip_address' => request()->ip(),
                    'subject_type' => 'question_bank', 'subject_id' => $bankId, 'changes_json' => json_encode(['count' => count($mine)], JSON_THROW_ON_ERROR)]);
            }

            return ['done' => count($mine), 'not_mine' => $all - count($mine) - count($used), 'in_use' => count($used), 'stayed' => $this->told($used)];
        });
    }

    /** @return array{gone: int, kept: int, stayed: list<array{stem: string, where: list<string>}>} */
    public function undo(string $bankId, string $importId): array
    {
        $this->banks->authorize($bankId);
        // Lo deshace quien lo trajo, o el administrador
        DB::table('question_imports')->where('id', $importId)->where('bank_id', $bankId)
            ->when(! $this->person->isAdministrator(), fn ($q) => $q->where('user_id', $this->person->id()))->exists() || abort(404);

        return DB::transaction(function () use ($bankId, $importId): array {
            /** @var list<string> $ids */
            $ids = DB::table('questions')->where('import_id', $importId)->pluck('id')->all();
            $result = DB::selectOne('select gone, kept from app.undo_import(?)', [$importId]);
            DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'question.import_undone', 'ip_address' => request()->ip(),
                'subject_type' => 'question_bank', 'subject_id' => $bankId, 'changes_json' => json_encode(['count' => (int) $result->gone], JSON_THROW_ON_ERROR)]);

            /** @var list<string> $kept */
            $kept = $result->kept === 0 ? [] : DB::table('questions')->whereIn('id', $ids)->pluck('id')->all();

            return ['gone' => (int) $result->gone, 'kept' => (int) $result->kept, 'stayed' => $this->told($kept)];
        });
    }

    /**
     * Cuáles se quedaron y dónde se usan. Con muchas, las primeras: el número ya dice cuántas son.
     *
     * @param  list<string>  $ids
     * @return list<array{stem: string, where: list<string>}>
     */
    private function told(array $ids): array
    {
        $ids = array_slice($ids, 0, self::TOLD);
        [$stems, $where] = [$this->list->stems($ids), $this->courses->whereUsed($ids)];

        return array_map(fn (string $id): array => ['stem' => $stems[$id] ?? '', 'where' => $where[$id] ?? []], $ids);
    }

    /**
     * @param  list<string>  $ids
     * @param  array<string, mixed>  $values
     */
    private function change(array $ids, array $values): void
    {
        foreach (array_chunk($ids, 1000) as $chunk) {
            DB::table('questions')->whereIn('id', $chunk)->update($values);
        }
    }
}
