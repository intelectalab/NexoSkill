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
    public const array KINDS = ['single', 'tf', 'multi', 'match', 'drag_words', 'order', 'quantity', ...self::MATH];

    /** Traen un caso resuelto con números: con él se comprueba la respuesta antes de aceptarla. */
    public const array MATH = ['numeric', 'interval', 'value_set', 'matrix', 'symbolic', 'letter_formula', 'integral'];

    private const string VARIED = 'Si conviene, declara en «variables» de 1 a 4 letras con su rango y su paso (no uses e, i, j ni C): cada alumno recibe otros números. En el enunciado cada una va entre llaves, {a}, y {a*b} muestra el resultado ya calculado; dentro de una fórmula LaTeX se escribe \\var{a}. La respuesta se escribe en función de esas letras, sin llaves. En «rules» van las condiciones que descartan combinaciones imposibles, separadas por punto y coma, como a < b; a*d - b*c != 0. Sin números que cambien, «variables» va vacía y «rules» también.';

    private const string EXAMPLE = 'En «example» resuelve tú la pregunta aparte, paso a paso y con números: en «values», un valor permitido para cada variable, y en «answer», lo que escribiría un alumno con esos valores. No copies la fórmula: llega al resultado por tu cuenta. Si no coinciden, la pregunta se descarta.';

    private const array GUIDE = [
        'single' => 'single: opción múltiple. 4 opciones, una sola correcta. En «why» de cada opción equivocada, el error que lleva a elegirla.',
        'tf' => 'tf: verdadero o falso. «statement» es una afirmación completa, sin preguntar si es verdadera.',
        'multi' => 'multi: varias respuestas. 4 o 5 opciones, dos o más correctas. El enunciado dice que se marquen todas.',
        'match' => 'match: relacionar. De 3 a 5 parejas; cada elemento de la derecha corresponde a uno solo de la izquierda.',
        'drag_words' => 'drag_words: completar espacios. En «text», cada palabra que falta va entre corchetes: El agua hierve a [100] grados. De 2 a 4 espacios, y en «extras» 2 palabras que no completan ninguno.',
        'order' => 'order: ordenar. De 3 a 6 elementos en «items», ya en el orden correcto. Tiene que haber un solo orden posible.',
        'quantity' => 'quantity: problema con números que cambian con cada alumno. Declara de 1 a 4 variables de una letra (no uses e ni C) con su rango y su paso. En el enunciado cada dato va entre llaves con su unidad después: una viga de {L} m. En «formula» escribe cómo se calcula el resultado con esas letras y + - * / ^ ( ) sqrt sin cos tan exp ln pi, ya con las conversiones necesarias para que salga en «unit». No escribas el resultado: lo calcula el sistema. «unit» es una unidad del sistema internacional escrita como kN, m/s^2 o Ω, o vacía si no lleva. En «rules», condiciones separadas por punto y coma, como a < L; b != 0, o vacío.',
        'numeric' => 'numeric: un número exacto. «value» es el resultado, como 12, 3.5 o 3/4, y «tolerance» el margen permitido, o vacío. En «example», «values» va vacío y «answer» es solo el número.',
        'interval' => 'interval: la respuesta es un intervalo. «low» y «high» son sus extremos, o -inf e inf, y «with_low» y «with_high» dicen si se incluyen. «answer» se escribe como [2, 5) o (-inf, 3].',
        'value_set' => 'value_set: uno o varios valores, como las raíces de una ecuación. Van en «items», de 1 a 6, y pueden ser complejos, como -1 + 2i. «answer» los escribe separados por punto y coma.',
        'matrix' => 'matrix: el resultado es una matriz de hasta 6 por 6. En «operation», add, subtract, multiply, transpose o inverse si se calcula con las matrices de «given», que el alumno ve junto al enunciado: no las repitas en él. O bien own, con el resultado en «result». En los demás casos «result» va vacía. «answer» lleva cada fila separada por punto y coma, y sus números por comas: 1, 2; 3, 4.',
        'symbolic' => 'symbolic: la respuesta es una expresión con x u otra letra. Va en «expected», escrita como x^2 + 2*a*x, con + - * / ^ ( ) sqrt sin cos tan exp ln pi. «positive» es verdadero si las letras solo toman valores positivos. En «answer» quedan las letras que no son variables.',
        'letter_formula' => 'letter_formula: despejar o escribir una fórmula con los símbolos del problema, de 2 a 8 letras distintas. Va en «expected», con la misma escritura. «positive» es verdadero si son magnitudes positivas. «variables» suele ir vacía. En «answer», la misma fórmula obtenida por tu cuenta y escrita de otra forma.',
        'integral' => 'integral: una integral indefinida. «letter» es la letra respecto de la que se integra, «integrand» lo que se integra y «expected» la respuesta sin la constante. En el enunciado di solo que la calcule: la integral se muestra aparte.',
    ];

    /** @param list<string> $kinds */
    public static function guide(array $kinds): string
    {
        $math = array_intersect($kinds, self::MATH);

        return implode("\n", array_map(fn (string $k): string => '- '.self::GUIDE[$k], $kinds))
            .(array_diff($math, ['numeric']) === [] ? '' : "\n".self::VARIED).($math === [] ? '' : "\n".self::EXAMPLE);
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
        $number = ['type' => 'number'];
        $flag = ['type' => 'boolean'];
        $varied = ['variables' => $list(self::object(['name' => $text, 'from' => $number, 'to' => $number, 'step' => $number])), 'rules' => $text];
        $fields = match ($kind) {
            'tf' => ['statement' => $text, 'value' => ['type' => 'boolean']],
            'match' => ['stem' => $text, 'pairs' => $list(self::object(['left' => $text, 'right' => $text]))],
            'drag_words' => ['stem' => $text, 'text' => $text, 'extras' => $list($text)],
            'order' => ['stem' => $text, 'items' => $list($text)],
            'quantity' => ['stem' => $text, ...$varied, 'formula' => $text, 'unit' => $text],
            'numeric' => ['stem' => $text, 'value' => $text, 'tolerance' => $text],
            'interval' => ['stem' => $text, ...$varied, 'low' => $text, 'high' => $text, 'with_low' => $flag, 'with_high' => $flag],
            'value_set' => ['stem' => $text, ...$varied, 'items' => $list($text)],
            'matrix' => ['stem' => $text, ...$varied, 'operation' => ['type' => 'string', 'enum' => ['own', 'add', 'subtract', 'multiply', 'transpose', 'inverse']], 'given' => $list($list($list($text))), 'result' => $list($list($text))],
            'symbolic', 'letter_formula' => ['stem' => $text, ...$varied, 'expected' => $text, 'positive' => $flag],
            'integral' => ['stem' => $text, ...$varied, 'letter' => $text, 'integrand' => $text, 'expected' => $text],
            default => ['stem' => $text, 'options' => $list(self::object(['text' => $text, 'correct' => ['type' => 'boolean'], 'why' => $text]))],
        };

        return self::object(['kind' => ['type' => 'string', 'const' => $kind], ...$fields, 'explanation' => $text,
            // Al final: resolver el caso después de escribir la respuesta la pone a prueba
            ...(in_array($kind, self::MATH, true) ? ['example' => self::object(['values' => $list(self::object(['name' => $text, 'value' => $number])), 'answer' => $text])] : [])]);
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
        $varied = fn (): array => ['variables' => array_map(fn (array $v): array => ['name' => $text($v['name'] ?? null), 'from' => $v['from'] ?? null, 'to' => $v['to'] ?? null, 'step' => $v['step'] ?? null], $rows('variables')), 'rules' => $text($q['rules'] ?? null)];
        $cells = fn (mixed $matrix): array => array_map(fn (mixed $row): array => array_values(array_map($text, is_array($row) ? $row : [])), array_values(is_array($matrix) ? $matrix : []));
        $content = match ($kind) {
            'tf' => ['statements' => [['text' => $text($q['statement'] ?? null), 'value' => (bool) ($q['value'] ?? false)]]],
            'match' => ['pairs' => array_map(fn (array $p): array => ['left' => $text($p['left'] ?? null), 'right' => $text($p['right'] ?? null)], $rows('pairs'))],
            'drag_words' => ['text' => $text($q['text'] ?? null), 'distractors' => array_values(array_filter($texts('extras'), fn (string $t): bool => $t !== ''))],
            'order' => ['items' => $texts('items')],
            'numeric' => ['value' => $text($q['value'] ?? null), 'tolerance' => $text($q['tolerance'] ?? null)],
            'interval' => [...$varied(), 'low' => $text($q['low'] ?? null), 'high' => $text($q['high'] ?? null), 'with_low' => (bool) ($q['with_low'] ?? false), 'with_high' => (bool) ($q['with_high'] ?? false)],
            'value_set' => [...$varied(), 'items' => $items = $texts('items'), 'repeats' => count($items) !== count(array_unique($items))],
            'matrix' => [...$varied(), 'operation' => $text($q['operation'] ?? null), 'given' => array_map(fn (array $m): array => ['cells' => $cells($m)], $rows('given')), 'result' => $cells($q['result'] ?? null)],
            'symbolic', 'letter_formula' => [...$varied(), 'expected' => $text($q['expected'] ?? null), 'positive' => (bool) ($q['positive'] ?? false)],
            'integral' => [...$varied(), 'letter' => $text($q['letter'] ?? null), 'integrand' => $text($q['integrand'] ?? null), 'expected' => $text($q['expected'] ?? null)],
            'quantity' => [...$varied(), 'formula' => $text($q['formula'] ?? null), 'unit' => $text($q['unit'] ?? null), 'others' => [], 'tolerance' => 1],
            default => ['options' => array_map(fn (array $o): array => ['text' => $text($o['text'] ?? null), 'correct' => (bool) ($o['correct'] ?? false), 'feedback' => $text($o['why'] ?? null)], $rows('options'))],
        };

        $example = is_array($q['example'] ?? null) ? $q['example'] : [];
        $values = array_values(array_filter(is_array($example['values'] ?? null) ? $example['values'] : [], is_array(...)));

        return ['kind' => $kind, 'stem' => $kind === 'tf' ? '¿Verdadero o falso?' : $text($q['stem'] ?? null), 'hint' => '', 'explanation' => $text($q['explanation'] ?? null), 'content' => $content,
            ...(in_array($kind, self::MATH, true) ? ['example' => ['values' => array_map(fn (array $v): array => ['name' => $text($v['name'] ?? null), 'value' => $v['value'] ?? null], $values), 'answer' => $text($example['answer'] ?? null)]] : [])];
    }
}
