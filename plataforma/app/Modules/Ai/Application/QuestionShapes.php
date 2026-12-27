<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Questions\Application\Contracts\WrittenQuestions;

/**
 * Los tipos que la IA puede escribir: con qué forma los entrega y cómo se vuelven una pregunta de NexoSkill.
 * El resultado de un problema con números no lo escribe la IA: lo calcula el sistema con su fórmula.
 *
 * @phpstan-import-type Written from WrittenQuestions
 */
final class QuestionShapes
{
    public const array KINDS = ['single', 'tf', 'multi', 'match', 'drag_words', 'order', 'quantity'];

    private const array GUIDE = [
        'single' => 'single: opción múltiple. 4 opciones, una sola correcta. En «why» de cada opción equivocada, el error que lleva a elegirla.',
        'tf' => 'tf: verdadero o falso. «statement» es una afirmación completa, sin preguntar si es verdadera.',
        'multi' => 'multi: varias respuestas. 4 o 5 opciones, dos o más correctas. El enunciado dice que se marquen todas.',
        'match' => 'match: relacionar. De 3 a 5 parejas; cada elemento de la derecha corresponde a uno solo de la izquierda.',
        'drag_words' => 'drag_words: completar espacios. En «text», cada palabra que falta va entre corchetes: El agua hierve a [100] grados. De 2 a 4 espacios, y en «extras» 2 palabras que no completan ninguno.',
        'order' => 'order: ordenar. De 3 a 6 elementos en «items», ya en el orden correcto. Tiene que haber un solo orden posible.',
        'quantity' => 'quantity: problema con números que cambian con cada alumno. Declara de 1 a 4 variables de una letra (no uses e ni C) con su rango y su paso. En el enunciado cada dato va entre llaves con su unidad después: una viga de {L} m. En «formula» escribe cómo se calcula el resultado con esas letras y + - * / ^ ( ) sqrt sin cos tan exp ln pi, ya con las conversiones necesarias para que salga en «unit». No escribas el resultado: lo calcula el sistema. «unit» es una unidad del sistema internacional escrita como kN, m/s^2 o Ω, o vacía si no lleva. En «rules», condiciones separadas por punto y coma, como a < L; b != 0, o vacío.',
    ];

    /** @param list<string> $kinds */
    public static function guide(array $kinds): string
    {
        return implode("\n", array_map(fn (string $k): string => '- '.self::GUIDE[$k], $kinds));
    }

    /**
     * @param  list<string>  $kinds
     * @return array<string, mixed>
     */
    public static function schema(array $kinds): array
    {
        return self::object(['questions' => self::list($kinds)]);
    }

    /**
     * @param  list<string>  $kinds
     * @return array<string, mixed>
     */
    public static function list(array $kinds): array
    {
        return ['type' => 'array', 'items' => ['anyOf' => array_map(self::shape(...), $kinds)]];
    }

    /** @return array<string, mixed> */
    private static function shape(string $kind): array
    {
        $text = ['type' => 'string'];
        $list = fn (array $of): array => ['type' => 'array', 'items' => $of];
        $fields = match ($kind) {
            'tf' => ['statement' => $text, 'value' => ['type' => 'boolean']],
            'match' => ['stem' => $text, 'pairs' => $list(self::object(['left' => $text, 'right' => $text]))],
            'drag_words' => ['stem' => $text, 'text' => $text, 'extras' => $list($text)],
            'order' => ['stem' => $text, 'items' => $list($text)],
            'quantity' => ['stem' => $text, 'variables' => $list(self::object(['name' => $text, 'from' => ['type' => 'number'], 'to' => ['type' => 'number'], 'step' => ['type' => 'number']])), 'rules' => $text, 'formula' => $text, 'unit' => $text],
            default => ['stem' => $text, 'options' => $list(self::object(['text' => $text, 'correct' => ['type' => 'boolean'], 'why' => $text]))],
        };

        return self::object(['kind' => ['type' => 'string', 'const' => $kind], ...$fields, 'explanation' => $text]);
    }

    /**
     * @param  array<string, mixed>  $fields
     * @return array<string, mixed>
     */
    public static function object(array $fields): array
    {
        return ['type' => 'object', 'properties' => $fields, 'required' => array_keys($fields), 'additionalProperties' => false];
    }

    /**
     * Lo que no se pidió no entra. Lo demás lo comprueba el banco, como a cualquier pregunta.
     *
     * @param  array<array-key, mixed>  $data
     * @param  list<string>  $kinds
     * @return list<Written>
     */
    public static function read(array $data, array $kinds, int $most): array
    {
        return array_map(self::question(...), self::raw($data, $kinds, $most));
    }

    /**
     * Las mismas, como las escribió la IA: así se corrigen.
     *
     * @param  array<array-key, mixed>  $data
     * @param  list<string>  $kinds
     * @return list<array<array-key, mixed>>
     */
    public static function raw(array $data, array $kinds, int $most): array
    {
        $asked = array_filter(is_array($data['questions'] ?? null) ? $data['questions'] : [], fn (mixed $q): bool => is_array($q) && in_array($q['kind'] ?? null, $kinds, true));

        return array_slice(array_values($asked), 0, $most);
    }

    /**
     * @param  array<array-key, mixed>  $q
     * @return Written
     */
    private static function question(array $q): array
    {
        $text = fn (mixed $v): string => is_string($v) ? trim($v) : '';
        $rows = fn (string $field): array => array_values(array_filter(is_array($q[$field] ?? null) ? $q[$field] : [], is_array(...)));
        $texts = fn (string $field): array => array_values(array_map($text, is_array($q[$field] ?? null) ? $q[$field] : []));
        $kind = (string) $q['kind'];
        $content = match ($kind) {
            'tf' => ['statements' => [['text' => $text($q['statement'] ?? null), 'value' => (bool) ($q['value'] ?? false)]]],
            'match' => ['pairs' => array_map(fn (array $p): array => ['left' => $text($p['left'] ?? null), 'right' => $text($p['right'] ?? null)], $rows('pairs'))],
            'drag_words' => ['text' => $text($q['text'] ?? null), 'distractors' => array_values(array_filter($texts('extras'), fn (string $t): bool => $t !== ''))],
            'order' => ['items' => $texts('items')],
            'quantity' => ['variables' => array_map(fn (array $v): array => ['name' => $text($v['name'] ?? null), 'from' => $v['from'] ?? null, 'to' => $v['to'] ?? null, 'step' => $v['step'] ?? null], $rows('variables')),
                'rules' => $text($q['rules'] ?? null), 'formula' => $text($q['formula'] ?? null), 'unit' => $text($q['unit'] ?? null), 'others' => [], 'tolerance' => 1],
            default => ['options' => array_map(fn (array $o): array => ['text' => $text($o['text'] ?? null), 'correct' => (bool) ($o['correct'] ?? false), 'feedback' => $text($o['why'] ?? null)], $rows('options'))],
        };

        return ['kind' => $kind, 'stem' => $kind === 'tf' ? '¿Verdadero o falso?' : $text($q['stem'] ?? null), 'hint' => '', 'explanation' => $text($q['explanation'] ?? null), 'content' => $content];
    }
}
