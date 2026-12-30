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
    public const array KINDS = ['single', 'tf', 'multi', 'match', 'drag_words', 'order', 'quantity', ...self::GAMES, ...self::MATH];

    /** Para explorar y jugar. El docente lee cada respuesta antes de guardarlas. */
    public const array GAMES = ['memory_pairs', 'recall_cards', 'crossword', 'timeline', 'build_chart'];

    /** Traen un caso resuelto con números: con él se comprueba la respuesta antes de aceptarla. */
    public const array MATH = ['numeric', 'interval', 'value_set', 'matrix', 'symbolic', 'letter_formula', 'integral', 'multi_stage', 'split_quantity', 'time_function', 'satisfies', 'tangent'];

    /** Los de esa lista que no cambian de números. */
    private const array FIXED = ['numeric', 'satisfies', 'tangent'];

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
        'multi_stage' => 'multi_stage: un problema por etapas, de 2 a 5 en «stages». El enunciado cuenta la situación y cada etapa pide un resultado en «text». Su «formula» usa las variables y los resultados anteriores como r1, r2, y sale en «unit», del sistema internacional o vacía. No escribas los resultados. En «answer» van los de todas las etapas, en orden, en su unidad y separados por punto y coma: solo los números.',
        'split_quantity' => 'split_quantity: un número y su unidad, que valen la mitad cada uno. «formula» calcula el resultado en «unit», «others» trae de 2 a 4 unidades equivocadas y «decimals» dice a cuántos decimales se redondea. «answer» es solo el número, ya redondeado.',
        'time_function' => 'time_function: escribir f(t) de algo que pasa de un valor a otro cada vez más lento, como un condensador que se carga. «name» es la letra de la función, «unit» su unidad, «start» el valor al inicio, «end» al que llega y «tau» la constante de tiempo en segundos. «answer» es la función, como 12 - 12*e^(-t/2).',
        'satisfies' => 'satisfies: una función que cumple una ecuación diferencial. «function» es su letra, «letters» sus variables, como x, «equation» la ecuación escrita como y\' - 3*y = 0, «conditions» las iniciales, como y(0) = 1, o vacía, «constants» las letras de las constantes que quedan libres, o vacía, y «expected» una respuesta. «answer» es la solución obtenida por tu cuenta. «values» va vacío.',
        'tangent' => 'tangent: mover un punto por una curva hasta donde tiene la pendiente pedida. «curve» se escribe con x, como x^3/3 - x; «size» es 5 o 10, hasta dónde llegan los ejes; «slope», la pendiente, de -20 a 20. La curva la tiene en uno o dos puntos dentro del cuadro. El enunciado dice la pendiente, no dónde. «answer» es el valor de x de uno de esos puntos. «values» va vacío.',
        'memory_pairs' => 'memory_pairs: memoria. De 4 a 8 parejas de textos cortos, de 80 letras como máximo; cada «b» corresponde a un solo «a», y ninguno se repite.',
        'recall_cards' => 'recall_cards: tarjetas de repaso. De 5 a 10; «front» pregunta algo corto y «back» lo responde en una oración.',
        'crossword' => 'crossword: crucigrama. De 5 a 8 palabras de 3 a 12 letras, sin espacios ni números, que compartan letras entre sí. «clue» es la pista, y no contiene la palabra.',
        'timeline' => 'timeline: línea del tiempo. De 3 a 6 hechos con su año, que tiene que ser seguro y conocido; antes de Cristo va con menos. «from» y «to» son los años en que empieza y termina la línea, con holgura, y «margin» cuántos años de diferencia se aceptan, menos de la quinta parte de la línea.',
        'build_chart' => 'build_chart: armar un gráfico de barras. El enunciado da todos los datos. De 3 a 6 barras; «max» es el final de la escala, «step» de cuánto en cuánto sube, y cada «value» es un múltiplo de «step» que no pasa de «max». «unit» es la unidad, o vacía.',
    ];

    /** @param list<string> $kinds */
    public static function guide(array $kinds): string
    {
        $math = array_intersect($kinds, self::MATH);

        return implode("\n", array_map(fn (string $k): string => '- '.self::GUIDE[$k], $kinds))
            .(array_diff($math, self::FIXED) === [] ? '' : "\n".self::VARIED).($math === [] ? '' : "\n".self::EXAMPLE);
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
            'multi_stage' => ['stem' => $text, ...$varied, 'stages' => $list(self::object(['text' => $text, 'formula' => $text, 'unit' => $text]))],
            'split_quantity' => ['stem' => $text, ...$varied, 'formula' => $text, 'unit' => $text, 'others' => $list($text), 'decimals' => ['type' => 'integer']],
            'time_function' => ['stem' => $text, ...$varied, 'name' => $text, 'unit' => $text, 'start' => $text, 'end' => $text, 'tau' => $text],
            'satisfies' => ['stem' => $text, 'function' => $text, 'letters' => $list($text), 'equation' => $text, 'conditions' => $list($text), 'constants' => $list($text), 'expected' => $text],
            'tangent' => ['stem' => $text, 'curve' => $text, 'size' => ['type' => 'integer', 'enum' => [5, 10]], 'slope' => $number],
            'memory_pairs' => ['stem' => $text, 'pairs' => $list(self::object(['a' => $text, 'b' => $text]))],
            'recall_cards' => ['stem' => $text, 'cards' => $list(self::object(['front' => $text, 'back' => $text]))],
            'crossword' => ['stem' => $text, 'words' => $list(self::object(['answer' => $text, 'clue' => $text]))],
            'timeline' => ['stem' => $text, 'events' => $list(self::object(['text' => $text, 'year' => ['type' => 'integer']])), 'from' => ['type' => 'integer'], 'to' => ['type' => 'integer'], 'margin' => ['type' => 'integer']],
            'build_chart' => ['stem' => $text, 'bars' => $list(self::object(['label' => $text, 'value' => $number])), 'max' => $number, 'step' => $number, 'unit' => $text],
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
            'multi_stage' => [...$varied(), 'stages' => array_map(fn (array $s): array => ['text' => $text($s['text'] ?? null), 'formula' => $text($s['formula'] ?? null), 'unit' => $text($s['unit'] ?? null), 'others' => [], 'tolerance' => 1], $rows('stages'))],
            'split_quantity' => [...$varied(), 'formula' => $text($q['formula'] ?? null), 'unit' => $text($q['unit'] ?? null), 'others' => array_values(array_diff($texts('others'), [''])), 'decimals' => $q['decimals'] ?? null],
            'time_function' => [...$varied(), 'ask' => 'both', 'name' => $text($q['name'] ?? null), 'unit' => $text($q['unit'] ?? null), 'start' => $text($q['start'] ?? null), 'end' => $text($q['end'] ?? null), 'tau' => $text($q['tau'] ?? null)],
            'satisfies' => ['function' => $text($q['function'] ?? null), 'letters' => $texts('letters'), 'equation' => $text($q['equation'] ?? null), 'conditions' => $texts('conditions'), 'constants' => $texts('constants'), 'expected' => $text($q['expected'] ?? null)],
            'tangent' => ['curve' => $text($q['curve'] ?? null), 'size' => $q['size'] ?? null, 'slope' => $q['slope'] ?? null, 'margin' => 0.25, 'show_slope' => false],
            'memory_pairs' => ['pairs' => array_map(fn (array $p): array => ['a' => $text($p['a'] ?? null), 'b' => $text($p['b'] ?? null)], $rows('pairs'))],
            'recall_cards' => ['cards' => array_map(fn (array $c): array => ['front' => $text($c['front'] ?? null), 'back' => $text($c['back'] ?? null)], $rows('cards'))],
            'crossword' => ['words' => array_map(fn (array $w): array => ['answer' => $text($w['answer'] ?? null), 'clue' => $text($w['clue'] ?? null)], $rows('words'))],
            'timeline' => ['events' => array_map(fn (array $e): array => ['text' => $text($e['text'] ?? null), 'year' => $e['year'] ?? null], $rows('events')), 'from' => $q['from'] ?? null, 'to' => $q['to'] ?? null, 'margin' => $q['margin'] ?? null],
            'build_chart' => ['bars' => array_map(fn (array $b): array => ['label' => $text($b['label'] ?? null), 'value' => $b['value'] ?? null], $rows('bars')), 'max' => $q['max'] ?? null, 'step' => $q['step'] ?? null, 'unit' => $text($q['unit'] ?? null)],
            'quantity' => [...$varied(), 'formula' => $text($q['formula'] ?? null), 'unit' => $text($q['unit'] ?? null), 'others' => [], 'tolerance' => 1],
            default => ['options' => array_map(fn (array $o): array => ['text' => $text($o['text'] ?? null), 'correct' => (bool) ($o['correct'] ?? false), 'feedback' => $text($o['why'] ?? null)], $rows('options'))],
        };

        $example = is_array($q['example'] ?? null) ? $q['example'] : [];
        $values = array_values(array_filter(is_array($example['values'] ?? null) ? $example['values'] : [], is_array(...)));

        return ['kind' => $kind, 'stem' => $kind === 'tf' ? '¿Verdadero o falso?' : $text($q['stem'] ?? null), 'hint' => '', 'explanation' => $text($q['explanation'] ?? null), 'content' => $content,
            ...(in_array($kind, self::MATH, true) ? ['example' => ['values' => array_map(fn (array $v): array => ['name' => $text($v['name'] ?? null), 'value' => $v['value'] ?? null], $values), 'answer' => $text($example['answer'] ?? null)]] : [])];
    }
}
