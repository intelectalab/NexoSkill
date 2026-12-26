<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\OptionOrder;
use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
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
        'feedback_a' => 'Mensaje A', 'feedback_b' => 'Mensaje B', 'feedback_c' => 'Mensaje C', 'feedback_d' => 'Mensaje D', 'feedback_e' => 'Mensaje E', 'feedback_f' => 'Mensaje F',
        'hint' => 'Pista', 'explanation' => 'Explicación', 'image' => 'Imagen', 'variables' => 'Variables', 'formula' => 'Fórmula', 'tolerance' => 'Tolerancia',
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
    ];

    public static function template(string $path): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues(array_values(self::COLUMNS)));
        foreach (self::SAMPLES as $sample) {
            $writer->addRow(Row::fromValues(array_map(fn (string $field): string => $sample[$field] ?? '', array_keys(self::COLUMNS))));
        }
        $writer->close();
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
            $content = self::content($kind, $row, $notes);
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
                    'tf' => '¿Verdadero o falso?', 'drag_words' => 'Completa el texto.', default => FormulaText::normal($get('stem'))
                },
                'hint' => $get('hint'), 'explanation' => $explanation, 'content' => $content,
            ], $notes, before: mb_substr($before, 0, 600), kept: str_contains($before, '\\(') || str_contains($before, '$$') ? ['FORMULA'] : []);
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
            default:
                $tolerance = str_replace([' ', '%'], '', $row['tolerance'] ?? '');
                if ($tolerance !== '' && ! str_contains($row['tolerance'] ?? '', '%')) {
                    $notes[] = 'Aquí el margen es un porcentaje. Escríbelo en la pregunta.';
                    $tolerance = '';
                }
                [$variables, $rules] = self::variables($row['variables'] ?? '');

                return ['variables' => $variables, 'rules' => $rules, 'formula' => $row['formula'] ?? '', 'unit' => '', 'others' => [], 'tolerance' => is_numeric($tolerance) ? (float) $tolerance : $tolerance];
        }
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
            $fields["feedback $letter"] = "feedback_$letter";
        }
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
