<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/**
 * Mover una curva: a lo ancho (h), a lo alto (v) y abrirla o cerrarla (c). Empieza en h = 0, v = 0, c = 1.
 * Cuenta lo que había que mover: dejar quieto lo que ya estaba bien no da puntos, y moverlo los quita.
 */
final class CurveDrag implements Kind
{
    use Common;

    private const array START = ['h' => 0.0, 'v' => 0.0, 'c' => 1.0];

    private const array FAMILIES = ['line' => ['v', 'c'], 'parabola' => ['h', 'v', 'c'], 'abs' => ['h', 'v', 'c'], 'root' => ['h', 'v', 'c'], 'sine' => ['v', 'c']];

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'family' => ['required', 'in:'.implode(',', array_keys(self::FAMILIES))],
            'h' => ['nullable', 'numeric', 'between:-6,6', 'multiple_of:0.5'],
            'v' => ['required', 'numeric', 'between:-6,6', 'multiple_of:0.5'],
            'c' => ['required', 'numeric', 'between:-4,4', 'multiple_of:0.5', 'not_in:0'],
        ], ['family.*' => 'Elige una curva.', 'h.*' => 'De -6 a 6, de 0.5 en 0.5.', 'v.*' => 'De -6 a 6, de 0.5 en 0.5.', 'c.*' => 'De -4 a 4, de 0.5 en 0.5, sin el cero.']);

        $moves = self::FAMILIES[$clean['family']];
        $target = array_map(fn (string $k): float => (float) ($clean[$k] ?? 0), array_combine($moves, $moves));
        if ($target == array_intersect_key(self::START, $target)) {
            self::fail('v', 'La curva ya empieza ahí: cambia algún valor.');
        }

        return new Built(['family' => $clean['family']], ['target' => $target]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['family' => $prompt['family'], 'h' => $secret['target']['h'] ?? 0, 'v' => $secret['target']['v'], 'c' => $secret['target']['c']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['family' => $prompt['family'], 'moves' => self::FAMILIES[$prompt['family']]];
    }

    public function read(array $prompt, array $response): ?array
    {
        $out = [];
        foreach (self::FAMILIES[$prompt['family']] as $key) {
            $value = $response[$key] ?? null;
            if ($value === null) {
                return null;
            }
            if ((! is_int($value) && ! is_float($value)) || abs($value) > ($key === 'c' ? 4 : 6)) {
                throw InvalidResponse::foreign();
            }
            $out[$key] = (float) $value;
        }

        return $out;
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $hits = $counted = 0;
        foreach (self::FAMILIES[$prompt['family']] as $key) {
            $right = abs($response[$key] - $secret['target'][$key]) < 0.01;
            // Lo que ya estaba en su sitio solo cuenta si lo movió
            $counted += $secret['target'][$key] != self::START[$key] || ! $right ? 1 : 0;
            $hits += $secret['target'][$key] != self::START[$key] && $right ? 1 : 0;
        }

        return $hits / max(1, $counted);
    }

    public function solution(array $secret): array
    {
        return $secret['target'];
    }
}
