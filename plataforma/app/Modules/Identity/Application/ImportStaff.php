<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\Placement;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\StudentSheet;
use App\Shared\Files\SheetReader;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Una lista de docentes y administradores: las filas correctas entran juntas y de las demás se dice qué corregir. */
final readonly class ImportStaff
{
    public function __construct(private StudentSheet $sheet, private People $people, private CurrentPerson $person, private Plan $plan, private Placement $placement, private OwnFields $own) {}

    /** @return array{created: int, known: int, sections: list<never>, courses: list<array{title: string, added: int}>, errors: list<array{row: int, name: string, message: string}>, keys: list<never>} */
    public function __invoke(string $path, string $extension): array
    {
        $rows = $this->sheet->read($path, $extension, array_column($this->own->all('PERSON'), 'name', 'id'), staff: true);

        return DB::transaction(function () use ($rows): array {
            $roles = $this->roles();
            $asked = array_map(fn (array $r): array => ['section' => '', 'course' => trim($r['course'] ?? '')], $rows);
            $lost = $this->placement->problems(array_filter($asked, fn (array $a): bool => $a['course'] !== ''));
            $mayAssign = $this->person->may(Permission::Roles->value);
            $mayEdit = $this->person->may(Permission::EditCourses->value);
            $left = $this->plan->left('TEACHERS');
            /** @var array<string, int> $seen */
            $seen = [];
            $good = $errors = [];
            foreach ($rows as $row => $data) {
                $role = $roles[SheetReader::plain($data['role'] ?? '')] ?? null;
                $base = Role::from($role->base_role ?? Role::Teacher->value);
                [$clean, $wrong] = PersonRules::check($data, $base);
                [$own, $more] = $this->own->check('PERSON', ImportStudents::ownOf($data), creating: true);
                $wrong = [...array_values($wrong), ...array_values($more), ...$lost[$row] ?? []];
                if ($role === null) {
                    $wrong[] = trim($data['role'] ?? '') === '' ? 'Escribe su rol.' : "No hay un rol que se llame «{$data['role']}». Están: ".implode(', ', array_unique(array_map(fn (stdClass $r): string => $r->name, $roles))).'.';
                } elseif (! $mayAssign && ! ($role->is_system && $base === Role::Teacher)) {
                    // Con un archivo no se da lo que no se podría dar desde la pantalla
                    $wrong[] = 'Tu rol solo permite agregar docentes, con el rol «Docente».';
                }
                $asked[$row]['course'] === '' || $mayEdit || $wrong[] = 'Tu rol no permite elegir quién dicta un curso.';
                $email = (string) $clean['email'];
                if ($wrong === [] && isset($seen[$email])) {
                    $wrong[] = "El correo se repite en la fila {$seen[$email]}.";
                } elseif ($wrong === [] && DB::table('users')->where('email', $email)->exists()) {
                    $wrong[] = 'Ese correo ya lo usa alguien de la institución. Si es la misma persona, dale el otro rol en su ficha.';
                } elseif ($wrong === [] && $clean['document_number'] !== null && DB::table('users')->where('document_type', $clean['document_type'])->where('document_number', $clean['document_number'])->exists()) {
                    $wrong[] = 'Ese documento ya lo tiene otra persona de la institución.';
                } elseif ($wrong === [] && $base === Role::Teacher && $left !== null && $left-- < 1) {
                    $wrong[] = 'No cabe en el plan de tu institución.';
                }
                if ($wrong !== [] || $role === null) {
                    $errors[] = ['row' => $row, 'name' => trim("{$data['first_name']} {$data['last_name']}"), 'message' => implode(' ', $wrong)];

                    continue;
                }
                $seen[$email] = $row;
                $good[$role->id][$row] = ['person' => PersonRules::toPerson($clean), 'own' => $own, 'role' => $base];
            }
            $who = [];
            foreach ($good as $roleId => $some) {
                ['ids' => $ids] = $this->people->create(array_column($some, 'person'), array_values($some)[0]['role'], (string) $roleId);
                $who += array_combine(array_keys($some), $ids);
                $this->own->save('PERSON', array_combine($ids, array_column($some, 'own')));
            }

            return ['created' => count($who), 'known' => 0, 'sections' => [], 'courses' => $this->placement->teach($asked, $who), 'errors' => $errors, 'keys' => []];
        });
    }

    /** @return array<string, stdClass> por su nombre, sin tildes ni mayúsculas; «Docente» y «Administrador» valen siempre */
    private function roles(): array
    {
        $found = [];
        foreach (DB::table('roles')->whereIn('base_role', [Role::Teacher->value, Role::Administrator->value])->orderBy('is_system')->get(['id', 'name', 'base_role', 'is_system']) as $role) {
            $found[SheetReader::plain($role->name)] = $role;
            if ($role->is_system) {
                $found[$role->base_role === Role::Teacher->value ? 'docente' : 'administrador'] ??= $role;
            }
        }

        return $found;
    }
}
