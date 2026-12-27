<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\FormulaError;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;

/**
 * El servicio de matemática. Si no responde, la petición termina en 503 y lo que estaba a medias se deshace:
 * un fallo técnico nunca cuenta como respuesta incorrecta.
 */
final class MathService
{
    /** Preparar una pregunta puede tardar; corregir, no. */
    private const array SLOW = ['circuit' => 30, 'prepare' => 10, 'prepare-steps' => 10, 'prepare-among' => 10];

    private const string DOWN = 'math:down';

    /** Cálculos que no terminan, por persona y minuto: cada uno ocupa al servicio que usan todos. */
    private const int HARD_PER_MINUTE = 5;

    public function __construct(private readonly TenantContext $context) {}

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws FormulaError si algo está mal escrito
     */
    public function run(string $job, array $data): mixed
    {
        // La vista previa prepara la misma pregunta varias veces
        if (! isset(self::SLOW[$job])) {
            return $this->ask($job, $data);
        }

        return Cache::remember("math:$job:".hash('sha256', json_encode($data, JSON_THROW_ON_ERROR)), 600, fn (): mixed => $this->ask($job, $data));
    }

    /** Con el freno puesto, una respuesta buena saldría como mal escrita: quien corrige por su cuenta espera. */
    public function refuseIfTired(): void
    {
        if (RateLimiter::tooManyAttempts($this->brake(), self::HARD_PER_MINUTE)) {
            self::unavailable();
        }
    }

    private function brake(): string
    {
        return 'math:hard:'.($this->context->userId() ?? $this->context->tenantId());
    }

    /** @param array<string, mixed> $data */
    private function ask(string $job, array $data): mixed
    {
        $hard = $this->brake();
        if (RateLimiter::tooManyAttempts($hard, self::HARD_PER_MINUTE)) {
            throw new FormulaError('Escribiste varias expresiones demasiado largas. Espera un minuto y escríbela más corta.');
        }
        // Ya se vio caído: unos segundos sin insistir, para no dejar a todos esperando
        if (Cache::has(self::DOWN)) {
            self::unavailable();
        }
        try {
            $answer = $this->post($job, $data);
        } catch (ConnectionException) {
            Cache::put(self::DOWN, true, 5);
            self::unavailable();
        }
        if ($answer->status() === 422 && is_string($answer->json('message'))) {
            if ($answer->json('too_hard') === true) {
                RateLimiter::hit($hard);
            }
            throw new FormulaError($answer->json('message'));
        }
        if (! $answer->successful()) {
            report(new \RuntimeException("Matemática respondió {$answer->status()} en $job"));
            self::unavailable();
        }

        return $answer->json('result');
    }

    /** @param array<string, mixed> $data */
    private function post(string $job, array $data): Response
    {
        return Http::baseUrl(config()->string('services.math.url'))->withHeader('X-Service-Token', config()->string('services.math.token'))
            ->connectTimeout(1)->timeout(self::SLOW[$job] ?? 3)
            ->retry(2, 100, fn (\Throwable $e): bool => $e instanceof ConnectionException && ! isset(self::SLOW[$job]), throw: false)
            ->post("/v1/$job", $data);
    }

    private static function unavailable(): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => 'EVALUATOR_UNAVAILABLE',
            'message' => 'No pudimos revisar la fórmula en este momento. No perdiste nada: vuelve a intentar en unos segundos.'], 503));
    }
}
