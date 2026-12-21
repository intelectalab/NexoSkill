<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\StudentSheet;
use Illuminate\Support\Facades\DB;

/** Carga una lista: las filas correctas entran juntas y de las demás se dice qué corregir. */
final readonly class ImportStudents
{
    public function __construct(private StudentSheet $sheet, private People $people) {}

    /** @return array{created: int, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>} */
    public function __invoke(string $path, string $extension): array
    {
        $good = $errors = [];

        foreach ($this->sheet->read($path, $extension) as $number => $data) {
            [$clean, $problems] = PersonRules::check($data, Role::Student);

            if ($problems === []) {
                $good[$number] = $clean;
            } else {
                $errors[$number] = self::error($number, $data, implode(' ', $problems));
            }
        }

        foreach (['email' => 'El correo', 'code' => 'El código'] as $field => $label) {
            $taken = $this->taken($field, array_column($good, $field));
            $seen = [];

            foreach ($good as $number => $clean) {
                $value = $clean[$field];
                if ($value === null) {
                    continue;
                }

                if (isset($taken[$value])) {
                    $errors[$number] = self::error($number, $clean, "$label ya lo usa otra persona de la institución.");
                    unset($good[$number]);
                } elseif (isset($seen[$value])) {
                    $errors[$number] = self::error($number, $clean, "$label se repite en la fila {$seen[$value]}.");
                    unset($good[$number]);
                } else {
                    $seen[$value] = $number;
                }
            }
        }

        $good = array_values($good);
        $result = $this->people->create(array_map(PersonRules::toPerson(...), $good), Role::Student);
        ksort($errors);

        $keys = [];
        foreach ($result['ids'] as $index => $id) {
            if (isset($result['keys'][$id])) {
                $keys[] = ['name' => "{$good[$index]['last_name']}, {$good[$index]['first_name']}", 'code' => $good[$index]['code'], 'key' => $result['keys'][$id]];
            }
        }

        return ['created' => count($good), 'errors' => array_values($errors), 'keys' => $keys];
    }

    /**
     * @param  array<int, string|null>  $values
     * @return array<string, int>
     */
    private function taken(string $field, array $values): array
    {
        [$table, $column] = $field === 'email' ? ['users', 'email'] : ['learner_profiles', 'student_code'];
        $found = [];

        foreach (array_chunk(array_filter($values), 1000) as $chunk) {
            /** @var list<string> $existing */
            $existing = DB::table($table)->whereIn($column, $chunk)->pluck($column)->all();
            array_push($found, ...array_map(fn (string $v): string => $field === 'email' ? mb_strtolower($v) : $v, $existing));
        }

        return array_flip($found);
    }

    /**
     * @param  array<string, string|null>  $data
     * @return array{row: int, name: string, message: string}
     */
    private static function error(int $row, array $data, string $message): array
    {
        return ['row' => $row, 'name' => trim("{$data['first_name']} {$data['last_name']}"), 'message' => $message];
    }
}
