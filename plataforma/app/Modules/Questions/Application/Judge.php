<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Muestra y corrige. Lo usan el alumno y la vista previa del docente: así los dos ven lo mismo.
 *
 * @phpstan-type Version array{kind: string, prompt: array<string, mixed>, secret: array<string, mixed>, feedback: array<string, string>, hint: string, explanation: string}
 */
final class Judge
{
    /**
     * @param  Version  $version
     * @return array<string, mixed>
     */
    public function present(array $version, int $seed): array
    {
        return [
            'stem' => $version['prompt']['stem'],
            ...KindCatalog::get($version['kind'])->present($version['prompt'], $version['secret'], new Randomizer(new Mt19937($seed))),
        ];
    }

    /**
     * @param  Version  $version
     * @param  array<array-key, mixed>  $raw
     * @return array{response: array<string, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}
     *
     * @throws ValidationException si está vacía o no corresponde: no gasta el intento
     */
    public function check(array $version, array $raw, int $try): array
    {
        $kind = KindCatalog::get($version['kind']);

        try {
            $response = $kind->read($version['prompt'], $raw) ?? throw new InvalidResponse('Responde antes de comprobar.');
        } catch (InvalidResponse $e) {
            throw ValidationException::withMessages(['response' => $e->getMessage()]);
        }

        $fraction = $kind->grade($version['prompt'], $version['secret'], $response);
        $feedback = array_values(array_intersect_key($version['feedback'], array_flip($kind->mistakes($version['secret'], $response))));

        // Primer fallo con otra oportunidad: la pista y su error, nunca cuál era la correcta
        if ($fraction !== null && $fraction < 1 && $try < $kind->tries($version['prompt'])) {
            return ['response' => $response, 'fraction' => $fraction, 'closed' => false, 'result' => [
                'state' => 'RETRY', 'fraction' => round($fraction, 5), 'feedback' => $feedback, 'hint' => $version['hint'],
                'discarded' => $version['kind'] === 'single' ? [$response['selected']] : [],
            ]];
        }

        return ['response' => $response, 'fraction' => $fraction, 'closed' => true, 'result' => [
            'state' => match (true) {
                $fraction === null => 'SENT',
                $fraction >= 1 => 'CORRECT',
                $fraction > 0 => 'PARTIAL',
                default => 'WRONG',
            },
            'fraction' => $fraction === null ? null : round($fraction, 5),
            'feedback' => $feedback,
            'solution' => $kind->solution($version['secret']),
            'explanation' => $version['explanation'],
        ]];
    }
}
