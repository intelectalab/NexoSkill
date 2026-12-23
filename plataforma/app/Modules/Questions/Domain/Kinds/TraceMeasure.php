<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Heartbeat;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Medir en el trazo con un compás: de un latido al siguiente, o el intervalo PR. Vale en cualquier latido. */
final class TraceMeasure implements Explains, Kind
{
    use Common;

    private const int SECONDS = 3;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'ask' => ['required', 'in:rr,pr'],
            'rate' => ['required', 'integer', 'between:45,120'],
            'pr' => ['required', 'numeric', 'between:0.12,0.32'],
            'margin' => ['required', 'integer', 'between:1,3'],
        ], ['ask.*' => 'Elige qué se mide.', 'rate.*' => 'De 45 a 120 latidos por minuto.', 'pr.*' => 'Entre 0.12 y 0.32 segundos.', 'margin.*' => 'De 1 a 3 cuadros chicos.']);

        return new Built([], ['ask' => $clean['ask'], 'rate' => (int) $clean['rate'], 'pr' => round((float) $clean['pr'], 2), 'margin' => (int) $clean['margin']]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['ask' => $secret['ask'], 'rate' => $secret['rate'], 'pr' => $secret['pr'], 'margin' => $secret['margin']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['seconds' => self::SECONDS, 'trace' => Heartbeat::trace(Heartbeat::beats(true, $secret['rate'], self::SECONDS), $secret['rate'], self::SECONDS, $secret['pr'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        [$from, $to] = [$response['from'] ?? null, $response['to'] ?? null];
        if ($from === null || $to === null) {
            return null;
        }
        foreach ([$from, $to] as $at) {
            if ((! is_int($at) && ! is_float($at)) || $at < 0 || $at > self::SECONDS) {
                throw InvalidResponse::foreign();
            }
        }

        return ['from' => (float) min($from, $to), 'to' => (float) max($from, $to)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $margin = $secret['margin'] * 0.04 + 1e-6;

        return array_any(self::places($secret), fn (array $p): bool => abs($p[0] - $response['from']) <= $margin && abs($p[1] - $response['to']) <= $margin
            && abs(($response['to'] - $response['from']) - ($p[1] - $p[0])) <= $margin) ? 1 : 0;
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $measured = number_format($response['to'] - $response['from'], 2);

        return ["Mediste $measured segundos. ".($secret['ask'] === 'rr' ? 'Pon una punta en un pico alto y la otra en el pico siguiente.' : 'Va desde donde nace la onda pequeña hasta donde empieza el pico.')];
    }

    public function solution(array $secret): array
    {
        [$from, $to] = self::places($secret)[$secret['ask'] === 'rr' ? 0 : 1];

        return ['from' => $from, 'to' => $to];
    }

    /**
     * Cada lugar del trazo donde se puede medir.
     *
     * @param  array<string, mixed>  $secret
     * @return non-empty-list<array{float, float}>
     */
    private static function places(array $secret): array
    {
        $beats = Heartbeat::beats(true, $secret['rate'], self::SECONDS);
        $out = [];
        foreach ($beats as $i => $beat) {
            if ($secret['ask'] === 'pr') {
                $out[] = [round($beat - $secret['pr'], 3), $beat];
            } elseif (isset($beats[$i + 1])) {
                $out[] = [Heartbeat::peak($beat), Heartbeat::peak($beats[$i + 1])];
            }
        }

        return $out === [] ? [[0.0, 0.0]] : $out;
    }
}
