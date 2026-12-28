<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use DateTimeImmutable;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;

/** Lee la lista de alumnos de un Excel (.xlsx) o un CSV, y arma la plantilla. */
final class StudentSheet
{
    public const int MAX_ROWS = 2000;

    /** Título de cada columna en la plantilla. Al leer se aceptan sin tildes ni mayúsculas, y en cualquier orden. */
    private const array COLUMNS = [
        'first_name' => 'Nombres', 'last_name' => 'Apellidos', 'birth_date' => 'Fecha de nacimiento', 'email' => 'Correo', 'code' => 'Código',
        'guardian_name' => 'Apoderado', 'guardian_relationship' => 'Parentesco', 'guardian_document' => 'Documento del apoderado',
        'section' => 'Sección', 'course' => 'Curso',
    ];

    /** Dónde estudia. No todas las listas lo usan. */
    private const array PLACES = ['section', 'course'];

    private const array REQUIRED = ['first_name', 'last_name', 'birth_date'];

    /** @param bool $places con las columnas de sección y curso */
    public function template(string $path, bool $places = true): void
    {
        $columns = $places ? self::COLUMNS : array_diff_key(self::COLUMNS, array_flip(self::PLACES));
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues(array_values($columns)));
        $writer->addRow(Row::fromValues(['Ana', 'Ejemplo Pérez', '15/03/2010', 'ana@ejemplo.com', '', '', '', '', ...($places ? ['1.º A', ''] : [])]));
        $writer->addRow(Row::fromValues(['Luis', 'Ejemplo Rojas', '02/09/2015', '', 'A-1024', 'Rosa Rojas', 'Madre', '40123456', ...($places ? ['1.º A', ''] : [])]));
        $writer->close();
    }

    /**
     * @return array<int, array<string, string>> por número de fila, como se ve en Excel
     *
     * @throws UnreadableFile
     */
    public function read(string $path, string $extension): array
    {
        $columns = null;
        $rows = [];

        foreach (SheetReader::rows($path, $extension) as $number => $cells) {
            if ($columns === null) {
                $columns = $this->columns($cells);

                continue;
            }

            if (count($rows) === self::MAX_ROWS) {
                throw new UnreadableFile('La lista tiene más de '.self::MAX_ROWS.' alumnos. Divídela en varios archivos.');
            }

            $data = [];
            foreach ($columns as $index => $field) {
                $data[$field] = $cells[$index] ?? '';
            }
            $data['birth_date'] = self::date($data['birth_date']);
            $rows[$number] = $data;
        }

        if ($rows === []) {
            throw new UnreadableFile('El archivo no tiene alumnos.');
        }

        return $rows;
    }

    /**
     * @param  array<int, string>  $titles
     * @return array<int, string>
     */
    private function columns(array $titles): array
    {
        $fields = array_flip(array_map(SheetReader::plain(...), self::COLUMNS));
        $columns = [];

        foreach ($titles as $index => $title) {
            $title = SheetReader::plain($title);
            $field = $fields[$title === 'cursos' ? 'curso' : $title] ?? null;
            if ($field !== null && ! in_array($field, $columns, true)) {
                $columns[$index] = $field;
            }
        }

        $missing = array_diff(self::REQUIRED, $columns);
        if ($missing !== []) {
            $names = implode(', ', array_map(fn (string $f): string => '«'.self::COLUMNS[$f].'»', $missing));
            throw new UnreadableFile("Faltan estas columnas en la primera fila: $names. Usa la plantilla.");
        }

        return $columns;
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
