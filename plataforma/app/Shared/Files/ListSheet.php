<?php

declare(strict_types=1);

namespace App\Shared\Files;

use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Una lista de la pantalla en un Excel: arriba, qué es y con qué filtros se pidió; debajo, sus filas. */
final class ListSheet
{
    /**
     * @param  list<array{string, string|int|float}>  $about  los filtros y los totales, uno por renglón
     * @param  list<string>  $head
     * @param  iterable<list<string|int|float|null>>  $rows
     */
    public static function download(string $name, string $title, array $about, array $head, iterable $rows): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'lista');
        $writer = new Writer;
        $writer->openToFile($path);
        foreach ([[$title], ...$about, [], $head] as $line) {
            self::row($writer, $line);
        }
        foreach ($rows as $row) {
            self::row($writer, $row);
        }
        $writer->close();

        return response()->download($path, $name, ['Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])->deleteFileAfterSend();
    }

    /** @param list<string|int|float|null> $cells */
    private static function row(Writer $writer, array $cells): void
    {
        // Un texto que empieza con «=» no es una fórmula: al abrirlo, Excel lo tomaría por una
        $writer->addRow(Row::fromValues(array_map(fn (string|int|float|null $v): string|int|float => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) === 1 ? "'$v" : ($v ?? ''), $cells)));
    }
}
