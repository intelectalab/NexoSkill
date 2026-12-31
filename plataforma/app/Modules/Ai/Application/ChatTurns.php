<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Lo hablado con la IA en un curso: de cada quien, cifrado, y solo lo de las últimas horas.
 *
 * @phpstan-type Turn array{id: string, state: string, asked: string, text: string|null, questions: array{topic: string, level: int, count: int}|null}
 */
final readonly class ChatTurns
{
    /** Lo que dura una sesión de estudio. Después no se muestra ni se le manda a la IA, y se borra. */
    public const int HOURS = 12;

    /** Lo que recuerda la IA: más encarece cada respuesta sin mejorarla. */
    private const int REMEMBERED = 6;

    private const int SHOWN = 50;

    /** Más de lo que dura escribir una respuesta. */
    private const int FORGOTTEN_MINUTES = 15;

    public function __construct(private TenantContext $context) {}

    /** @return list<Turn> del primero al último */
    public function of(string $userId, string $courseId, bool $forStaff): array
    {
        return array_values($this->thread($userId, $courseId, $forStaff)->orderByDesc('created_at')->limit(self::SHOWN)->get()->reverse()->map(self::shown(...))->all());
    }

    /** @return list<array{string, string}> lo último que se preguntó y se contestó, para el pedido a la IA */
    public function remembered(string $userId, string $courseId, bool $forStaff): array
    {
        return array_values($this->thread($userId, $courseId, $forStaff)->where('state', 'DONE')->orderByDesc('created_at')->limit(self::REMEMBERED)->get()->reverse()
            ->map(fn (stdClass $t): array => [self::open($t->asked_enc), self::open($t->answer_enc)])->all());
    }

    /** @return Turn */
    public function add(string $userId, string $courseId, bool $forStaff, string $jobId, string $asked): array
    {
        // El mismo pedido dos veces es una sola pregunta
        DB::table('ai_chat_turns')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'user_id' => $userId, 'course_id' => $courseId, 'for_staff' => $forStaff, 'job_id' => $jobId, 'asked_enc' => Crypt::encryptString($asked)]);

        return self::shown(DB::table('ai_chat_turns')->where('job_id', $jobId)->where('user_id', $userId)->first() ?? abort(409));
    }

    /**
     * Lo que contestó. Corre en la cola, con permiso del servidor. Si la persona ya borró lo hablado, no queda en ningún lado.
     *
     * @param  'DONE'|'FAILED'|'BLOCKED'  $state
     * @param  array{topic: string, level: int, count: int}|null  $questions
     */
    public function answer(string $jobId, string $state, string $text, ?array $questions = null): void
    {
        DB::table('ai_chat_turns')->where('job_id', $jobId)->where('state', 'WAITING')->update(['state' => $state, 'answer_enc' => Crypt::encryptString($text), 'questions_json' => $questions === null ? null : json_encode($questions, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
    }

    public function forget(string $userId, string $courseId, bool $forStaff): void
    {
        DB::table('ai_chat_turns')->where('user_id', $userId)->where('course_id', $courseId)->where('for_staff', $forStaff)->delete();
    }

    private function thread(string $userId, string $courseId, bool $forStaff): Builder
    {
        return DB::table('ai_chat_turns')->where('user_id', $userId)->where('course_id', $courseId)->where('for_staff', $forStaff)->where('created_at', '>', now()->subHours(self::HOURS));
    }

    /** @return Turn */
    private static function shown(stdClass $t): array
    {
        $isLost = $t->state === 'WAITING' && now()->subMinutes(self::FORGOTTEN_MINUTES)->greaterThan($t->created_at);

        return ['id' => (string) $t->id, 'state' => $isLost ? 'FAILED' : (string) $t->state, 'asked' => self::open($t->asked_enc), 'text' => $isLost ? AnswerChat::FAILED : ($t->answer_enc === null ? null : self::open($t->answer_enc)),
            'questions' => $t->questions_json === null ? null : json_decode((string) $t->questions_json, true)];
    }

    private static function open(string $sealed): string
    {
        try {
            return Crypt::decryptString($sealed);
        } catch (DecryptException) {
            // Cambió la llave de la aplicación: lo de antes ya no se puede leer
            return '…';
        }
    }
}
