<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Alike;
use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Random\Randomizer;

/**
 * Escribir y graficar f(t): algo que pasa de un valor a otro cada vez más lento, como un condensador que se carga o un
 * café que se enfría. El docente da el inicio, el final y la constante de tiempo; el sistema arma la función.
 */
final class TimeFunction implements Calculated, Explains
{
    use Common;
    use Formulas;
    use Varies;
    use WrongRows;

    public function build(array $content, Ids $ids): Built
    {
        // Los errores se reconocen en la función escrita: si solo se dibuja, no hay cuál comparar
        if (($content['ask'] ?? '') === 'graph') {
            unset($content['wrong']);
        }
        $clean = self::check($content, [
            ...self::VARIABLE_RULES,
            'ask' => ['required', 'in:both,formula,graph'],
            'name' => ['required', 'string', 'regex:/^[A-Za-z]$/'],
            'unit' => ['nullable', 'string', 'max:20'],
            'start' => ['required', 'string', 'max:200'], 'end' => ['required', 'string', 'max:200'], 'tau' => ['required', 'string', 'max:200'],
            ...self::WRONG_RULES,
        ], [...self::VARIABLE_MESSAGES, ...self::WRONG_MESSAGES, 'ask.*' => 'Elige qué se pide.', 'name.*' => 'Una letra, como v o T.', 'unit.*' => 'Admite hasta 20 letras.', 'start.*' => 'Escribe cuánto vale al inicio.', 'end.*' => 'Escribe a cuánto llega.', 'tau.*' => 'Escribe la constante de tiempo, en segundos.']);
        $varied = self::variants($clean, $ids);
        [$names, $rows] = [array_column($varied['variables'], 'name'), array_column($varied['variants'], 'values')];
        [$start, $end, $tau] = array_map(fn (string $k): array => self::results($clean[$k], $names, $rows, $k), ['start', 'end', 'tau']);
        foreach ($varied['variants'] as $n => $variant) {
            if ($tau[$n] <= 0) {
                self::fail('tau', 'Tiene que ser mayor que cero.');
            }
            if (abs($start[$n] - $end[$n]) < 1e-9) {
                self::fail('end', 'El inicio y el final salen iguales: no hay nada que dibujar.');
            }
            $varied['variants'][$n] = [...$variant, 'begins' => $start[$n], 'ends' => $end[$n], 'constant' => $tau[$n], 'axis' => self::axis($start[$n], $end[$n], $tau[$n])];
        }

        [$errors, $messages] = self::wrongRows($clean, $rows);
        $errors = $errors === [] ? [] : ['errors' => array_map(self::bare(...), $errors['errors'])];
        // Que se pueda calcular a mitad de camino, y que no sea la correcta en todo el recorrido
        self::keepWrong($errors, [...$names, 't'], array_map(fn (array $row, float $at): array => [...$row, 't' => $at], $rows, $tau), fn (): bool => false);
        foreach ($errors['errors'] ?? [] as $i => $text) {
            if (array_any($varied['variants'], fn (array $v): bool => Alike::inTime($text, self::formula($v), 6 * $v['constant'], $v['values']))) {
                self::isRight("wrong.$i.formula", count($rows));
            }
        }

        return new Built(['ask' => $clean['ask'], 'name' => $clean['name'], 'unit' => self::text($clean['unit'] ?? null)],
            [...$varied, ...$errors, 'ask' => $clean['ask'], 'start' => trim($clean['start']), 'end' => trim($clean['end']), 'tau' => trim($clean['tau'])], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return [...self::variantsForm($secret), 'ask' => $prompt['ask'], 'name' => $prompt['name'], 'unit' => $prompt['unit'], 'start' => $secret['start'], 'end' => $secret['end'], 'tau' => $secret['tau'], ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['ask' => $prompt['ask'], 'name' => $prompt['name'], 'unit' => $prompt['unit'], 'axis' => $secret['axis']];
    }

    public function toPrepare(array $secret): array
    {
        return [];
    }

    public function prepared(array $secret, array $results): array
    {
        return $secret;
    }

    public function read(array $prompt, array $response): ?array
    {
        $out = [];
        if ($prompt['ask'] !== 'graph') {
            $text = self::readFormula($response);
            if ($text !== null) {
                $out['text'] = self::bare($text);
            }
        }
        if ($prompt['ask'] !== 'formula' && isset($response['start'], $response['end'], $response['tau'])) {
            foreach (['start', 'end', 'tau'] as $key) {
                if (! is_int($response[$key]) && ! is_float($response[$key])) {
                    throw InvalidResponse::foreign();
                }
                $out[$key] = (float) $response[$key];
            }
        }

        return $out === [] ? null : $out;
    }

    public function toCheck(array $prompt, array $secret, array $response): array
    {
        return isset($response['text']) ? ['' => ['check-wave', ['given' => $response['text'], 'expected' => self::formula($secret), 'horizon' => 6 * $secret['constant']]]] : [];
    }

    public function checked(array $response, array $results): array
    {
        return [...$response, 'right' => ($results[''] ?? false) === true];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $formula = $response['right'] ? 1 : 0;
        $graph = (3 - count(self::off($secret, $response))) / 3;

        return match ($prompt['ask']) {
            'formula' => $formula,
            'graph' => $graph,
            default => ($formula + $graph) / 2,
        };
    }

    public function mistakes(array $secret, array $response): array
    {
        return $response['right'] || ! isset($response['text']) ? []
            : self::firstWrong($secret, fn (string $text): bool => Alike::inTime($response['text'], $text, 6 * $secret['constant'], $secret['values']));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        $off = $prompt['ask'] === 'formula' ? [] : self::off($secret, $response);

        return [
            ...($prompt['ask'] === 'graph' || $response['right'] ? [] : ['Revisa la función: pruébala en t = 0 y con un tiempo muy grande.']),
            ...($off === [] ? [] : ['En la gráfica, revisa '.implode(' y ', $off).'.']),
        ];
    }

    public function solution(array $secret): array
    {
        return ['formula' => self::formula($secret), 'start' => $secret['begins'], 'end' => $secret['ends'], 'tau' => $secret['constant']];
    }

    /**
     * Qué punto de la gráfica no está en su sitio.
     *
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     * @return list<string>
     */
    private static function off(array $secret, array $response): array
    {
        if (! isset($response['start'])) {
            return ['el inicio', 'el final', 'la rapidez'];
        }
        $axis = $secret['axis'];
        $near = max(0.51 * $axis['step'], 0.03 * ($axis['high'] - $axis['low']));

        return array_keys(array_filter([
            'el inicio' => abs($response['start'] - $secret['begins']) > $near,
            'el final' => abs($response['end'] - $secret['ends']) > $near,
            'la rapidez' => abs($response['tau'] - $secret['constant']) > 0.12 * $secret['constant'],
        ]));
    }

    /** Sin el «v(t) =» del comienzo. */
    private static function bare(string $text): string
    {
        return trim((string) preg_replace('/^\s*[A-Za-z]\s*\(\s*t\s*\)\s*=/', '', $text));
    }

    /** @param array<string, mixed> $secret */
    private static function formula(array $secret): string
    {
        $change = $secret['begins'] - $secret['ends'];
        $tau = Formula::show($secret['constant'], 8);

        return ($secret['ends'] == 0.0 ? ($change < 0 ? '-' : '') : Formula::show($secret['ends'], 8).($change < 0 ? ' - ' : ' + '))
            .Formula::show(abs($change), 8).'*e^(-t'.($tau === '1' ? '' : "/$tau").')';
    }

    /**
     * Los ejes, redondos y con holgura: no dicen dónde va la curva.
     *
     * @return array{low: float, high: float, step: float, time: float}
     */
    private static function axis(float $start, float $end, float $tau): array
    {
        [$low, $high] = [min(0, $start, $end), max(0, $start, $end)];
        $step = self::round(($high - $low) / 60);

        return ['low' => $low == 0.0 ? 0.0 : -$step * 5 * ceil(1.2 * abs($low) / $step / 5), 'high' => $high == 0.0 ? 0.0 : $step * 5 * ceil(1.2 * $high / $step / 5), 'step' => $step, 'time' => self::round(6 * $tau)];
    }

    /** El 1, 2 o 5 seguido de ceros que alcanza. */
    private static function round(float $value): float
    {
        $power = 10 ** floor(log10($value));

        return round((array_find([1, 2, 5], fn (int $n): bool => $value <= $n * $power * (1 + 1e-9)) ?? 10) * $power, 12);
    }
}
