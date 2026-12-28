<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Application\Families;
use App\Modules\Identity\Application\ImportStudents;
use App\Modules\Identity\Application\People;
use App\Modules\Identity\Application\PersonRules;
use App\Modules\Identity\Application\Roles;
use App\Modules\Identity\Domain\Guardian;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\PersonList;
use App\Modules\Identity\Infrastructure\StudentSheet;
use App\Shared\Files\UnreadableFile;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Solo para el administrador de la institución. */
final readonly class PeopleController
{
    public function __construct(private PersonList $list, private People $people, private Families $families, private Roles $roles) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['role' => ['required', Rule::enum(Role::class)], 'q' => ['nullable', 'string', 'max:100'], 'pending' => ['nullable', 'boolean']]);
        $role = Role::from($request->string('role')->value());
        $page = $this->list->search($role, $request->string('q')->squish()->value(), $role === Role::Parent && $request->boolean('pending'));
        $children = $role === Role::Parent ? $this->families->of(array_column($page->items(), 'id')) : [];

        return new JsonResponse([
            'data' => array_map(fn (stdClass $row): array => self::present($row, $children[$row->id] ?? []), $page->items()),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['role' => ['required', Rule::enum(Role::class)]]);
        $role = Role::from($request->string('role')->value());
        self::guard($request, $role->value);
        $roleId = $this->chosenRole($request, $role);
        $person = PersonRules::toPerson(self::clean($request, $role));

        ['ids' => [$id], 'keys' => $keys] = self::unique(fn (): array => $this->people->create([$person], $role, $roleId));

        return new JsonResponse(['data' => $this->shown($id), 'key' => $keys[$id] ?? null], 201);
    }

    public function update(Request $request, string $person): JsonResponse
    {
        $role = Role::from($this->get($person)->base_role);
        self::guard($request, $role->value, $person);
        $data = self::clean($request, $role);
        self::unique(fn () => $this->people->update($person, $role, $data));

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function suspend(Request $request, string $person): JsonResponse
    {
        // Así siempre queda al menos un administrador: quien hace la petición
        if ($person === Authenticate::person($request)->id) {
            return new JsonResponse(['code' => 'OWN_ACCOUNT', 'message' => 'No puedes suspender tu propia cuenta.'], 422);
        }

        self::guard($request, $this->get($person)->base_role);
        $this->people->suspend($person);

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function reactivate(Request $request, string $person): JsonResponse
    {
        self::guard($request, $this->get($person)->base_role);
        $this->people->reactivate($person);

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function renewAccess(Request $request, string $person): JsonResponse
    {
        $row = $this->get($person);
        self::guard($request, $row->base_role);

        if ($row->status === 'SUSPENDED') {
            return new JsonResponse(['code' => 'ACCOUNT_SUSPENDED', 'message' => 'Reactiva la cuenta primero.'], 422);
        }

        if ($row->needs_authorization) {
            return new JsonResponse(['code' => 'NEEDS_AUTHORIZATION', 'message' => 'Registra primero la autorización de su apoderado.'], 422);
        }

        return new JsonResponse(['key' => $this->people->renewAccess($person)]);
    }

    public function forgetPhone(Request $request, string $person): JsonResponse
    {
        $row = $this->get($person);
        abort_unless($row->base_role === Role::Administrator->value, 404);
        self::guard($request, $row->base_role);

        // El propio no: bastaría una sesión abierta en un equipo ajeno para quitarle el segundo paso
        if ($person === Authenticate::person($request)->id) {
            return new JsonResponse(['code' => 'OWN_ACCOUNT', 'message' => 'Tu teléfono lo puede quitar otro administrador o el equipo de NexoSkill.'], 422);
        }

        if ($row->status !== 'ACTIVE') {
            return new JsonResponse(['code' => 'ACCOUNT_NOT_ACTIVE', 'message' => 'Su cuenta no está activa.'], 422);
        }

        $this->people->forgetPhone($person);

        return new JsonResponse(null, 204);
    }

    public function authorizeMinor(Request $request, string $person): JsonResponse
    {
        abort_unless($this->get($person)->base_role === Role::Student->value, 404);

        $request->merge(['guardian_relationship' => mb_strtoupper($request->string('guardian_relationship')->value())]);
        $request->validate([
            'guardian_name' => ['required', 'string', 'max:120'],
            'guardian_relationship' => ['required', Rule::in(Guardian::RELATIONSHIPS)],
            'guardian_document' => ['required', 'string', 'regex:/^[A-Za-z0-9-]{6,20}$/D'],
            'signed' => ['accepted'],
        ], [
            'guardian_name.*' => 'Escribe el nombre del apoderado.',
            'guardian_relationship.*' => 'Elige el parentesco.',
            'guardian_document.*' => 'Escribe el documento, de 6 a 20 letras o números.',
            'signed.*' => 'Confirma que tienes la autorización firmada.',
        ]);

        $this->people->registerAuthorization($person, new Guardian(
            $request->string('guardian_name')->squish()->value(),
            $request->string('guardian_relationship')->value(),
            $request->string('guardian_document')->value(),
        ));

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function withdrawAuthorization(string $person): JsonResponse
    {
        $this->get($person);
        $this->people->withdrawAuthorization($person);

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function import(Request $request, ImportStudents $import): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'max:2048', 'extensions:xlsx,csv'],
            'signed' => ['accepted'],
        ], ['file.*' => 'Sube un archivo de Excel (.xlsx) o CSV, de hasta 2 MB.', 'signed.*' => 'Confirma que tienes las autorizaciones firmadas.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        try {
            return new JsonResponse(['data' => $import($file->getPathname(), mb_strtolower($file->getClientOriginalExtension()), $request->boolean('only_fit'))]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['file' => 'Alguien agregó a uno de estos alumnos al mismo tiempo. Sube la lista otra vez.']);
        }
    }

    public function template(Request $request, StudentSheet $sheet): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'plantilla');
        $sheet->template($path, places: $request->query('places') !== '0');

        return response()->download($path, 'plantilla-alumnos.xlsx')->deleteFileAfterSend();
    }

    /** El vínculo queda por confirmar: hasta entonces la familia no ve nada del alumno. */
    public function addChild(Request $request, string $person): JsonResponse
    {
        $this->family($person);
        $request->validate(['student_id' => ['required', 'uuid'], 'relationship' => ['required', Rule::in(Guardian::RELATIONSHIPS)]],
            ['student_id.*' => 'Elige al alumno.', 'relationship.*' => 'Elige el parentesco.']);
        $this->families->link($person, $request->string('student_id')->value(), $request->string('relationship')->value());

        return new JsonResponse(['data' => $this->shown($person)], 201);
    }

    public function confirmChild(string $person, string $student): JsonResponse
    {
        $this->family($person);
        $this->families->confirm($person, $student);

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function removeChild(string $person, string $student): JsonResponse
    {
        $this->family($person);
        $this->families->unlink($person, $student);

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function changeRole(Request $request, string $person): JsonResponse
    {
        $this->get($person);
        $this->roles->assign($person, $request->string('role_id')->value());

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    /** Quien puede agregar personas pero no dar roles no llega a las cuentas de administradores: con una podría darse todo. La suya sí la edita. */
    private static function guard(Request $request, string $role, ?string $own = null): void
    {
        $me = Authenticate::person($request);
        abort_if($role === Role::Administrator->value && $own !== $me->id && ! $me->may(Permission::Roles), 403, 'Tu rol no permite cambiar cuentas de administradores.');
    }

    private function chosenRole(Request $request, Role $role): ?string
    {
        if (! $request->filled('role_id')) {
            return null;
        }
        abort_unless(Authenticate::person($request)->may(Permission::Roles), 403, 'Tu rol no permite elegir el rol de otras personas.');
        $chosen = $this->roles->ofStaff($request->string('role_id')->value());

        return $chosen->base_role === $role->value ? $chosen->id : throw ValidationException::withMessages(['role_id' => 'Ese rol es de otro tipo de cuenta.']);
    }

    private function family(string $id): void
    {
        abort_unless($this->get($id)->base_role === Role::Parent->value, 404);
    }

    /** Una persona de otra institución no existe aquí: la base no la muestra. */
    private function get(string $id): stdClass
    {
        return $this->list->find($id) ?? abort(404);
    }

    /** @return array<string, string|null> */
    private static function clean(Request $request, Role $role): array
    {
        [$clean, $errors] = PersonRules::check($request->all(), $role);

        return $errors === [] ? $clean : throw ValidationException::withMessages($errors);
    }

    /**
     * @template T
     *
     * @param  callable(): T  $save
     * @return T
     */
    private static function unique(callable $save): mixed
    {
        try {
            return $save();
        } catch (UniqueConstraintViolationException $e) {
            throw ValidationException::withMessages(str_contains($e->getMessage(), 'student_code')
                ? ['code' => 'Ese código ya lo usa otra persona de la institución.']
                : ['email' => 'Ese correo ya lo usa otra persona de la institución.']);
        }
    }

    /** @return array<string, mixed> */
    private function shown(string $id): array
    {
        $row = $this->get($id);

        return self::present($row, $row->base_role === Role::Parent->value ? $this->families->of([$id])[$id] ?? [] : []);
    }

    /**
     * @param  list<array<string, mixed>>  $children
     * @return array<string, mixed>
     */
    private static function present(stdClass $row, array $children): array
    {
        return [
            'id' => $row->id, 'first_name' => $row->first_name, 'last_name' => $row->last_name, 'email' => $row->email,
            'code' => $row->student_code, 'birth_date' => $row->birth_date, 'role' => $row->base_role, 'role_id' => $row->role_id, 'role_name' => $row->role_name, 'status' => $row->status,
            'needs_authorization' => $row->needs_authorization, 'last_login_at' => $row->last_login_at,
            'guardian' => $row->guardian_name === null ? null : ['name' => $row->guardian_name, 'relationship' => $row->guardian_relationship, 'document' => $row->guardian_document],
            'children' => $children,
        ];
    }
}
