<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Application\Contracts\Placement;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Identity\Application\Contracts\StudentIntake;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\StudentSheet;
use App\Shared\Files\SheetReader;
use Illuminate\Support\Facades\DB;

/** Carga una lista: las filas correctas entran juntas y de las demás se dice qué corregir. */
final readonly class ImportStudents implements StudentIntake
{
    public function __construct(private StudentSheet $sheet, private People $people, private StudentDirectory $directory, private CurrentPerson $person, private Plan $plan, private Placement $placement, private OwnFields $own) {}

    /**
     * Quien ya tiene cuenta y trae sección o curso no se repite: solo se le matricula.
     *
     * @param  bool  $onlyFit  si no caben todos en el plan, los primeros que quepan
     * @param  bool  $free  ya se sabe que en un curso que se paga en cuotas entran sin pagar
     * @param  HandPay|null  $pay  cómo pagan en un curso por módulos; null: falta elegirlo
     * @return array{created: int, known: int, sections: list<array{name: string, added: int, created: bool}>, courses: list<array{title: string, added: int}>, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>}
     */
    public function __invoke(string $path, string $extension, bool $onlyFit = false, bool $free = false, ?HandPay $pay = null): array
    {
        $rows = $this->sheet->read($path, $extension, array_column($this->own->all('PERSON'), 'name', 'id'), birth: $this->people->asksBirthDate());

        return DB::transaction(function () use ($rows, $onlyFit, $free, $pay): array {
            $asked = array_filter(array_map(fn (array $r): array => ['section' => self::tidy($r['section'] ?? ''), 'course' => trim($r['course'] ?? '')], $rows),
                fn (array $a): bool => $a['section'] !== '' || $a['course'] !== '');
            $sold = $this->placement->inParts($asked);
            $titles = fn (string $how): array => array_column(array_filter($sold, fn (array $c): bool => $c['how'] === $how), 'title');
            [$parts, $modules] = [$free ? [] : $titles('PARTS'), $pay === null ? $titles('MODULES') : []];
            if ($parts !== [] || $modules !== []) {
                throw new ListEntersFree($parts, $modules);
            }
            $problems = $this->refused($asked);
            [$known, $others] = $this->known(array_intersect_key($rows, $asked), sameName: true);
            foreach ($others as $row => $message) {
                $problems[$row][] = $message;
            }
            // De quien ya tiene cuenta solo importa a dónde va: no se le piden otra vez sus datos
            $bad = array_intersect_key($problems, $known + $others);
            $known = array_diff_key($known, $problems);

            [$good, $errors] = $this->check(array_diff_key($rows, $known, $bad), $problems);
            foreach ($bad as $row => $messages) {
                $errors[$row] = self::error($row, $rows[$row], implode(' ', $messages));
            }

            $who = array_intersect_key($known + array_fill_keys(array_keys($good), null), $asked);
            ksort($who);
            foreach ($this->placement->withoutSeat($asked, $who) as $row => $message) {
                $errors[$row] = self::error($row, $rows[$row], $message);
                unset($good[$row], $known[$row]);
            }

            $new = $this->create($good, $errors, $onlyFit);
            $placed = $this->placement->place($asked, array_intersect_key($known + $new['ids'], $asked), $pay ?? new HandPay);

            return ['created' => count($new['ids']), 'known' => count(array_unique($known)), ...$placed, 'errors' => $new['errors'], 'keys' => $new['keys']];
        });
    }

    public function fromSheet(string $path, string $extension): array
    {
        $rows = $this->sheet->read($path, $extension, array_column($this->own->all('PERSON'), 'name', 'id'), birth: $this->people->asksBirthDate());
        $mayCreate = $this->person->may(Permission::People->value);
        [$known, $others] = $this->known($rows);
        $errors = [];

        foreach ($rows as $number => $data) {
            if (isset($others[$number])) {
                $errors[$number] = self::error($number, $data, $others[$number]);
            } elseif (! isset($known[$number]) && ! $mayCreate) {
                $errors[$number] = self::error($number, $data, 'No tiene cuenta, y tu rol no permite agregar personas.');
            }
        }

        [$good, $wrong] = $this->check(array_diff_key($rows, $known, $errors));
        $new = $this->create($good, $errors + $wrong);

        return ['ids' => array_values(array_unique([...$known, ...$new['ids']])), 'created' => count($new['ids']), 'errors' => $new['errors'], 'keys' => $new['keys']];
    }

    /**
     * Lo que su lista pide y no se puede cumplir, por fila.
     *
     * @param  array<int, array{section: string, course: string}>  $asked
     * @return array<int, list<string>>
     */
    private function refused(array $asked): array
    {
        $problems = $this->placement->problems($asked);
        $mayGroup = $this->person->may(Permission::Groups->value);
        $mayEnroll = $this->person->may(Permission::Enroll->value);
        foreach ($asked as $row => $a) {
            $a['section'] === '' || $mayGroup || $problems[$row][] = 'Tu rol no permite cambiar secciones.';
            $a['course'] === '' || $mayEnroll || $problems[$row][] = 'Tu rol no permite inscribir en cursos.';
        }

        return $problems;
    }

    /**
     * Quienes ya tienen cuenta, por su correo o su código.
     *
     * @param  array<int, array<string, string>>  $rows
     * @param  bool  $sameName  quien solo coincide por código debe tener además los mismos apellidos
     * @return array{array<int, string>, array<int, string>} por fila: la persona, y por qué no es ella
     */
    private function known(array $rows, bool $sameName = false): array
    {
        $cleaned = array_map(fn (array $data): array => PersonRules::check($data, Role::Student)[0], $rows);
        $known = $this->directory->findStudents(array_values(array_unique(array_filter([...array_column($cleaned, 'email'), ...array_column($cleaned, 'code')]))));
        $people = $this->directory->describe(array_values(array_unique(array_filter($known))));
        $ids = $others = [];

        foreach ($cleaned as $number => $clean) {
            $byEmail = $known[$clean['email'] ?? ''] ?? null;
            $byCode = $known[$clean['code'] ?? ''] ?? null;
            // Un código con otro correo es de otra persona: inscribirla por error le daría un curso que no es suyo
            $isOther = $byCode !== null && $byCode !== $byEmail && ($byEmail !== null || ($clean['email'] !== null && $people[$byCode]['email'] !== null)
                || ($sameName && SheetReader::plain((string) $clean['last_name']) !== SheetReader::plain($people[$byCode]['last_name'])));

            if ($isOther) {
                $others[$number] = 'El código es de otra persona. Corrige el código o el correo.';
            } elseif (($id = $byEmail ?? $byCode) !== null) {
                $ids[$number] = $id;
            }
        }

        return [$ids, $others];
    }

    /**
     * @param  array<int, array<string, string>>  $rows
     * @param  array<int, list<string>>  $problems  lo que ya se sabe que está mal en cada fila
     * @return array{array<int, array<string, string|null>>, array<int, array{row: int, name: string, message: string}>} por fila: las correctas, limpias, y las que no
     */
    private function check(array $rows, array $problems = []): array
    {
        $good = $errors = [];
        $birth = $this->people->asksBirthDate();

        foreach ($rows as $number => $data) {
            [$clean, $wrong] = PersonRules::check($data, Role::Student, $birth);
            [$own, $more] = $this->own->check('PERSON', self::ownOf($data), creating: true);
            $clean += ['own' => json_encode($own, JSON_THROW_ON_ERROR)];
            $wrong = [...array_values($wrong), ...array_values($more), ...$problems[$number] ?? []];

            if ($wrong === []) {
                $good[$number] = $clean;
            } else {
                $errors[$number] = self::error($number, $data, implode(' ', $wrong));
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
                    $errors[$number] = self::error($number, $clean, "$label ya lo usa otra persona de la institución.".($field === 'email' ? ' Si es la misma, dale el rol de alumno en su ficha.' : ''));
                    unset($good[$number]);
                } elseif (isset($seen[$value])) {
                    $errors[$number] = self::error($number, $clean, "$label se repite en la fila {$seen[$value]}.");
                    unset($good[$number]);
                } else {
                    $seen[$value] = $number;
                }
            }
        }

        return [$good, $errors];
    }

    /**
     * @param  array<int, array<string, string|null>>  $good
     * @param  array<int, array{row: int, name: string, message: string}>  $errors
     * @return array{ids: array<int, string>, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>} ids: por fila
     */
    private function create(array $good, array $errors, bool $onlyFit = false): array
    {
        $left = $this->plan->left('STUDENTS');
        if ($left !== null && count($good) > $left) {
            $onlyFit && $left > 0 || throw new ListTooLong(count($good), $left);
            foreach (array_slice($good, $left, null, true) as $number => $clean) {
                $errors[$number] = self::error($number, $clean, 'No cabe en el plan de tu institución.');
            }
            $good = array_slice($good, 0, $left, true);
        }

        $numbers = array_keys($good);
        $good = array_values($good);
        $result = $this->people->create(array_map(PersonRules::toPerson(...), $good), Role::Student);
        $this->own->save('PERSON', array_combine($result['ids'], array_map(fn (array $g): array => json_decode((string) $g['own'], true, flags: JSON_THROW_ON_ERROR), $good)));
        ksort($errors);

        $ids = $keys = [];
        foreach ($result['ids'] as $index => $id) {
            $ids[$numbers[$index]] = $id;
            if (isset($result['keys'][$id])) {
                $keys[] = ['name' => "{$good[$index]['last_name']}, {$good[$index]['first_name']}", 'code' => $good[$index]['code'], 'key' => $result['keys'][$id]];
            }
        }

        return ['ids' => $ids, 'errors' => array_values($errors), 'keys' => $keys];
    }

    /**
     * @param  array<string, string>  $data
     * @return array<string, string> los datos propios de una fila, por su id
     */
    public static function ownOf(array $data): array
    {
        $own = [];
        foreach ($data as $key => $value) {
            str_starts_with($key, 'own.') && $own[substr($key, 4)] = $value;
        }

        return $own;
    }

    private static function tidy(string $text): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', $text));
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
