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

/** Tocar los latidos: los picos altos de un trazo. La onda baja que sigue a cada pico es del mismo latido. */
final class TraceMark implements Explains, Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'rhythm' => ['required', 'in:regular,irregular'],
            'rate' => ['required', 'integer', 'between:40,150'],
            'ask' => ['required', 'in:all,two'],
        ], ['rhythm.*' => 'Elige cómo late.', 'rate.*' => 'De 40 a 150 latidos por minuto.', 'ask.*' => 'Elige qué debe tocar.']);

        return new Built(['ask' => $clean['ask']], ['rhythm' => $clean['rhythm'], 'rate' => (int) $clean['rate'], 'ask' => $clean['ask']]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['rhythm' => $secret['rhythm'], 'rate' => $secret['rate'], 'ask' => $secret['ask']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $seconds = self::seconds($secret);

        return ['ask' => $prompt['ask'], 'seconds' => $seconds, 'spots' => array_column(self::spots($secret), 0),
            'trace' => Heartbeat::trace(self::beats($secret), $secret['rate'], $seconds)];
    }

    public function read(array $prompt, array $response): ?array
    {
        $marks = $response['marks'] ?? [];
        if (! is_array($marks) || ! array_is_list($marks) || count($marks) > 60 || array_any($marks, fn (mixed $m): bool => ! is_int($m) || $m < 0 || $m > 60)) {
            throw InvalidResponse::foreign();
        }
        $marks = array_values(array_unique($marks));
        sort($marks);

        return $marks === [] ? null : ['marks' => $marks];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $beats = $this->solution($secret)['marks'];
        $hits = array_intersect($response['marks'], $beats);
        if ($secret['ask'] === 'two') {
            $places = array_keys(array_intersect($beats, $response['marks']));

            return count($response['marks']) === 2 && count($places) === 2 && $places[1] - $places[0] === 1 ? 1 : 0;
        }

        return max(0, 2 * count($hits) - count($response['marks'])) / count($beats);
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $beats = $this->solution($secret)['marks'];

        return match (true) {
            array_diff($response['marks'], $beats) !== [] => ['Marcaste una onda baja: es parte del latido anterior. Cada latido es un pico alto.'],
            $secret['ask'] === 'two' => ['Tienen que ser dos picos altos, uno al lado del otro.'],
            default => ['Falta algún pico alto.'],
        };
    }

    public function solution(array $secret): array
    {
        return ['marks' => array_keys(array_filter(self::spots($secret), fn (array $s): bool => $s[1]))];
    }

    /** @param array<string, mixed> $secret */
    private static function seconds(array $secret): int
    {
        return $secret['rhythm'] === 'regular' ? 3 : 6;
    }

    /**
     * @param  array<string, mixed>  $secret
     * @return list<float>
     */
    private static function beats(array $secret): array
    {
        return Heartbeat::beats($secret['rhythm'] === 'regular', $secret['rate'], self::seconds($secret));
    }

    /**
     * Todo lo que se puede tocar, de izquierda a derecha. Al alumno solo le llega dónde está.
     *
     * @param  array<string, mixed>  $secret
     * @return list<array{float, bool}> segundo y si es un latido
     */
    private static function spots(array $secret): array
    {
        $out = [];
        foreach (self::beats($secret) as $beat) {
            $out[] = [Heartbeat::peak($beat), true];
            $wave = Heartbeat::wave($beat, $secret['rate']);
            if ($wave < self::seconds($secret) - 0.05) {
                $out[] = [$wave, false];
            }
        }
        sort($out);

        return $out;
    }
}
