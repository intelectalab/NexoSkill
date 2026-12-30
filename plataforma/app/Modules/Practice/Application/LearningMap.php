<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Practice\Domain\LevelState;
use App\Modules\Practice\Domain\PathOrder;
use App\Modules\Practice\Domain\Streak;
use App\Modules\Questions\Application\Contracts\LevelBank;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * La única consulta del avance por tema. «Mi ruta» y «Practicar» la muestran cada una a su manera:
 * por eso nunca dicen cosas distintas.
 *
 * @phpstan-type Topic array{id: string, unit: string, title: string, course: string|null, mine: bool, added: bool, state: string, mastered: int, total: int, next: int, questions: int, proposed: int|null, test: bool, levels: list<array{level: int, state: string}>}
 */
final readonly class LearningMap
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private PracticeBank $bank, private ErrorNotebook $errors) {}

    /**
     * De todos sus cursos o, con uno, los temas de ese curso y después los abiertos del banco general.
     *
     * @return array{topics: list<Topic>, current: string|null, errors: int, today: int, streak: array{weeks: int, days: int}}
     */
    public function show(string $studentId, ?string $courseId = null): array
    {
        $courses = $this->courses->attended($studentId, 'practice');
        if ($courseId !== null) {
            $courses = [$courseId => $courses[$courseId] ?? abort(404)];
        }
        $topics = $this->bank->topics(array_keys($courses));
        $mastery = DB::table('skill_mastery')->where('user_id', $studentId)->get(['skill_id', 'level', 'state'])->groupBy('skill_id');
        $added = DB::table('student_path_items')->where('user_id', $studentId)->pluck('skill_id')->flip()->all();
        $tests = DB::table('placement_results')->where('user_id', $studentId)->whereNotNull('skill_id')->whereNotNull('finished_at')->orderBy('finished_at')->get(['skill_id', 'level', 'finished_at'])->keyBy('skill_id');

        // Cada curso, en su orden; después los que agregó y al final el resto del banco general
        $places = [...array_map(strval(...), array_keys($courses)), 'ADDED', 'OTHER'];
        $groups = array_fill_keys($places, []);
        foreach ($topics as $id => $topic) {
            $course = $topic['course_id'] ?? array_values(array_intersect(array_keys($courses), $topic['brought_by']))[0] ?? null;
            $groups[$course ?? (isset($added[$id]) ? 'ADDED' : 'OTHER')][$id] = $topic['before'];
        }

        $shown = [];
        foreach ($groups as $place => $group) {
            foreach (PathOrder::sort($group) as $id) {
                $topic = $topics[$id];
                /** @var array<int, string> $states */
                $states = $mastery->get($id)?->pluck('state', 'level')->all() ?? [];
                $has = array_combine($topic['levels'], array_map(fn (int $l): string => $states[$l] ?? 'NONE', $topic['levels']));
                $left = array_keys(array_filter($has, fn (string $s): bool => $s !== 'MASTERED'));
                $test = $tests->get($id);
                // Lo que propuso su prueba de nivel: de ahí hacia arriba, y lo de abajo queda para después
                $from = $test === null ? [] : array_filter($left, fn (int $l): bool => $l >= (int) $test->level);
                $state = LevelState::ofTopic(array_values($has));
                $shown[] = [
                    'id' => $id, 'unit' => $topic['unit'], 'title' => $topic['title'], 'course' => $courses[$place] ?? null,
                    'mine' => $place !== 'OTHER', 'added' => $place === 'ADDED', 'state' => $state,
                    'mastered' => count($has) - count($left), 'total' => count($has), 'next' => array_values($from)[0] ?? $left[0] ?? $topic['levels'][count($topic['levels']) - 1],
                    'questions' => $topic['questions'], 'proposed' => $state === 'NONE' ? $test?->level : null,
                    // Con un solo nivel no hay nada que elegir
                    'test' => $state === 'NONE' && count($has) > 1 && $topic['questions'] >= LevelBank::SIZE && ($test === null || Carbon::parse($test->finished_at)->addDays(PlacementTests::WAIT_DAYS)->isPast()),
                    'levels' => array_map(fn (int $l): array => ['level' => $l, 'state' => $has[$l] ?? 'EMPTY'], range(1, 5)),
                ];
            }
        }
        $current = array_values(array_filter($shown, fn (array $t): bool => $t['mine'] && $t['state'] !== 'MASTERED'))[0]['id'] ?? null;

        return ['topics' => $shown, 'current' => $current, 'errors' => count($this->errors->list($studentId, array_keys($courses), $courseId !== null)), ...$this->days($studentId)];
    }

    /** Agrega a su ruta un tema del banco general. Los de sus cursos ya están. */
    public function add(string $studentId, string $topicId): void
    {
        abort_unless(isset($this->bank->topics(array_keys($this->courses->attended($studentId)))[$topicId]), 404);
        DB::table('student_path_items')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'skill_id' => $topicId]);
    }

    /** Lo quita de su ruta. Lo que ya dominó se conserva. */
    public function remove(string $studentId, string $topicId): void
    {
        DB::table('student_path_items')->where('user_id', $studentId)->where('skill_id', $topicId)->delete();
    }

    /** @return array{today: int, streak: array{weeks: int, days: int}} */
    private function days(string $studentId): array
    {
        $today = self::today();
        $days = DB::table('daily_activity')->where('user_id', $studentId)->orderByDesc('activity_date')->limit(400)->get(['activity_date', 'questions_answered']);

        return [
            'today' => (int) ($days->first(fn (stdClass $d): bool => $d->activity_date === $today)->questions_answered ?? 0),
            'streak' => Streak::count(array_values($days->pluck('activity_date')->all()), $today),
        ];
    }

    /** El día de hoy en la institución. */
    public static function today(): string
    {
        return now(self::timezone())->toDateString();
    }

    public static function timezone(): string
    {
        return (string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima');
    }
}
