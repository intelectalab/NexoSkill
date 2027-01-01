<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\IntervalText;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\OptionOrder;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use Illuminate\Validation\ValidationException;
use OpenSpout\Common\Entity\Cell\StringCell;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;

/** Lee preguntas de un Excel (.xlsx) o un CSV, una por fila, y arma la plantilla. */
final class QuestionSheet
{
    /** Título de cada columna. Al leer se aceptan sin tildes ni mayúsculas, y en cualquier orden. */
    private const array COLUMNS = [
        'kind' => 'Tipo', 'unit' => 'Materia', 'topic' => 'Tema', 'level' => 'Nivel', 'stem' => 'Enunciado',
        'option_a' => 'Opción A', 'option_b' => 'Opción B', 'option_c' => 'Opción C', 'option_d' => 'Opción D', 'option_e' => 'Opción E', 'option_f' => 'Opción F',
        'correct' => 'Correcta',
        'feedback_a' => 'Retroalimentación A', 'feedback_b' => 'Retroalimentación B', 'feedback_c' => 'Retroalimentación C', 'feedback_d' => 'Retroalimentación D', 'feedback_e' => 'Retroalimentación E', 'feedback_f' => 'Retroalimentación F',
        'hint' => 'Pista', 'explanation' => 'Retroalimentación', 'image' => 'Imagen', 'variables' => 'Variables', 'formula' => 'Fórmula', 'tolerance' => 'Tolerancia',
        'rules' => 'Reglas', 'measure' => 'Unidad',
    ];

    private const array REQUIRED = ['kind', 'topic', 'stem'];

    /** Cómo se puede escribir cada tipo, ya sin tildes ni mayúsculas. El primero es el de la plantilla. */
    private const array KINDS = [
        'single' => ['Opción múltiple', 'Opción única', 'single'],
        'multi' => ['Varias respuestas', 'Respuesta múltiple', 'multi'],
        'tf' => ['Verdadero o falso', 'VF', 'tf'],
        'drag_words' => ['Completar el texto', 'Completar', 'drag_words'],
        'order' => ['Ordenar', 'order'],
        'match' => ['Relacionar', 'Emparejar', 'match'],
        'numeric' => ['Número', 'Numérica', 'numeric'],
        'short_text' => ['Respuesta corta', 'short_text'],
        'essay' => ['Respuesta larga', 'Ensayo', 'essay'],
        'quantity' => ['Número con variables', 'parametric_num'],
        'value_set' => ['Conjunto de valores', 'value_set'],
        'interval' => ['Intervalo', 'interval'],
        'symbolic' => ['Expresión', 'symbolic'],
        'multi_stage' => ['Por etapas', 'Problema por etapas', 'multi_stage'],
    ];

    /** Una de cada tipo. Las celdas van en el orden de COLUMNS. */
    private const array SAMPLES = [
        ['kind' => 'Opción múltiple', 'level' => '2', 'stem' => 'Un triángulo tiene base 10 cm y altura 6 cm. ¿Cuál es su área?', 'topic' => 'Geometría plana', 'unit' => 'Matemática',
            'option_a' => '60 cm²', 'option_b' => '30 cm²', 'option_c' => '16 cm²', 'correct' => 'B', 'feedback_a' => 'Faltó dividir entre 2.', 'hint' => 'Es la mitad de un rectángulo.', 'explanation' => '(10 × 6) / 2 = 30 cm².'],
        ['kind' => 'Varias respuestas', 'level' => '1', 'stem' => 'Marca todos los números primos.', 'topic' => 'Números primos', 'unit' => 'Matemática',
            'option_a' => '2', 'option_b' => '9', 'option_c' => '11', 'option_d' => '15', 'correct' => 'A, C', 'explanation' => '2 y 11 solo se dividen entre 1 y ellos mismos.'],
        ['kind' => 'Verdadero o falso', 'level' => '1', 'stem' => 'La Luna tiene luz propia.', 'topic' => 'El sistema solar', 'unit' => 'Ciencias', 'correct' => 'F', 'explanation' => 'Refleja la luz del Sol.'],
        ['kind' => 'Completar el texto', 'level' => '1', 'stem' => 'El corazón tiene [cuatro] cavidades: dos aurículas y dos [ventrículos].', 'topic' => 'El corazón', 'unit' => 'Ciencias', 'option_a' => 'arterias', 'explanation' => 'Dos aurículas y dos ventrículos.'],
        ['kind' => 'Ordenar', 'level' => '2', 'stem' => 'Ordena los pasos para resolver 3x + 4 = 19.', 'topic' => 'Ecuaciones', 'unit' => 'Matemática', 'option_a' => 'Restar 4 a ambos lados', 'option_b' => 'Dividir entre 3', 'option_c' => 'Obtener x = 5', 'explanation' => '3x = 15, luego x = 5.'],
        ['kind' => 'Relacionar', 'level' => '1', 'stem' => 'Relaciona cada magnitud con su unidad.', 'topic' => 'Unidades', 'unit' => 'Física', 'option_a' => 'Fuerza => newton', 'option_b' => 'Energía => joule', 'explanation' => 'Fuerza en newton, energía en joule.'],
        ['kind' => 'Número', 'level' => '2', 'stem' => 'Un móvil va a 24 m/s durante 5 s. ¿Cuántos metros recorre?', 'topic' => 'Movimiento', 'unit' => 'Física', 'correct' => '120', 'tolerance' => '0.5', 'explanation' => '24 × 5 = 120.'],
        ['kind' => 'Respuesta corta', 'level' => '1', 'stem' => '¿Cómo se llama el proceso con el que las plantas hacen su alimento?', 'topic' => 'Las plantas', 'unit' => 'Ciencias', 'correct' => 'fotosíntesis | la fotosíntesis', 'explanation' => 'Usan la luz del Sol.'],
        ['kind' => 'Respuesta larga', 'level' => '3', 'stem' => '¿Por qué conviene ahorrar agua? Da dos razones.', 'topic' => 'El agua', 'unit' => 'Ciencias', 'explanation' => 'El agua dulce es poca y potabilizarla cuesta.'],
        ['kind' => 'Número con variables', 'level' => '2', 'stem' => 'Calcula el {a} % de {b}.', 'topic' => 'Porcentajes', 'unit' => 'Matemática', 'variables' => 'a=10|20|25; b=100..400/50', 'formula' => 'a*b/100', 'explanation' => '{a} × {b} / 100 = {ans}.'],
        ['kind' => 'Número con variables', 'level' => '2', 'stem' => 'Un auto recorre {d} km en {t} horas. ¿A qué velocidad va?', 'topic' => 'Velocidad', 'unit' => 'Física', 'variables' => 'd=60..240/30; t=2..5', 'formula' => 'd/t', 'rules' => 'd > 40*t', 'measure' => 'km/h', 'explanation' => '{d} / {t} = {ans} km/h.'],
        ['kind' => 'Conjunto de valores', 'level' => '3', 'stem' => 'Halla las raíces de x^2 - {a+b}x + {a*b} = 0.', 'topic' => 'Ecuaciones', 'unit' => 'Matemática', 'correct' => 'a | b', 'variables' => 'a=1..4; b=2..9', 'rules' => 'a < b', 'explanation' => 'Se factoriza: (x - {a})(x - {b}) = 0.'],
        ['kind' => 'Intervalo', 'level' => '3', 'stem' => '¿Para qué valores de x se cumple 2 <= x < 5?', 'topic' => 'Inecuaciones', 'unit' => 'Matemática', 'correct' => '[2, 5)', 'explanation' => 'El 2 se incluye y el 5 no.'],
        ['kind' => 'Expresión', 'level' => '3', 'stem' => 'Desarrolla (x + {a})^2.', 'topic' => 'Productos notables', 'unit' => 'Matemática', 'variables' => 'a=2..9', 'formula' => 'x^2 + 2*a*x + a^2', 'explanation' => 'El cuadrado del primero, el doble del producto y el cuadrado del segundo.'],
        ['kind' => 'Por etapas', 'level' => '3', 'stem' => 'Compras {n} cuadernos a 5 cada uno y pagas con 100. | ¿Cuánto cuestan? | ¿Cuánto te dan de vuelto?', 'topic' => 'Problemas de dos pasos', 'unit' => 'Matemática', 'variables' => 'n=3..12', 'formula' => '5*n | 100 - r1', 'explanation' => 'r1 es el resultado de la primera etapa.'],
    ];

    /** @return list<string> los tipos que caben en una fila */
    public static function kinds(): array
    {
        return array_keys(self::KINDS);
    }

    /** Como se escribe en la columna «Tipo». */
    public static function nameOf(string $kind): string
    {
        return self::KINDS[$kind][0];
    }

    /** Un ejemplo de cada tipo o, si se dice uno, solo los suyos. */
    public static function template(string $path, ?string $kind = null): void
    {
        self::write($path, $kind === null ? self::SAMPLES : array_filter(self::SAMPLES, fn (array $row): bool => $row['kind'] === self::KINDS[$kind][0]));
    }

    /** @param iterable<array<string, string>> $rows por columna */
    public static function write(string $path, iterable $rows): void
    {
        // Como texto: Excel ejecutaría una celda que empieza con «=»
        $row = fn (array $cells): Row => new Row(array_map(fn (string $text): StringCell => new StringCell($text), array_values($cells)));
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow($row(self::COLUMNS));
        foreach ($rows as $one) {
            $writer->addRow($row(array_map(fn (string $field): string => $one[$field] ?? '', array_keys(self::COLUMNS))));
        }
        $writer->close();
    }

    /**
     * Una pregunta del banco como fila. Null: no cabe entera en una hoja.
     *
     * @param  array{kind: string, stem: string, hint: string, explanation: string, content: array<string, mixed>}  $question
     * @param  non-empty-list<string>  $path
     * @return array<string, string>|null
     */
    public static function row(array $question, array $path, ?int $level): ?array
    {
        ['kind' => $kind, 'content' => $content] = $question;
        /** @param list<string> $texts */
        $options = fn (array $texts): array => count($texts) > 6 ? ['over' => ''] : array_combine(array_map(fn (int $i): string => 'option_'.chr(97 + $i), array_keys($texts)), $texts);
        $varied = fn (): array => ['variables' => implode('; ', array_map(fn (array $v): string => "{$v['name']}=".self::plainNumber($v['from']).'..'.self::plainNumber($v['to']).'/'.self::plainNumber($v['step']), $content['variables'])), 'rules' => $content['rules']];
        $margin = fn (mixed $tolerance): string => (float) $tolerance === 0.0 ? '' : self::plainNumber((float) $tolerance).'%';
        $own = match ($kind) {
            'single', 'multi' => [...$options(array_column($content['options'], 'text')), 'correct' => implode(', ', array_map(fn (int $i): string => chr(65 + $i), array_keys(array_filter($content['options'], fn (array $o): bool => $o['correct'])))),
                ...(count($content['options']) > 6 ? [] : array_combine(array_map(fn (int|string $i): string => 'feedback_'.chr(97 + (int) $i), array_keys($content['options'])), array_column($content['options'], 'feedback')))],
            'tf' => ['stem' => $content['statements'][0]['text'], 'correct' => $content['statements'][0]['value'] ? 'V' : 'F', 'feedback_a' => $content['statements'][0]['feedback']],
            'drag_words' => ['stem' => $content['text'], ...$options($content['distractors'])],
            'order' => $options($content['items']),
            'match' => $options([...array_map(fn (array $p): string => "{$p['left']} => {$p['right']}", $content['pairs']), ...array_map(fn (string $e): string => "=> $e", $content['extras'])]),
            'numeric' => ['correct' => $content['value'], 'tolerance' => $content['tolerance']],
            'short_text' => ['correct' => implode(' | ', $content['accepted'])],
            'essay' => ['correct' => (string) ($content['model_answer'] ?? '')],
            'quantity' => [...$varied(), 'formula' => $content['formula'], 'measure' => $content['unit'], 'tolerance' => $margin($content['tolerance'])],
            'value_set' => [...$varied(), 'correct' => implode(' | ', $content['items'])],
            'interval' => [...$varied(), 'correct' => ($content['with_low'] ? '[' : '(')."{$content['low']}; {$content['high']}".($content['with_high'] ? ']' : ')')],
            'symbolic' => [...$varied(), 'formula' => $content['expected']],
            'multi_stage' => [...$varied(), 'stem' => implode(' | ', [$question['stem'], ...array_column($content['stages'], 'text')]), 'formula' => implode(' | ', array_column($content['stages'], 'formula')),
                'measure' => trim(implode(' | ', array_column($content['stages'], 'unit')), ' |') === '' ? '' : implode(' | ', array_column($content['stages'], 'unit')), 'tolerance' => $margin($content['stages'][0]['tolerance'])],
            default => null,
        };
        if ($own === null || isset($own['over'])) {
            return null;
        }
        $row = ['kind' => self::KINDS[$kind][0], 'topic' => end($path), 'unit' => implode(' › ', array_slice($path, 0, -1)), 'level' => (string) $level, 'stem' => $question['stem'], 'hint' => $question['hint'], 'explanation' => $question['explanation'], ...$own];
        // Lo que esta hoja no sabe decir se nota al leerla de nuevo: entonces no va, y se avisa
        $again = self::found(1, $row)->data;
        if ($again === null || (! in_array($kind, ['tf', 'drag_words'], true) && $again['stem'] !== $question['stem']) || $again['explanation'] !== $question['explanation']) {
            return null;
        }
        if ($kind === 'essay') {
            return $row;
        }
        try {
            $built = KindCatalog::get($kind)->build($again['content'], new Ids(1));
        } catch (ValidationException) {
            return null;
        }

        $back = KindCatalog::get($kind)->form($built->prompt, $built->secret, $built->feedback);
        if ($kind === 'value_set' && ! self::twice($content['items'])) {
            // En una lista sin repetidos, esa casilla no cambia cuáles son los valores
            unset($back['repeats'], $content['repeats']);
        }

        return $back == $content ? $row : null;
    }

    /** @param list<string> $items */
    private static function twice(array $items): bool
    {
        return count($items) !== count(array_unique($items));
    }

    private static function plainNumber(float|int|string $number): string
    {
        return rtrim(rtrim(number_format((float) $number, 6, '.', ''), '0'), '.');
    }

    /**
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function read(string $path, string $extension): array
    {
        $columns = null;
        $found = [];
        foreach (SheetReader::rows($path, $extension) as $number => $cells) {
            if ($columns === null) {
                $columns = self::columns($cells);

                continue;
            }
            $row = [];
            foreach ($columns as $index => $field) {
                $row[$field] = $cells[$index] ?? '';
            }
            $found[] = self::found($number, $row);
            if (count($found) > ImportQuestions::MAX) {
                break;
            }
        }

        return $found;
    }

    /** @param array<string, string> $row */
    private static function found(int $number, array $row): Found
    {
        $get = fn (string $field): string => $row[$field] ?? '';
        $name = Found::nameOf($get('stem'));
        $before = implode("\n", array_filter($row, fn (string $cell): bool => $cell !== ''));
        $level = null;
        $notes = [];
        try {
            if ($get('level') !== '') {
                $level = preg_match('/^[1-5]$/', $get('level')) === 1 ? (int) $get('level') : throw new NotConverted('El nivel va del 1 al 5.');
            }
            $kind = self::kind($get('kind'));
            [$stem, $content] = [$get('stem'), []];
            if ($kind === 'multi_stage') {
                [$stem, $row['stem']] = self::stages($stem, $get('formula'));
            }
            $content = self::content($kind, $row, $notes);
            self::possible($number, $content, $get('rules'), $notes);
            if ($get('image') !== '') {
                $notes[] = "Lleva la imagen «{$get('image')}», que no se trae. Agrégala o cambia la pregunta.";
            }
            $explanation = $get('explanation');
            if ($explanation === '' && $kind !== 'essay') {
                $notes[] = QuestionText::NO_REASON;
            }
            if ($kind === 'quantity') {
                $explanation = str_replace('{ans}', '{'.$get('formula').'}', $explanation);
            }

            return new Found($number, $name, $get('topic'), $get('unit'), $level, [
                'kind' => $kind,
                'stem' => match ($kind) {
                    'tf' => '¿Verdadero o falso?', 'drag_words' => 'Completa el texto.', default => FormulaText::normal($stem)
                },
                'hint' => $get('hint'), 'explanation' => $explanation, 'content' => $content,
            ], $notes, before: mb_substr($before, 0, 600), kept: str_contains($before, '\\(') || str_contains($before, '$$') ? ['FORMULA'] : [],
                // Una materia con varias categorías una dentro de otra, como la escribe la exportación
                path: str_contains($get('unit'), ' › ') ? [...explode(' › ', $get('unit')), $get('topic')] : []);
        } catch (NotConverted $e) {
            return new Found($number, $name, $get('topic'), $get('unit'), $level, error: $e->getMessage(), before: mb_substr($before, 0, 4000));
        }
    }

    private static function kind(string $text): string
    {
        foreach (self::KINDS as $kind => $names) {
            if (in_array(SheetReader::plain($text), array_map(SheetReader::plain(...), $names), true)) {
                return $kind;
            }
        }
        throw new NotConverted($text === '' ? 'Falta el tipo.' : "No conocemos el tipo «{$text}». Los que sirven están en la plantilla.");
    }

    /**
     * @param  array<string, string>  $row
     * @param  list<string>  $notes
     * @return array<string, mixed>
     */
    private static function content(string $kind, array $row, array &$notes): array
    {
        /** @var array<string, string> $options */
        $options = [];
        foreach (range('a', 'f') as $letter) {
            if (($row["option_$letter"] ?? '') !== '') {
                $options[$letter] = $row["option_$letter"];
            }
        }
        $correct = $row['correct'] ?? '';

        switch ($kind) {
            case 'single':
            case 'multi':
                $marked = preg_split('/[\s,;]+/', mb_strtolower($correct), flags: PREG_SPLIT_NO_EMPTY) ?: [];
                if ($marked === [] || array_diff($marked, array_keys($options)) !== []) {
                    throw new NotConverted('En «Correcta» va la letra de una opción que tenga texto, como B. Si son varias: A, C.');
                }
                if ($kind === 'single' && count($marked) > 1) {
                    throw new NotConverted('Tiene más de una correcta. Cambia el tipo a «Varias respuestas».');
                }

                return OptionOrder::content(array_map(fn (string $l, string $text): array => ['text' => FormulaText::normal($text), 'correct' => in_array($l, $marked, true), 'feedback' => $row["feedback_$l"] ?? ''], array_keys($options), array_values($options)));
            case 'tf':
                $value = match (SheetReader::plain($correct)) {
                    'v', 'verdadero', 'true' => true, 'f', 'falso', 'false' => false, default => throw new NotConverted('En «Correcta» escribe V o F.')
                };

                return ['statements' => [['text' => FormulaText::normal($row['stem'] ?? ''), 'value' => $value, 'feedback' => ($row['feedback_a'] ?? '') ?: ($row['feedback_b'] ?? '')]]];
            case 'drag_words':
                return ['text' => FormulaText::normal($row['stem'] ?? ''), 'distractors' => array_values($options)];
            case 'order':
                return ['items' => array_values($options)];
            case 'match':
                $pairs = $extras = [];
                foreach ($options as $text) {
                    $sides = array_map(trim(...), explode('=>', $text, 2));
                    if (count($sides) === 2 && $sides[0] !== '') {
                        $pairs[] = ['left' => $sides[0], 'right' => $sides[1]];
                    } else {
                        $extras[] = end($sides);
                    }
                }
                if ($pairs === []) {
                    throw new NotConverted('Cada pareja va en una opción, así: Fuerza => newton.');
                }

                return ['pairs' => $pairs, 'extras' => $extras];
            case 'numeric':
                return ['value' => $correct, 'tolerance' => $row['tolerance'] ?? ''];
            case 'short_text':
                $accepted = array_values(array_filter(array_map(trim(...), explode('|', $correct)), fn (string $t): bool => $t !== ''));

                return ['accepted' => $accepted];
            case 'essay':
                $notes[] = 'Escribe con qué criterios la vas a calificar.';

                return ['criteria' => [['text' => 'Responde lo que se pide', 'points' => 5]], 'model_answer' => $correct];
            case 'value_set':
                $items = self::parts($correct) ?: throw new NotConverted('En «Correcta» van los valores separados por |, como 2 | -3.');

                // «2 | 2 | 3» pide el 2 dos veces; sin repetidos, da igual si el alumno repite uno
                return [...self::varied($row), 'items' => $items, 'repeats' => self::twice($items)];
            case 'interval':
                return [...self::varied($row), ...self::interval($correct)];
            case 'symbolic':
                return [...self::varied($row), 'expected' => ($row['formula'] ?? '') === '' ? throw new NotConverted('En «Fórmula» va la expresión correcta, como x^2 + 2*x.') : $row['formula']];
            case 'multi_stage':
                [$formulas, $units, $margin] = [self::parts($row['formula'] ?? ''), explode('|', $row['measure'] ?? ''), self::margin($row, $notes)];

                return [...self::varied($row), 'stages' => array_map(fn (string $text, int $i): array => ['text' => FormulaText::normal($text), 'formula' => $formulas[$i], 'unit' => trim($units[$i] ?? ''), 'others' => [], 'tolerance' => $margin], self::parts($row['stem'] ?? ''), array_keys($formulas))];
            default:
                return [...self::varied($row, needed: true), 'formula' => $row['formula'] ?? '', 'unit' => $row['measure'] ?? '', 'others' => [], 'tolerance' => self::margin($row, $notes)];
        }
    }

    /**
     * @param  array<string, string>  $row
     * @param  list<string>  $notes
     */
    private static function margin(array $row, array &$notes): float|string
    {
        $tolerance = str_replace([' ', '%'], '', $row['tolerance'] ?? '');
        if ($tolerance !== '' && ! str_contains($row['tolerance'] ?? '', '%')) {
            $notes[] = 'Aquí el margen es un porcentaje. Escríbelo en la pregunta.';
            $tolerance = '';
        }

        return is_numeric($tolerance) ? (float) $tolerance : $tolerance;
    }

    /**
     * Las variables y sus reglas: las escritas en «Reglas», junto a las que salen de una lista de valores.
     *
     * @param  array<string, string>  $row
     * @param  bool  $needed  sin variables, ese tipo no tiene sentido
     * @return array{variables: list<array{name: string, from: float, to: float, step: float}>, rules: string}
     */
    private static function varied(array $row, bool $needed = false): array
    {
        [$variables, $listed] = $needed || trim($row['variables'] ?? '') !== '' ? self::variables($row['variables'] ?? '') : [[], ''];
        $rules = $listed === '' ? [] : explode('; ', $listed);
        foreach (array_filter(array_map(trim(...), explode(';', $row['rules'] ?? '')), fn (string $r): bool => $r !== '') as $rule) {
            in_array($rule, $rules, true) || $rules[] = $rule;
        }

        return ['variables' => $variables, 'rules' => implode('; ', $rules)];
    }

    /**
     * Una regla que ningún valor cumple se dice aquí, con su fila: es lo que el docente va a buscar en su hoja.
     *
     * @param  array<string, mixed>  $content
     * @param  list<string>  $notes
     */
    private static function possible(int $number, array $content, string $written, array &$notes): void
    {
        if (trim($written) === '') {
            return;
        }
        if (($content['variables'] ?? []) === []) {
            $notes[] = 'Las reglas solo sirven con variables: no se usaron.';

            return;
        }
        // Lo que esté mal en las variables lo dice su propio tipo
        if (array_any($content['variables'], fn (array $v): bool => $v['step'] <= 0 || $v['to'] < $v['from'])) {
            return;
        }
        try {
            $rows = Variants::combine($content['variables'], $content['rules'], new Ids($number), 1);
        } catch (FormulaError $e) {
            throw new NotConverted("Fila $number, en «Reglas»: {$e->getMessage()}");
        }
        if ($rows === []) {
            throw new NotConverted("Fila $number: ningún valor de sus variables cumple «{$written}». Cambia la regla o los valores.");
        }
    }

    /**
     * El enunciado de un problema por etapas: lo que va antes de la primera, si lo hay, es de todo el problema.
     *
     * @return array{string, string} el enunciado común, y los de sus etapas
     */
    private static function stages(string $stem, string $formula): array
    {
        [$texts, $formulas] = [self::parts($stem), self::parts($formula)];
        $common = count($texts) === count($formulas) + 1 ? (string) array_shift($texts) : 'Resuelve por etapas.';
        if (count($texts) !== count($formulas) || $formulas === []) {
            throw new NotConverted('Separa las etapas con | en «Enunciado» y en «Fórmula», con una fórmula por etapa. Si hay un texto común, va primero.');
        }

        return [$common, implode(' | ', $texts)];
    }

    /** @return list<string> lo que está entre barras; las de una fórmula, como |x|, son suyas */
    private static function parts(string $text): array
    {
        $safe = FormulaText::inside($text, fn (string $latex): string => strtr($latex, ['|' => "\x01"]));

        return array_values(array_filter(array_map(fn (string $p): string => trim(strtr($p, ["\x01" => '|'])), explode('|', $safe)), fn (string $p): bool => $p !== ''));
    }

    /** @return array{low: string, high: string, with_low: bool, with_high: bool} */
    private static function interval(string $text): array
    {
        if (preg_match('/^\s*([\[(\]])(.+)[;,](.+)([\])\[])\s*$/u', $text, $m) === 1) {
            // Los extremos pueden llevar variables: los comprueba el tipo
            return ['low' => trim($m[2]), 'high' => trim($m[3]), 'with_low' => $m[1] === '[' && IntervalText::endless($m[2]) === null, 'with_high' => $m[4] === ']' && IntervalText::endless($m[3]) === null];
        }
        try {
            $read = IntervalText::read($text);
        } catch (FormulaError) {
            throw new NotConverted('En «Correcta» va un intervalo, como [2, 5) o (-inf, 3].');
        }

        return ['low' => $read['low'] === null ? '-inf' : Formula::show($read['low']), 'high' => $read['high'] === null ? 'inf' : Formula::show($read['high']), 'with_low' => $read['with_low'], 'with_high' => $read['with_high']];
    }

    /**
     * «a=10|20|25; b=100..400/50». Los valores sueltos se guardan como un rango del que se quitan los que no van.
     *
     * @return array{list<array{name: string, from: float, to: float, step: float}>, string}
     */
    private static function variables(string $text): array
    {
        $variables = $rules = [];
        foreach (array_filter(array_map(trim(...), explode(';', $text)), fn (string $v): bool => $v !== '') as $one) {
            [$name, $values] = array_map(trim(...), [...explode('=', $one, 2), '']);
            $number = '-?\d+(?:\.\d+)?';
            if (preg_match("~^($number)\.\.($number)(?:/($number))?$~", $values, $m) === 1) {
                $variables[] = ['name' => $name, 'from' => (float) $m[1], 'to' => (float) $m[2], 'step' => (float) ($m[3] ?? 1)];
            } elseif (preg_match("~^$number(?:\s*\|\s*$number)*$~", $values) === 1) {
                $list = array_values(array_unique(array_map(floatval(...), explode('|', $values))));
                sort($list);
                [$from, $to] = [$list[0], $list[count($list) - 1]];
                // El paso más grande que cae en todos
                $parts = array_map(fn (float $v): int => (int) round(($v - $from) * 1000), $list);
                $step = array_reduce($parts, function (int $a, int $b): int {
                    while ($b !== 0) {
                        [$a, $b] = [$b, $a % $b];
                    }

                    return $a;
                }, 0) / 1000 ?: 1;
                $skip = [];
                for ($i = 0; $i <= min(60, round(($to - $from) / $step)); $i++) {
                    $value = round($from + $i * $step, 3);
                    if (! in_array($value, $list, false)) {
                        $skip[] = "$name != $value";
                    }
                }
                if (($to - $from) / $step > 60) {
                    throw new NotConverted("Los valores de «{$name}» están muy separados entre sí. Escríbelos como un rango: $name=$from..$to/$step.");
                }
                $variables[] = ['name' => $name, 'from' => $from, 'to' => $to, 'step' => (float) $step];
                $rules = [...$rules, ...$skip];
            } else {
                throw new NotConverted("No entendemos «{$one}» en Variables. Escribe a=10|20|25 o b=100..400/50.");
            }
        }
        if ($variables === []) {
            throw new NotConverted('Falta decir las variables, como a=10|20|25; b=100..400/50. Si no cambia de números, usa el tipo «Número».');
        }

        return [$variables, implode('; ', $rules)];
    }

    /**
     * @param  list<string>  $titles
     * @return array<int, string>
     */
    private static function columns(array $titles): array
    {
        $fields = [];
        foreach (self::COLUMNS as $field => $title) {
            $fields[SheetReader::plain($title)] = $field;
        }
        foreach (range('a', 'f') as $letter) {
            $fields["feedback $letter"] = $fields["mensaje $letter"] = "feedback_$letter";
        }
        // Como se llamaba antes: las hojas que ya tienen siguen sirviendo
        $fields['explicacion'] = 'explanation';
        $columns = [];
        foreach ($titles as $index => $title) {
            $field = $fields[SheetReader::plain($title)] ?? null;
            if ($field !== null && ! in_array($field, $columns, true)) {
                $columns[$index] = $field;
            }
        }
        $missing = array_diff(self::REQUIRED, $columns);
        if ($missing !== []) {
            $names = implode(', ', array_map(fn (string $f): string => '«'.self::COLUMNS[$f].'»', $missing));
            $people = array_any($titles, fn (string $t): bool => preg_match('/^(notas?|promedio|dni|codigo|apellidos.*|nombres?|alumnos?|estudiantes?|participantes?)$/', SheetReader::plain($t)) === 1);
            throw new UnreadableFile("Faltan estas columnas en la primera fila: $names. ".($people ? 'Parece una lista de alumnos o de notas: no se guardó nada de ella.' : 'Usa la plantilla.'));
        }

        return $columns;
    }
}
