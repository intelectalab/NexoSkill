<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Domain\SurveyFlow;
use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use Illuminate\Support\Collection;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;

/**
 * Las preguntas de una encuesta que vienen en un Excel, y sus resultados en otro.
 *
 * @phpstan-import-type Question from SurveyFlow
 */
final class SurveySheet
{
    private const array KINDS = ['una opcion' => 'ONE', 'varias opciones' => 'MANY', 'escala' => 'SCALE', 'estrellas' => 'STARS', 'si o no' => 'YESNO', // Los números no cuentan al comparar títulos: es «Del 0 al 10»
        'del al' => 'NPS',
        'tabla' => 'TABLE', 'ordenar' => 'ORDER', 'corta' => 'SHORT', 'larga' => 'TEXT', 'fecha' => 'DATE', 'archivo' => 'FILE'];

    /** @return list<array{kind: string, text: string, required: bool, options: list<array{text: string}>, rows: list<array{text: string}>}> */
    public static function questions(string $path, string $extension): array
    {
        $columns = null;
        $questions = [];
        foreach (SheetReader::rows($path, $extension) as $number => $cells) {
            $cells = array_map(trim(...), $cells);
            if ($columns === null) {
                $columns = self::columns($cells);

                continue;
            }
            $cell = fn (string $name): string => $cells[$columns[$name] ?? -1] ?? '';
            if ($cell('pregunta') === '') {
                continue;
            }
            $list = array_values(array_filter(array_map(trim(...), explode('|', $cell('opciones'))), fn (string $o): bool => $o !== ''));
            $asked = SheetReader::plain($cell('tipo'));
            $kind = $asked === '' ? ($list === [] ? 'TEXT' : 'ONE') : self::KINDS[$asked] ?? throw new UnreadableFile("Fila $number: no conocemos el tipo «{$cell('tipo')}». Usa los de la plantilla.");
            $few = ($kind === 'TABLE' ? 1 : 2) > count($list);
            if ($few && ($kind === 'TABLE' || in_array($kind, SurveyFlow::WITH_OPTIONS, true))) {
                throw new UnreadableFile("Fila $number: escribe sus opciones separadas con una barra, como «Sí | No».");
            }
            $items = array_map(fn (string $text): array => ['text' => mb_substr($text, 0, 160)], $list);
            $questions[] = ['kind' => $kind, 'text' => mb_substr($cell('pregunta'), 0, 2000), 'required' => str_starts_with(SheetReader::plain($cell('obligatoria')), 's'),
                'options' => in_array($kind, SurveyFlow::WITH_OPTIONS, true) ? $items : [], 'rows' => $kind === 'TABLE' ? $items : []];
            if (count($questions) > 60) {
                throw new UnreadableFile('Una encuesta lleva hasta 60 preguntas.');
            }
        }

        return $questions === [] ? throw new UnreadableFile('No encontramos preguntas. La primera fila lleva los títulos: Pregunta, Tipo, Opciones y Obligatoria.') : $questions;
    }

    public static function template(string $path): void
    {
        self::write($path, [
            ['Pregunta', 'Tipo', 'Opciones', 'Obligatoria'],
            ['¿Cómo calificas el curso?', 'Estrellas', '', 'Sí'],
            ['¿Qué te sirvió más?', 'Varias opciones', 'Los casos reales | Los videos | La práctica', 'No'],
            ['¿Lo recomendarías?', 'Del 0 al 10', '', 'Sí'],
            ['Dinos qué tan de acuerdo estás', 'Tabla', 'El ritmo fue adecuado | Los materiales fueron claros', 'No'],
            ['¿Qué mejorarías?', 'Larga', '', 'No'],
            ['También puedes usar', 'Corta', '', 'No'],
            ['Estos otros tipos: Una opción, Escala, Sí o no, Ordenar, Fecha, Archivo', 'Larga', '', 'No'],
        ]);
    }

    /**
     * Con nombres, una fila por persona. De una anónima, solo los totales: una fila por persona dejaría cruzar respuestas y reconocer a alguien.
     *
     * @param  list<Question>  $questions
     * @param  list<array<string, mixed>>  $results
     * @param  Collection<int, array{user: string|null, answers: array<string, mixed>}>  $rows
     * @param  array<string, array{name: string, staff: bool, me: bool}>  $names
     */
    public static function results(string $path, array $questions, array $results, Collection $rows, array $names, bool $anonymous): void
    {
        $lines = [];
        if ($anonymous) {
            $lines[] = ['Pregunta', 'Respuesta', 'Cuántos'];
            foreach ($questions as $i => $q) {
                $r = $results[$i] ?? [];
                foreach (self::totals($q, $r) as [$label, $n]) {
                    $lines[] = [self::words($q['text']), $label, $n];
                }
            }
        } else {
            $lines[] = ['Nombre', ...array_map(fn (array $q): string => self::words($q['text']), $questions)];
            foreach ($rows as $row) {
                $lines[] = [$names[$row['user'] ?? '']['name'] ?? '', ...array_map(fn (array $q): string|int => self::said($q, $row['answers'][$q['id']] ?? null), $questions)];
            }
        }
        self::write($path, $lines);
    }

    /**
     * @param  Question  $q
     * @param  array<string, mixed>  $r
     * @return list<array{string, int|float|string}>
     */
    private static function totals(array $q, array $r): array
    {
        /** @var array{texts?: list<array{text: string}>, files?: list<mixed>, rows?: list<array{average: float|null}>, places?: list<float|null>, counts?: list<int>} $r */
        $labels = match ($q['kind']) {
            'SCALE', 'STARS' => range(1, 5),
            'NPS' => range(0, 10),
            'YESNO' => ['Sí', 'No'],
            default => array_column($q['options'], 'text'),
        };

        return match (true) {
            isset($r['texts']) => array_map(fn (array $t): array => [$t['text'], 1], $r['texts']),
            isset($r['files']) => [['Archivos recibidos', count($r['files'])]],
            isset($r['rows']) => array_map(fn (array $row, array $one): array => [$row['text'].' (promedio de 5)', $one['average'] ?? ''], $q['rows'] ?? [], $r['rows']),
            isset($r['places']) => array_map(fn (string $label, ?float $place): array => ["$label (lugar promedio)", $place ?? ''], array_column($q['options'], 'text'), $r['places']),
            default => array_map(fn (string|int $label, int $n): array => [(string) $label, $n], $labels, $r['counts'] ?? array_fill(0, count($labels), 0)),
        };
    }

    /** @param Question $q */
    private static function said(array $q, mixed $answer): string|int
    {
        $texts = array_column([...$q['options'], ...($q['rows'] ?? [])], 'text', 'id');

        return match (true) {
            $answer === null => '',
            is_int($answer) => $answer,
            $q['kind'] === 'YESNO' => $answer === 'YES' ? 'Sí' : 'No',
            $q['kind'] === 'FILE' => count((array) $answer).' archivos',
            $q['kind'] === 'TABLE' => implode('; ', array_map(fn (array $row): string => "{$row['text']}: ".(((array) $answer)[$row['id']] ?? '-'), $q['rows'] ?? [])),
            is_array($answer) => implode('; ', array_map(fn (string $id): string => $texts[$id] ?? '', $answer)),
            default => $texts[$answer] ?? (string) $answer,
        };
    }

    /** Sin las marcas del editor. */
    private static function words(string $text): string
    {
        return trim((string) preg_replace(['/!?\[\[?([^\]|]*)\|?([^\]]*)\]?\](\([^)]*\))?/u', '/[*_{}`#>]/u', '/\s+/u'], ['$1 $2', '', ' '], $text));
    }

    /**
     * @param  list<string>  $cells
     * @return array<string, int>
     */
    private static function columns(array $cells): array
    {
        $columns = array_flip(array_map(SheetReader::plain(...), $cells));

        return isset($columns['pregunta']) ? $columns : throw new UnreadableFile('Falta la columna «Pregunta» en la primera fila. Usa la plantilla.');
    }

    /** @param list<list<string|int|float>> $lines */
    private static function write(string $path, array $lines): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        foreach ($lines as $line) {
            // Un texto que empieza con «=» no es una fórmula: OpenSpout lo tomaría por una
            $safe = array_map(fn (string|int|float $v): string|int|float => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) === 1 ? "'$v" : $v, $line);
            $writer->addRow(Row::fromValues($safe));
        }
        $writer->close();
    }
}
