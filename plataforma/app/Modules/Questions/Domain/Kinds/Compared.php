<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\FormulaShape;

/**
 * Con qué criterio se compara la fórmula del alumno. Va junto a Common y Formulas.
 *
 * Siempre «equivalent»: vale cualquier forma que valga lo mismo. Con «exact» importa además cómo está escrita, para las
 * preguntas de simplificar, factorizar o racionalizar: ver FormulaShape. Lo que vale lo decide el servicio en los dos casos.
 */
trait Compared
{
    use Placed;

    private const array COMPARED_RULES = [...self::FIELD_RULES, 'criterion' => ['nullable', 'in:equivalent,exact'], 'complex' => ['boolean']];

    private const array COMPARED_MESSAGES = [...self::FIELD_MESSAGES, 'criterion.*' => 'Elige cómo se compara.'];

    private const array COMPARED = [...self::USUAL_FIELD, 'criterion' => 'equivalent', 'complex' => false];

    /**
     * Lo que se manda de más al servicio con números complejos. Sin ellos, nada: la petición es la de siempre.
     *
     * @param  array<string, mixed>  $secret
     * @return array<string, bool>
     */
    private static function onPlane(array $secret): array
    {
        return ($secret['complex'] ?? false) ? ['imaginary' => true] : [];
    }

    /**
     * ¿Está escrita en la forma que se pide?
     *
     * @param  array<string, mixed>  $secret
     * @param  list<string>  $more  letras que se agregan, como la C
     */
    private static function inForm(array $secret, string $given, string $expected, array $more = []): bool
    {
        if (($secret['criterion'] ?? '') !== 'exact') {
            return true;
        }
        $complex = $secret['complex'] ?? false;
        /** @var list<string> $letters */
        $letters = [...$secret['letters'], ...$more];
        try {
            return FormulaShape::of($given, $letters, [], $complex)->isLike(FormulaShape::of($expected, $letters, $secret['values'], $complex));
        } catch (FormulaError) {
            return false;
        }
    }

    /**
     * La respuesta en la forma que se pide, con sus números. El servicio la escribe a su manera: 2(x+1) lo vuelve 2x + 2.
     *
     * @param  array<string, mixed>  $secret
     */
    private static function shaped(array $secret): string
    {
        return ($secret['criterion'] ?? '') !== 'exact' ? $secret['answer']
            : ($secret['values'] === [] ? $secret['expected'] : FormulaShape::of($secret['expected'], $secret['letters'], $secret['values'], $secret['complex'] ?? false)->text());
    }

    /** @return list<string> */
    private static function otherForm(): array
    {
        return ['Vale lo mismo, pero no está escrita en la forma que pide la pregunta. Revisa si falta simplificar, factorizar u ordenar.'];
    }
}
