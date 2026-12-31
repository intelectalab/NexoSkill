<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Application\Contracts\Placement;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Modules\Identity\Application\Families;
use App\Modules\Identity\Application\ImportStaff;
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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Solo para el administrador de la institución. */
final readonly class PeopleController
{
    public function __construct(private PersonList $list, private People $people, private Families $families, private Roles $roles, private OwnFields $own) {}

    /** Todas las personas en una sola lista, con sus filtros. Sin el permiso de roles no se ven las cuentas de administradores. */
    public function index(Request $request): JsonResponse
    {
        $request->validate(['role' => ['nullable', Rule::enum(Role::class)], 'q' => ['nullable', 'string', 'max:100'], 'pending' => ['nullable', 'boolean'], 'role_id' => ['nullable', 'uuid'],
            'status' => ['nullable', 'in:INVITED,ACTIVE,SUSPENDED'], 'seen' => ['nullable', 'in:NEVER,30,90,180'], 'since' => ['nullable', 'date_format:Y-m-d'],
            'own' => ['nullable', 'array', 'max:20'], 'own.*' => ['string', 'max:100'], 'sort' => ['nullable', Rule::in(array_keys(PersonList::SORTS))], 'down' => ['nullable', 'boolean'], 'per' => ['nullable', 'in:25,200']]);
        $role = $request->filled('role') ? Role::from($request->string('role')->value()) : null;
        $text = fn (string $name): ?string => $request->string($name)->value() ?: null;
        /** @var array<string, string> $own */
        $own = array_filter((array) $request->input('own', []), fn (mixed $v, mixed $id): bool => is_string($v) && $v !== '' && Str::isUuid($id), ARRAY_FILTER_USE_BOTH);
        $page = $this->list->search($role, $request->string('q')->squish()->value(), $role === Role::Parent && $request->boolean('pending'), [
            'role_id' => $text('role_id'), 'status' => $text('status'), 'seen' => $text('seen'), 'since' => $text('since'), 'own' => $own, 'admins' => Authenticate::person($request)->may(Permission::Roles) || $role !== null,
            'sort' => $text('sort'), 'down' => $request->boolean('down'), 'per' => $request->integer('per', 25),
        ]);
        $ids = array_column($page->items(), 'id');
        $children = $this->families->of(array_column(array_filter($page->items(), fn (stdClass $r): bool => $r->base_role === Role::Parent->value), 'id'));
        $values = $this->own->of('PERSON', $ids);

        return new JsonResponse([
            'data' => array_map(fn (stdClass $row): array => self::present($row, $children[$row->id] ?? [], $values[$row->id] ?? []), $page->items()),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['role' => ['required', Rule::enum(Role::class)]]);
        $role = Role::from($request->string('role')->value());
        self::guard($request, $role->value);
        $roleId = $this->chosenRole($request, $role);
        [$clean, $own] = $this->clean($request, $role, creating: true);

        ['ids' => [$id], 'keys' => $keys] = self::unique(fn (): array => DB::transaction(function () use ($clean, $own, $role, $roleId): array {
            $made = $this->people->create([PersonRules::toPerson($clean)], $role, $roleId);
            $this->own->save('PERSON', [$made['ids'][0] => $own]);

            return $made;
        }));

        return new JsonResponse(['data' => $this->shown($id), 'key' => $keys[$id] ?? null], 201);
    }

    public function update(Request $request, string $person): JsonResponse
    {
        $row = $this->get($person);
        self::guard($request, $row->base_role, $person);
        // De quien estudia y además enseña se guardan también sus datos de alumno
        $staff = Role::from($row->base_role)->isStaff();
        $role = self::studies($row) ? Role::Student : Role::from($row->base_role);
        // Lo que el formulario no manda se queda como estaba
        $request->mergeIfMissing(['phone' => $row->phone, 'document_type' => $row->document_type, 'document_number' => $row->document_number]);
        $staff && $role === Role::Student && $request->mergeIfMissing(['code' => $row->student_code, 'birth_date' => $row->birth_date]);
        [$clean, $own] = $this->clean($request, $role, staff: $staff);
        self::unique(fn () => DB::transaction(function () use ($person, $role, $clean, $own): void {
            $this->people->update($person, $role, $clean);
            $this->own->save('PERSON', [$person => $own]);
        }));

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    /** En qué cursos está, y qué es en cada uno. */
    public function courses(string $person, Placement $placement): JsonResponse
    {
        $this->get($person);

        return new JsonResponse(['data' => $placement->whereIs($person)]);
    }

    public function importStaff(Request $request, ImportStaff $import): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:2048', 'extensions:xlsx,csv']], ['file.*' => 'Sube un archivo de Excel (.xlsx) o CSV, de hasta 2 MB.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        try {
            return new JsonResponse(['data' => $import($file->getPathname(), mb_strtolower($file->getClientOriginalExtension()))]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['file' => 'Un correo o un documento de la lista ya lo usa otra persona, o se repite.']);
        }
    }

    public function staffTemplate(StudentSheet $sheet): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'plantilla');
        $sheet->staffTemplate($path, array_column($this->own->all('PERSON'), 'name'));

        return response()->download($path, 'plantilla-personal.xlsx')->deleteFileAfterSend();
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
        abort_unless(self::studies($this->get($person)), 404);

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

    public function import(Request $request, ImportStudents $import, CurrentPerson $me): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'max:2048', 'extensions:xlsx,csv'],
            'signed' => ['accepted'],
        ], ['file.*' => 'Sube un archivo de Excel (.xlsx) o CSV, de hasta 2 MB.', 'signed.*' => 'Confirma que tienes las autorizaciones firmadas.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        // Se pregunta solo a quien puede elegir; los demás cobran por módulos
        $pay = $request->filled('charge') || ! HandPay::mayChoose($me) ? HandPay::of($request, $me) : null;

        try {
            return new JsonResponse(['data' => $import($file->getPathname(), mb_strtolower($file->getClientOriginalExtension()), $request->boolean('only_fit'), $request->boolean('free'), $pay)]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['file' => 'Alguien agregó a uno de estos alumnos al mismo tiempo. Sube la lista otra vez.']);
        }
    }

    public function template(Request $request, StudentSheet $sheet): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'plantilla');
        $sheet->template($path, places: $request->query('places') !== '0', minors: $this->people->asksBirthDate(), own: array_column($this->own->all('PERSON'), 'name'));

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

    /** Le suma el rol de docente a un alumno, o el de alumno a alguien del personal. */
    public function giveRole(Request $request, string $person): JsonResponse
    {
        $this->get($person);
        $request->validate(['role' => ['required', Rule::in([Role::Teacher->value, Role::Student->value])], 'birth_date' => ['nullable', 'date_format:Y-m-d', 'before:today', 'after:1900-01-01']],
            ['role.*' => 'Elige un rol.', 'birth_date.*' => 'La fecha de nacimiento no es válida.']);
        $this->roles->give($person, Role::from($request->string('role')->value()), $request->string('birth_date')->value() ?: null);

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    public function takeRole(string $person, string $role): JsonResponse
    {
        $this->get($person);
        $this->roles->take($person, Role::tryFrom($role) ?? abort(404));

        return new JsonResponse(['data' => $this->shown($person)]);
    }

    private static function studies(stdClass $row): bool
    {
        return array_any(json_decode($row->roles, true, flags: JSON_THROW_ON_ERROR), fn (array $r): bool => $r['role'] === Role::Student->value);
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

    /** @return array{array<string, string|null>, array<string, string|null>} sus datos y los propios de la institución */
    private function clean(Request $request, Role $role, bool $creating = false, bool $staff = false): array
    {
        [$clean, $errors] = PersonRules::check($request->all(), $role, $this->people->asksBirthDate(), $staff);
        [$own, $more] = $this->own->check('PERSON', $request->input('own'), $creating);

        return $errors + $more === [] ? [$clean, $own] : throw ValidationException::withMessages($errors + $more);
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
                : (str_contains($e->getMessage(), 'document_number_key') ? ['document_number' => 'Ese documento ya lo tiene otra persona de la institución.'] : ['email' => 'Ese correo ya lo usa alguien de la institución. Si es la misma persona, búscala y dale el otro rol en su ficha.']));
        }
    }

    /** @return array<string, mixed> */
    private function shown(string $id): array
    {
        $row = $this->get($id);

        return self::present($row, $row->base_role === Role::Parent->value ? $this->families->of([$id])[$id] ?? [] : [], $this->own->of('PERSON', [$id])[$id] ?? []);
    }

    /**
     * @param  list<array<string, mixed>>  $children
     * @param  array<string, string>  $own
     * @return array<string, mixed>
     */
    private static function present(stdClass $row, array $children, array $own): array
    {
        return [
            'id' => $row->id, 'first_name' => $row->first_name, 'last_name' => $row->last_name, 'email' => $row->email,
            'code' => $row->student_code, 'birth_date' => $row->birth_date, 'role' => $row->base_role, 'role_id' => $row->role_id, 'role_name' => $row->role_name, 'roles' => json_decode($row->roles, true, flags: JSON_THROW_ON_ERROR), 'status' => $row->status,
            'needs_authorization' => $row->needs_authorization, 'last_login_at' => $row->last_login_at,
            'guardian' => $row->guardian_name === null ? null : ['name' => $row->guardian_name, 'relationship' => $row->guardian_relationship, 'document' => $row->guardian_document],
            'children' => $children, 'phone' => $row->phone, 'phone_full' => $row->phone_full, 'document_type' => $row->document_type, 'document_number' => $row->document_number, 'last_seen_at' => $row->last_seen_at, 'created_at' => $row->created_at, 'own' => (object) $own,
        ];
    }
}
