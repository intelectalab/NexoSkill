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
        'phone' => 'Teléfono', 'document_number' => 'Documento',
        'section' => 'Sección', 'course' => 'Curso',
    ];

    /** Las del personal, en vez de las de los alumnos. */
    private const array STAFF = ['first_name' => 'Nombres', 'last_name' => 'Apellidos', 'email' => 'Correo', 'role' => 'Rol', 'phone' => 'Teléfono', 'document_number' => 'Documento', 'course' => 'Curso'];

    /** Dónde estudia. No todas las listas lo usan. */
    private const array PLACES = ['section', 'course'];

    private const array REQUIRED = ['first_name', 'last_name', 'birth_date'];

    /**
     * @param  bool  $places  con las columnas de sección y curso
     * @param  bool  $minors  con la fecha de nacimiento y el apoderado
     * @param  list<string>  $own  los datos propios de la institución, al final
     */
    public function template(string $path, bool $places = true, bool $minors = true, array $own = []): void
    {
        $columns = array_diff_key(self::COLUMNS, array_flip([...($places ? [] : self::PLACES), ...($minors ? [] : ['birth_date', 'guardian_name', 'guardian_relationship', 'guardian_document'])]));
        $examples = [
            ['first_name' => 'Ana', 'last_name' => 'Ejemplo Pérez', 'birth_date' => '15/03/2010', 'email' => 'ana@ejemplo.com', 'section' => '1.º A'],
            ['first_name' => 'Luis', 'last_name' => 'Ejemplo Rojas', 'birth_date' => '02/09/2015', 'code' => 'A-1024', 'guardian_name' => 'Rosa Rojas', 'guardian_relationship' => 'Madre', 'guardian_document' => '40123456', 'section' => '1.º A'],
        ];
        $this->write($path, $columns, $examples, $own);
    }

    /** @param list<string> $own */
    public function staffTemplate(string $path, array $own = []): void
    {
        $this->write($path, self::STAFF, [
            ['first_name' => 'Rosa', 'last_name' => 'Ejemplo Díaz', 'email' => 'rosa@ejemplo.com', 'role' => 'Docente', 'phone' => '987654321', 'document_number' => '40123456'],
            ['first_name' => 'Marco', 'last_name' => 'Ejemplo Soto', 'email' => 'marco@ejemplo.com', 'role' => 'Administrador'],
        ], $own);
    }

    /**
     * @param  array<string, string>  $columns
     * @param  list<array<string, string>>  $examples
     * @param  list<string>  $own
     */
    private function write(string $path, array $columns, array $examples, array $own): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues([...array_values($columns), ...$own]));
        foreach ($examples as $example) {
            $writer->addRow(Row::fromValues([...array_map(fn (string $field): string => $example[$field] ?? '', array_keys($columns)), ...array_map(fn (): string => '', $own)]));
        }
        $writer->close();
    }

    /**
     * @param  array<string, string>  $own  los datos propios, por su id: llegan como `own.{id}`
     * @param  bool  $staff  la lista es del personal
     * @param  bool  $birth  si se exige la fecha de nacimiento
     * @return array<int, array<string, string>> por número de fila, como se ve en Excel
     *
     * @throws UnreadableFile
     */
    public function read(string $path, string $extension, array $own = [], bool $staff = false, bool $birth = true): array
    {
        $columns = null;
        $rows = [];

        foreach (SheetReader::rows($path, $extension) as $number => $cells) {
            if ($columns === null) {
                $columns = $this->columns($cells, $own, $staff, $birth);

                continue;
            }

            if (count($rows) === self::MAX_ROWS) {
                throw new UnreadableFile('La lista tiene más de '.self::MAX_ROWS.' personas. Divídela en varios archivos.');
            }

            $data = [];
            foreach ($columns as $index => $field) {
                $data[$field] = $cells[$index] ?? '';
            }
            $data['birth_date'] = self::date($data['birth_date'] ?? '');
            $rows[$number] = $data;
        }

        if ($rows === []) {
            throw new UnreadableFile('El archivo no tiene personas.');
        }

        return $rows;
    }

    /** @return array<string, string> */
    private static function titles(bool $staff): array
    {
        return $staff ? self::STAFF : self::COLUMNS;
    }

    /**
     * @param  array<int, string>  $titles
     * @param  array<string, string>  $own
     * @return array<int, string>
     */
    private function columns(array $titles, array $own, bool $staff, bool $birth): array
    {
        $all = self::titles($staff);
        // Si un dato propio se llama como una columna de siempre, manda la de siempre
        $fields = array_flip(array_map(SheetReader::plain(...), $all)) + array_flip(array_combine(array_map(fn (string $id): string => "own.$id", array_keys($own)), array_map(SheetReader::plain(...), $own)));
        $columns = [];

        foreach ($titles as $index => $title) {
            $title = SheetReader::plain($title);
            $field = $fields[$title === 'cursos' ? 'curso' : $title] ?? null;
            if ($field !== null && ! in_array($field, $columns, true)) {
                $columns[$index] = $field;
            }
        }

        $missing = array_diff($staff ? ['first_name', 'last_name', 'email', 'role'] : ($birth ? self::REQUIRED : ['first_name', 'last_name']), $columns);
        if ($missing !== []) {
            $names = implode(', ', array_map(fn (string $f): string => '«'.$all[$f].'»', $missing));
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
