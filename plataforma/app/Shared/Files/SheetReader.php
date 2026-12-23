<?php

declare(strict_types=1);

namespace App\Shared\Files;

use DateTimeInterface;
use Generator;
use Illuminate\Support\Str;
use OpenSpout\Reader\CSV\Options as CsvOptions;
use OpenSpout\Reader\CSV\Reader as CsvReader;
use OpenSpout\Reader\XLSX\Reader as XlsxReader;
use Throwable;
use ZipArchive;

/** Lee la primera hoja de un Excel (.xlsx) o un CSV, fila por fila, con todo convertido a texto. */
final class SheetReader
{
    /** Mucho más de lo que ocupa una lista de verdad. */
    private const int MAX_OPENED_BYTES = 30 * 1024 * 1024;

    private const string UNREADABLE = 'No se pudo leer el archivo. Guárdalo de nuevo como Excel (.xlsx) o CSV.';

    /**
     * @return Generator<int, list<string>> por número de fila, como se ve en Excel. Las vacías no salen
     *
     * @throws UnreadableFile
     */
    public static function rows(string $path, string $extension): Generator
    {
        $reader = null;
        try {
            if ($extension === 'xlsx') {
                self::rejectBomb($path);
            }
            $reader = $extension === 'xlsx' ? new XlsxReader : self::csvReader($path);
            $reader->open($path);
            foreach ($reader->getSheetIterator() as $sheet) {
                foreach ($sheet->getRowIterator() as $number => $row) {
                    $cells = array_map(self::text(...), array_values($row->toArray()));
                    if (implode('', $cells) !== '') {
                        yield $number => $cells;
                    }
                }
                break;
            }
        } catch (Throwable) {
            throw new UnreadableFile(self::UNREADABLE);
        } finally {
            $reader?->close();
        }
    }

    /** Para reconocer un título aunque cambien sus tildes, mayúsculas o separadores. */
    public static function plain(string $title): string
    {
        return Str::of($title)->ascii()->lower()->replaceMatches('/[^a-z]+/', ' ')->trim()->value();
    }

    /** Un .xlsx es un ZIP: 2 MB pueden abrirse en 2 GB. Se descomprime contando, porque el tamaño que declara puede ser falso. */
    private static function rejectBomb(string $path): void
    {
        $zip = new ZipArchive;
        if ($zip->open($path) !== true || $zip->numFiles > 200) {
            throw new UnreadableFile(self::UNREADABLE);
        }
        $left = self::MAX_OPENED_BYTES;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stream = $zip->getStreamIndex($i) ?: throw new UnreadableFile(self::UNREADABLE);
            while (! feof($stream) && $left >= 0) {
                $left -= strlen((string) fread($stream, 65536));
            }
            fclose($stream);
            if ($left < 0) {
                throw new UnreadableFile(self::UNREADABLE);
            }
        }
        $zip->close();
    }

    private static function csvReader(string $path): CsvReader
    {
        $sample = (string) file_get_contents($path, length: 200_000);
        $firstLine = strtok($sample, "\r\n") ?: '';
        $separators = [';' => substr_count($firstLine, ';'), ',' => substr_count($firstLine, ','), "\t" => substr_count($firstLine, "\t")];
        arsort($separators);

        // Excel en español guarda los CSV en Windows-1252, no en UTF-8. Un corte a media letra no cuenta.
        $isUtf8 = mb_check_encoding(mb_strcut($sample, 0, 199_000, 'UTF-8'), 'UTF-8');

        return new CsvReader(new CsvOptions(
            FIELD_DELIMITER: (string) array_key_first($separators),
            ENCODING: $isUtf8 ? 'UTF-8' : 'Windows-1252',
        ));
    }

    private static function text(mixed $value): string
    {
        return match (true) {
            $value instanceof DateTimeInterface => $value->format('Y-m-d'),
            is_bool($value) => $value ? 'VERDADERO' : 'FALSO',
            // Un código o documento numérico llega como 20230001.0
            is_float($value) && floor($value) === $value && abs($value) < 1e15 => number_format($value, 0, '', ''),
            is_scalar($value) => trim((string) $value),
            default => '',
        };
    }
}
