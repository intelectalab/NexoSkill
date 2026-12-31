<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\Contacts;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * El Tutor, conversando: con sus mismos límites y su mismo máximo del mes. La institución lo enciende aparte.
 *
 * @phpstan-import-type Turn from ChatTurns
 */
final readonly class StudentChat
{
    public function __construct(private TenantContext $context, private Tutor $tutor, private StudentGuard $guard, private ChatTurns $turns, private CourseDirectory $courses) {}

    /** @return array{open: bool, exam?: bool, left?: int, limit?: int, turns?: list<Turn>} */
    public function open(string $studentId, string $courseId): array
    {
        $state = $this->tutor->state($studentId);
        if (! $state['open'] || ! $this->isOn() || $this->title($studentId, $courseId) === null) {
            return ['open' => false];
        }

        // Durante un examen tampoco se lee lo que ya se habló
        return [...$state, 'turns' => ($state['exam'] ?? false) ? [] : $this->turns->of($studentId, $courseId, false)];
    }

    /** @return array{id: string, state: string, asked: string, text: string|null, questions: null}|Turn SUPPORT y BLOCKED se contestan sin IA: no gastan y no se guardan */
    public function ask(string $studentId, string $courseId, string $key, string $message): array
    {
        $this->tutor->demand($studentId);
        $title = $this->title($studentId, $courseId);
        $title !== null && $this->isOn() || abort(404);
        // Primero esto: callar sería lo peor
        if ($this->guard->worries($studentId, $courseId, $message)) {
            return self::without('SUPPORT', $message, $this->guard->support());
        }
        if ($this->guard->blocks($message, $courseId)) {
            return self::without('BLOCKED', $message, StudentGuard::OFF_LIMITS);
        }
        $clean = Contacts::hide(strval($this->tutor->withoutPerson($studentId, $message)));
        $before = $this->turns->remembered($studentId, $courseId, false);
        // «Explícamelo otra vez» no dice de qué: lo dice lo anterior
        [$lessons, $outline] = $this->tutor->material($studentId, $courseId, $clean.' '.($before === [] ? '' : $before[array_key_last($before)][0]));

        $job = $this->tutor->reserve($key, 'Ayuda a un alumno: conversar sobre su curso', $courseId);
        $turn = $this->turns->add($studentId, $courseId, false, $job['id'], $clean);
        $job['is_new'] && dispatch(new AnswerChat((string) $this->context->tenantId(), $job['id'], $courseId, false,
            TutorPrompts::within(TutorPrompts::chat(), $this->guard->rules()), TutorPrompts::talk((string) $title, $lessons, $outline, $before, $clean)));

        return $turn;
    }

    /** Si para él no existe, no hay nada que borrar. En un examen también puede borrarlo: es suyo. */
    public function forget(string $studentId, string $courseId): void
    {
        $this->turns->forget($studentId, $courseId, false);
    }

    private function isOn(): bool
    {
        return $this->context->elevate(fn (): bool => (bool) DB::table('ai_guard_settings')->value('chat_on'));
    }

    private function title(string $studentId, string $courseId): ?string
    {
        return $this->courses->attended($studentId)[$courseId] ?? null;
    }

    /** @return array{id: string, state: string, asked: string, text: string, questions: null} */
    private static function without(string $state, string $asked, string $text): array
    {
        return ['id' => (string) Str::uuid(), 'state' => $state, 'asked' => $asked, 'text' => $text, 'questions' => null];
    }
}
