<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use DateTimeImmutable;
use DateTimeInterface;
use Illuminate\Support\Str;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Reader\CSV\Options as CsvOptions;
use OpenSpout\Reader\CSV\Reader as CsvReader;
use OpenSpout\Reader\XLSX\Reader as XlsxReader;
use OpenSpout\Writer\XLSX\Writer;
use Throwable;
use ZipArchive;

/** Lee la lista de alumnos de un Excel (.xlsx) o un CSV, y arma la plantilla. */
final class StudentSheet
{
    public const int MAX_ROWS = 2000;

    /** Con 2000 alumnos no llega ni a 2 MB. */
    private const int MAX_OPENED_BYTES = 30 * 1024 * 1024;

    /** Título de cada columna en la plantilla. Al leer se aceptan sin tildes ni mayúsculas, y en cualquier orden. */
    private const array COLUMNS = [
        'first_name' => 'Nombres', 'last_name' => 'Apellidos', 'birth_date' => 'Fecha de nacimiento', 'email' => 'Correo', 'code' => 'Código',
        'guardian_name' => 'Apoderado', 'guardian_relationship' => 'Parentesco', 'guardian_document' => 'Documento del apoderado',
    ];

    private const array REQUIRED = ['first_name', 'last_name', 'birth_date'];

    /**
     * @return array<int, array<string, string>> por número de fila, como se ve en Excel
     *
     * @throws UnreadableSheet
     */
    public function read(string $path, string $extension): array
    {
        try {
            if ($extension === 'xlsx') {
                self::rejectBomb($path);
            }
            $reader = $extension === 'xlsx' ? new XlsxReader : $this->csvReader($path);
            $reader->open($path);
        } catch (Throwable) {
            throw new UnreadableSheet('No se pudo leer el archivo. Guárdalo de nuevo como Excel (.xlsx) o CSV.');
        }

        try {
            foreach ($reader->getSheetIterator() as $sheet) {
                return $this->rows($sheet->getRowIterator());   // solo la primera hoja
            }

            return [];
        } catch (UnreadableSheet $e) {
            throw $e;
        } catch (Throwable) {
            throw new UnreadableSheet('No se pudo leer el archivo. Guárdalo de nuevo como Excel (.xlsx) o CSV.');
        } finally {
            $reader->close();
        }
    }

    /** Un .xlsx es un ZIP: 2 MB pueden abrirse en 2 GB. Se descomprime contando, porque el tamaño que declara puede ser falso. */
    private static function rejectBomb(string $path): void
    {
        $zip = new ZipArchive;
        if ($zip->open($path) !== true || $zip->numFiles > 200) {
            throw new UnreadableSheet('');
        }
        $left = self::MAX_OPENED_BYTES;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stream = $zip->getStreamIndex($i) ?: throw new UnreadableSheet('');
            while (! feof($stream) && $left >= 0) {
                $left -= strlen((string) fread($stream, 65536));
            }
            fclose($stream);
            if ($left < 0) {
                throw new UnreadableSheet('');
            }
        }
        $zip->close();
    }

    public function template(string $path): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues(array_values(self::COLUMNS)));
        $writer->addRow(Row::fromValues(['Ana', 'Ejemplo Pérez', '15/03/2010', 'ana@ejemplo.com', '', '', '', '']));
        $writer->addRow(Row::fromValues(['Luis', 'Ejemplo Rojas', '02/09/2015', '', 'A-1024', 'Rosa Rojas', 'Madre', '40123456']));
        $writer->close();
    }

    /**
     * @param  iterable<int, Row>  $iterator
     * @return array<int, array<string, string>>
     */
    private function rows(iterable $iterator): array
    {
        $columns = null;
        $rows = [];

        foreach ($iterator as $number => $row) {
            $cells = array_map(self::text(...), $row->toArray());

            if (implode('', $cells) === '') {
                continue;
            }

            if ($columns === null) {
                $columns = $this->columns($cells);

                continue;
            }

            if (count($rows) === self::MAX_ROWS) {
                throw new UnreadableSheet('La lista tiene más de '.self::MAX_ROWS.' alumnos. Divídela en varios archivos.');
            }

            $data = [];
            foreach ($columns as $index => $field) {
                $data[$field] = $cells[$index] ?? '';
            }
            $data['birth_date'] = self::date($data['birth_date']);
            $rows[$number] = $data;
        }

        if ($rows === []) {
            throw new UnreadableSheet('El archivo no tiene alumnos.');
        }

        return $rows;
    }

    /**
     * @param  array<int, string>  $titles
     * @return array<int, string>
     */
    private function columns(array $titles): array
    {
        $normalize = fn (string $title): string => Str::of($title)->ascii()->lower()->replaceMatches('/[^a-z]+/', ' ')->trim()->value();
        $fields = array_flip(array_map($normalize, self::COLUMNS));
        $columns = [];

        foreach ($titles as $index => $title) {
            $field = $fields[$normalize($title)] ?? null;
            if ($field !== null && ! in_array($field, $columns, true)) {
                $columns[$index] = $field;
            }
        }

        $missing = array_diff(self::REQUIRED, $columns);
        if ($missing !== []) {
            $names = implode(', ', array_map(fn (string $f): string => '«'.self::COLUMNS[$f].'»', $missing));
            throw new UnreadableSheet("Faltan estas columnas en la primera fila: $names. Usa la plantilla.");
        }

        return $columns;
    }

    private function csvReader(string $path): CsvReader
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
            // Un código o documento numérico llega como 20230001.0
            is_float($value) && floor($value) === $value && abs($value) < 1e15 => number_format($value, 0, '', ''),
            is_scalar($value) => trim((string) $value),
            default => '',
        };
    }

    /** 15/03/2010 → 2010-03-15. Lo que no se entiende pasa tal cual, para que la validación lo señale. */
    private static function date(string $value): string
    {
        // Una celda de fecha sin formato llega como los días desde el 30/12/1899
        if (preg_match('/^\d{5}$/', $value) === 1) {
            return (new DateTimeImmutable('1899-12-30'))->modify("+$value days")->format('Y-m-d');
        }

        return preg_match('#^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$#', $value, $m) === 1
            ? sprintf('%s-%02d-%02d', $m[3], $m[2], $m[1])
            : $value;
    }
}
