<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\MockBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Los simulacros, para el alumno. Una vez que empezó uno, lo termina aunque lo oculten.
 *
 * @phpstan-import-type Area from MockBank
 */
final readonly class TakeMocks
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private MockShelf $shelf, private MockBank $bank) {}

    /** @return array<string, mixed> los de todos sus cursos o solo los de uno */
    public function show(?string $courseId = null): array
    {
        $me = $this->person->id();
        $attempts = $this->bank->attempts($me);
        $mocks = $this->shelf->forStudent($me);
        // Lo que ya rindió se sigue viendo aunque lo hayan quitado
        $gone = DB::table('mock_exams')->whereIn('id', array_values(array_diff(array_keys($attempts), array_keys($mocks))))->orderByDesc('created_at')->get();
        if ($courseId !== null) {
            $mocks = array_filter($mocks, fn (stdClass $m): bool => $m->course_id === $courseId);
            $gone = $gone->where('course_id', $courseId);
        }
        $areas = $this->shelf->areas([...array_keys($mocks), ...array_values($gone->pluck('id')->all())]);
        $courses = $this->courses->attended($me);
        $list = [];
        foreach ([...array_values($mocks), ...$gone->all()] as $m) {
            $list[] = [...$this->describe($m, $areas[$m->id] ?? []), ...$this->turn($m, $attempts[$m->id] ?? [], isset($mocks[$m->id])),
                'course' => $courses[$m->course_id] ?? null, 'attempts' => array_values(array_filter($attempts[$m->id] ?? [], fn (array $a): bool => ! $a['open']))];
        }

        return ['mocks' => $list];
    }

    /** @return string el intento */
    public function start(string $mockId): string
    {
        $me = $this->person->id();

        return DB::transaction(function () use ($mockId, $me): string {
            // Espera a quien lo esté cambiando: las preguntas salen de la versión que quedó
            $this->context->elevate(fn () => DB::table('mock_exams')->where('id', $mockId)->sharedLock()->first(['id'])) ?? abort(404);
            $mine = $this->bank->attempts($me)[$mockId] ?? [];
            foreach ($mine as $attempt) {
                if ($attempt['open']) {
                    return $attempt['id'];
                }
            }
            $mock = $this->shelf->forStudent($me)[$mockId] ?? abort(404);
            if ($mock->opens_at !== null && Carbon::parse($mock->opens_at)->isFuture()) {
                self::refuse('MOCK_NOT_OPEN', 'Este simulacro todavía no empieza.');
            }
            if (self::closed($mock)) {
                self::refuse('MOCK_CLOSED', 'Este simulacro ya cerró.');
            }

            return $this->bank->start($me, $mockId, $mock->course_id, $this->shelf->areas([$mockId])[$mockId] ?? [], (float) $mock->penalty, $mock->minutes, $mock->attempts, $mock->closes_at);
        });
    }

    /** @return array<string, mixed> el intento y, si ya terminó, su resultado */
    public function attempt(string $attemptId): array
    {
        $me = $this->person->id();
        $mock = $this->shelf->find($this->bank->mockOf($me, $attemptId));
        $areas = $this->shelf->areas([$mock->id])[$mock->id] ?? [];
        ['paper' => $paper, 'score' => $score] = $this->bank->show($me, $attemptId, match ($mock->answers) {
            'END' => true,
            // Unos segundos después del cierre todavía llegan respuestas de otros
            'CLOSE' => self::closed($mock, 10),
            default => false,
        });
        $available = isset($this->shelf->forStudent($me)[$mock->id]);

        return [
            'attempt' => [...$paper, 'answers' => $mock->answers],
            'practice' => isset($this->courses->attended($me, 'practice')[$mock->course_id]),
            'mock' => [...$this->describe($mock, $areas), ...$this->turn($mock, $this->bank->attempts($me)[$mock->id] ?? [], $available)],
            'result' => $score === null ? null : [
                'points' => $score['points'], 'max' => $score['max'], 'minutes' => $score['minutes'],
                'passed' => $mock->pass_score === null ? null : $score['points'] >= (float) $mock->pass_score,
                'areas' => array_values(array_map(fn (array $a): array => ['name' => $a['name'], ...$score['areas'][$a['id']]], array_filter($areas, fn (array $a): bool => isset($score['areas'][$a['id']])))),
                // Solo su puesto y cuántos son: nunca quiénes ni qué sacaron
                'rank' => $mock->show_rank ? $this->bank->rank($mock->id, $me) : null,
            ],
        ];
    }

    /**
     * @param  list<Area>  $areas
     * @return array<string, mixed>
     */
    private function describe(stdClass $m, array $areas): array
    {
        return [
            'id' => $m->id, 'course_id' => $m->course_id, 'title' => $m->title, 'instructions' => $m->instructions, 'minutes' => $m->minutes, 'penalty' => (float) $m->penalty,
            'pass' => $m->pass_score === null ? null : (float) $m->pass_score, 'opens_at' => $m->opens_at, 'closes_at' => $m->closes_at,
            'areas' => array_map(fn (array $a): array => ['name' => $a['name'], 'questions' => $a['count']], $areas),
            'questions' => array_sum(array_column($areas, 'count')), 'max' => array_sum(array_map(fn (array $a): float => $a['count'] * $a['points'], $areas)),
        ];
    }

    /**
     * @param  list<array{id: string, open: bool}>  $attempts
     * @return array{state: string, open: string|null, attempts_max: int|null, attempts_left: int|null}
     */
    private function turn(stdClass $m, array $attempts, bool $available): array
    {
        $open = array_values(array_filter($attempts, fn (array $a): bool => $a['open']))[0]['id'] ?? null;
        $left = $m->attempts === null ? null : max(0, (int) $m->attempts - count($attempts));

        return ['open' => $open, 'attempts_max' => $m->attempts, 'attempts_left' => $left, 'state' => match (true) {
            $open !== null => 'RUNNING',
            ! $available => 'GONE',
            self::closed($m) => 'CLOSED',
            $m->opens_at !== null && Carbon::parse($m->opens_at)->isFuture() => 'SOON',
            $left === 0 => 'USED',
            default => 'OPEN',
        }];
    }

    private static function closed(stdClass $mock, int $after = 0): bool
    {
        return $mock->closes_at !== null && Carbon::now()->gte(Carbon::parse($mock->closes_at)->addSeconds($after));
    }

    private static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
