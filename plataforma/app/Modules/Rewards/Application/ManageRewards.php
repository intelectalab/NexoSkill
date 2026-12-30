<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\ChallengeBank;
use App\Modules\Rewards\Domain\BadgeRule;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los retos y las insignias, para quien los crea. Un reto lo cambia su autor o el administrador; una insignia de un
 * curso, quien lo dicta; una de toda la institución, el administrador.
 *
 * @phpstan-import-type Topics from ChallengeList
 *
 * @phpstan-type Look array{name: string, drawing: string, color: int}
 */
final readonly class ManageRewards
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private ChallengeBank $bank, private ChallengeList $list) {}

    /** @return array<string, mixed> */
    public function show(): array
    {
        $titles = $this->myCourses();
        $topics = $this->topics();
        $won = DB::table('user_badges')->groupBy('badge_id')->selectRaw('badge_id, count(*) as n')->pluck('n', 'badge_id');
        $challenges = array_filter($this->list->all($this->bank->topics(null)), fn (array $c): bool => $c['status'] === 'PUBLISHED' || $this->canChange($c['author']));
        $badges = DB::table('badges')->whereNotNull('rule')->whereNull('archived_at')
            ->where(fn (Builder $q) => $q->whereNull('course_id')->orWhereIn('course_id', array_keys($titles)))->orderBy('created_at')->get();

        return [
            'admin' => $this->person->isAdministrator(),
            'courses' => (object) $titles,
            'without_level' => $this->bank->withoutLevel($this->reach()),
            'topics' => array_values(array_map(fn (array $t): array => ['id' => $t['id'], 'unit' => $t['unit'], 'title' => $t['title'], 'path' => $t['path'], 'course' => $titles[$t['course_id']] ?? null, 'counts' => (object) $t['counts']], $topics)),
            'challenges' => array_values(array_map(fn (array $c): array => [...array_diff_key($c, ['author' => 1]), 'mine' => $this->canChange($c['author']), 'won' => (int) ($won[$c['badge']['id']] ?? 0)], $challenges)),
            'badges' => array_values($badges->map(fn (stdClass $b): array => [
                'id' => $b->id, 'name' => $b->name, 'description' => $b->description, 'drawing' => $b->drawing, 'color' => $b->color, 'rule' => $b->rule, 'goal' => $b->goal, 'course_id' => $b->course_id, 'course' => $titles[$b->course_id] ?? null,
                'active' => $b->is_active, 'mine' => $b->course_id === null ? $this->person->isAdministrator() : $this->courses->canEdit($b->course_id), 'won' => (int) ($won[$b->id] ?? 0),
            ])->all()),
        ];
    }

    /**
     * @param  array{title: string, description: string, topic_ids: list<string>, level: int, questions: int, goal: int, minutes: int|null, points: int, badge: Look}  $data
     */
    public function saveChallenge(?string $id, array $data): void
    {
        $topics = $this->topics();
        $before = $id === null ? null : $this->challenge($id);
        // Un tema de un curso ajeno que ya estaba, puesto por otra persona, se conserva
        $kept = $id === null ? [] : DB::table('challenge_skills')->where('challenge_id', $id)->pluck('skill_id')->all();
        if (array_diff($data['topic_ids'], array_keys($topics), $kept) !== []) {
            throw ValidationException::withMessages(['topic_ids' => 'Una de esas categorías ya no tiene preguntas. Elige otra.']);
        }
        if ($before?->status === 'PUBLISHED') {
            $this->mustHaveEnough($data['topic_ids'], $data['level'], $data['questions'], 'questions');
        }

        DB::transaction(function () use ($id, $data, $before): void {
            $tenant = ['tenant_id' => $this->context->tenantId()];
            $badge = ['name' => $data['badge']['name'], 'drawing' => $data['badge']['drawing'], 'color' => $data['badge']['color'], 'description' => $data['title']];
            $row = ['title' => $data['title'], 'description' => $data['description'], 'level' => $data['level'], 'question_count' => $data['questions'], 'goal_percent' => $data['goal'], 'minutes' => $data['minutes'], 'points' => $data['points']];
            if ($before === null) {
                $badgeId = (string) Str::uuid7();
                $id = (string) Str::uuid7();
                DB::table('badges')->insert([...$tenant, ...$badge, 'id' => $badgeId, 'created_by' => $this->person->id()]);
                DB::table('challenges')->insert([...$tenant, ...$row, 'id' => $id, 'badge_id' => $badgeId, 'created_by' => $this->person->id()]);
            } else {
                DB::table('badges')->where('id', $before->badge_id)->update($badge);
                DB::table('challenges')->where('id', $id)->update($row);
                DB::table('challenge_skills')->where('challenge_id', $id)->delete();
            }
            DB::table('challenge_skills')->insert(array_map(fn (string $topic): array => [...$tenant, 'challenge_id' => $id, 'skill_id' => $topic], $data['topic_ids']));
        });
    }

    public function publishChallenge(string $id, bool $on): void
    {
        $challenge = $this->challenge($id);
        if ($on) {
            $this->mustHaveEnough(array_values(DB::table('challenge_skills')->where('challenge_id', $id)->pluck('skill_id')->all()), $challenge->level, $challenge->question_count, 'publish');
        }
        DB::table('challenges')->where('id', $id)->update(['status' => $on ? 'PUBLISHED' : 'DRAFT']);
    }

    /** Quien lo ganó conserva su insignia y sus puntos. */
    public function removeChallenge(string $id): void
    {
        $this->challenge($id);
        DB::table('challenges')->where('id', $id)->update(['status' => 'ARCHIVED']);
    }

    /**
     * @param  array{name: string, description: string, drawing: string, color: int, rule: string, goal: int, course_id: string|null, active: bool}  $data
     */
    public function saveBadge(?string $id, array $data): void
    {
        $this->authorize($data['course_id']);
        if ($id !== null) {
            $this->badge($id);
        }
        $rule = BadgeRule::from($data['rule']);
        if ($data['course_id'] !== null && ! $rule->fitsACourse()) {
            throw ValidationException::withMessages(['course_id' => 'Los niveles dominados son de toda la institución.']);
        }
        $highest = $rule->highest($data['course_id'] !== null);
        if ($data['goal'] > $highest) {
            throw ValidationException::withMessages(['goal' => "Lo máximo es $highest."]);
        }

        $row = ['name' => $data['name'], 'description' => $data['description'], 'drawing' => $data['drawing'], 'color' => $data['color'], 'rule' => $rule->value, 'goal' => $data['goal'], 'course_id' => $data['course_id'], 'is_active' => $data['active']];
        $id === null
            ? DB::table('badges')->insert([...$row, 'id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'created_by' => $this->person->id()])
            : DB::table('badges')->where('id', $id)->update($row);
        if ($data['active']) {
            // Quien ya cumple la recibe también
            AwardBadges::dispatch((string) $this->context->tenantId())->afterCommit();
        }
    }

    /** Quien ya la ganó la conserva. */
    public function removeBadge(string $id): void
    {
        $this->badge($id);
        DB::table('badges')->where('id', $id)->update(['archived_at' => now()]);
    }

    /** @return Topics los que puede usar: el banco general y sus cursos */
    private function topics(): array
    {
        return $this->bank->topics($this->reach());
    }

    /** @return array<string, string> */
    private function myCourses(): array
    {
        /** @var array<string, string> */
        return $this->person->isAdministrator() ? DB::table('courses')->orderBy('title')->pluck('title', 'id')->all() : $this->courses->taught();
    }

    /** @return list<string>|null de qué cursos puede usar preguntas. Null: de todos */
    private function reach(): ?array
    {
        return $this->person->isAdministrator() ? null : array_keys($this->courses->taught());
    }

    /** @param list<string> $topicIds */
    private function mustHaveEnough(array $topicIds, int $level, int $wanted, string $field): void
    {
        $has = ChallengeList::available($this->bank->topics(null), $topicIds, $level);
        if ($has < $wanted) {
            throw ValidationException::withMessages([$field => match ($has) {
                0 => "No hay preguntas del nivel $level para practicar en esas categorías.",
                1 => "Solo hay 1 pregunta del nivel $level para practicar en esas categorías, y el reto pide $wanted.",
                default => "Solo hay $has preguntas del nivel $level para practicar en esas categorías, y el reto pide $wanted.",
            }]);
        }
    }

    private function challenge(string $id): stdClass
    {
        $challenge = DB::table('challenges')->where('id', $id)->where('status', '<>', 'ARCHIVED')->first() ?? abort(404);
        abort_unless($this->canChange($challenge->created_by), 403, 'Este reto lo creó otra persona.');

        return $challenge;
    }

    private function badge(string $id): void
    {
        $badge = DB::table('badges')->where('id', $id)->whereNotNull('rule')->whereNull('archived_at')->first(['course_id']) ?? abort(404);
        $this->authorize($badge->course_id);
    }

    private function authorize(?string $courseId): void
    {
        $courseId === null ? abort_unless($this->person->isAdministrator(), 403, 'Elige uno de tus cursos.') : $this->courses->authorize($courseId);
    }

    private function canChange(string $author): bool
    {
        return $author === $this->person->id() || $this->person->isAdministrator();
    }
}
