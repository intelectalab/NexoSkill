<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Identity\Application\Contracts\StudentIntake;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\StudentSheet;
use Illuminate\Support\Facades\DB;

/** Carga una lista: las filas correctas entran juntas y de las demás se dice qué corregir. */
final readonly class ImportStudents implements StudentIntake
{
    public function __construct(private StudentSheet $sheet, private People $people, private StudentDirectory $directory, private CurrentPerson $person, private Plan $plan) {}

    /**
     * @param  bool  $onlyFit  si no caben todos en el plan, los primeros que quepan
     * @return array{created: int, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>}
     */
    public function __invoke(string $path, string $extension, bool $onlyFit = false): array
    {
        $result = $this->load($this->sheet->read($path, $extension), $onlyFit);

        return ['created' => count($result['ids']), 'errors' => $result['errors'], 'keys' => $result['keys']];
    }

    public function fromSheet(string $path, string $extension): array
    {
        $rows = $this->sheet->read($path, $extension);
        $cleaned = array_map(fn (array $data): array => PersonRules::check($data, Role::Student)[0], $rows);
        $known = $this->directory->findStudents(array_values(array_unique(array_filter([...array_column($cleaned, 'email'), ...array_column($cleaned, 'code')]))));
        $people = $this->directory->describe(array_values(array_unique(array_filter($known))));
        $mayCreate = $this->person->may(Permission::People->value);
        $ids = $errors = [];

        foreach ($cleaned as $number => $clean) {
            $byEmail = $known[$clean['email'] ?? ''] ?? null;
            $byCode = $known[$clean['code'] ?? ''] ?? null;
            // Un código con otro correo es de otra persona: inscribirla por error le daría un curso que no es suyo
            $isOther = $byCode !== null && $byCode !== $byEmail && ($byEmail !== null || ($clean['email'] !== null && $people[$byCode]['email'] !== null));

            if ($isOther) {
                $errors[] = self::error($number, $rows[$number], 'El código es de otra persona. Corrige el código o el correo.');
            } elseif (($byEmail ?? $byCode) !== null) {
                $ids[] = $byEmail ?? $byCode;
            } elseif (! $mayCreate) {
                $errors[] = self::error($number, $rows[$number], 'No tiene cuenta, y tu rol no permite agregar personas.');
            } else {
                continue;
            }
            unset($rows[$number]);
        }

        $new = $this->load($rows);
        $errors = [...$errors, ...$new['errors']];
        usort($errors, fn (array $a, array $b): int => $a['row'] <=> $b['row']);

        return ['ids' => array_values(array_unique([...$ids, ...$new['ids']])), 'created' => count($new['ids']), 'errors' => $errors, 'keys' => $new['keys']];
    }

    /**
     * @param  array<int, array<string, string>>  $rows
     * @return array{ids: list<string>, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>}
     */
    private function load(array $rows, bool $onlyFit = false): array
    {
        $good = $errors = [];

        foreach ($rows as $number => $data) {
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

        $left = $this->plan->left('STUDENTS');
        if ($left !== null && count($good) > $left) {
            $onlyFit && $left > 0 || throw new ListTooLong(count($good), $left);
            foreach (array_slice($good, $left, null, true) as $number => $clean) {
                $errors[$number] = self::error($number, $clean, 'No cabe en el plan de tu institución.');
            }
            $good = array_slice($good, 0, $left, true);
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

        return ['ids' => $result['ids'], 'errors' => array_values($errors), 'keys' => $keys];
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
