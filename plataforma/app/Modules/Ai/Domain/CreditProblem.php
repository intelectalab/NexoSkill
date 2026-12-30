<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain;

use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use RuntimeException;

/** Por qué no se puede crear con IA ahora. Lo decide la base (app.ai_reserve). */
final class CreditProblem extends RuntimeException
{
    /** @param array<string, int> $figures */
    private function __construct(public readonly string $reason, string $message, public readonly int $status, public readonly array $figures = [])
    {
        parent::__construct($message);
    }

    public static function closed(): self
    {
        return new self('AI_UNAVAILABLE', 'La creación con IA no está disponible por ahora. Intenta más tarde.', 503);
    }

    public static function short(int $need, int $have): self
    {
        return new self('AI_CREDITS_REQUIRED', 'Esto cuesta '.self::credits($need).' y '.($have === 1 ? 'queda 1.' : 'quedan '.number_format($have).'.'), 402, ['need' => $need, 'have' => $have]);
    }

    public static function overLimit(int $need, int $used, int $limit): self
    {
        return new self('AI_TEACHER_LIMIT', 'Puedes gastar '.self::credits($limit).' al mes y ya usaste '.number_format($used).'.', 403, ['need' => $need, 'used' => $used, 'limit' => $limit]);
    }

    /** A un alumno no se le habla de créditos: solo de cuántas ayudas le quedan. */
    public static function overHelps(int $limit): self
    {
        return new self('AI_STUDENT_LIMIT', "Ya usaste tus $limit ayudas con IA de este mes.", 403, ['limit' => $limit]);
    }

    public static function resting(): self
    {
        return new self('AI_UNAVAILABLE', 'La ayuda con IA no está disponible por ahora. Intenta más tarde.', 503);
    }

    public static function from(QueryException $e): ?self
    {
        $figures = [];
        foreach (['need', 'have', 'used', 'limit'] as $name) {
            if (preg_match('/"'.$name.'" : (\d+)/', $e->getMessage(), $m) === 1) {
                $figures[$name] = (int) $m[1];
            }
        }

        return match ($e->getCode()) {
            'NX412' => self::short($figures['need'] ?? 0, $figures['have'] ?? 0),
            'NX403' => self::overLimit($figures['need'] ?? 0, $figures['used'] ?? 0, $figures['limit'] ?? 0),
            'NX429' => self::overHelps($figures['limit'] ?? 0),
            'NX503' => self::closed(),
            default => null,
        };
    }

    public static function credits(int $n): string
    {
        return number_format($n).($n === 1 ? ' crédito' : ' créditos');
    }

    /** No es una falla: no va al registro de errores. */
    public function report(): bool
    {
        return true;
    }

    public function render(): JsonResponse
    {
        return new JsonResponse(['code' => $this->reason, 'message' => $this->getMessage(), ...$this->figures], $this->status);
    }
}
