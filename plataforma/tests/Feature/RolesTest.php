<?php

declare(strict_types=1);

use App\Modules\Identity\Application\AuditSentences;
use App\Modules\Identity\Domain\Permission;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Symfony\Component\Finder\Finder;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'segunda' => 'COORDINATOR', 'luis' => 'STUDENT', 'rosa' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->role = fn (string $name) => collect($this->school->call('GET', '/roles')->assertOk()->json('data'))->firstWhere('name', $name);
    /** Crea un rol con esos permisos y se lo da a alguien. */
    $this->give = function (string $who, string $base, array $permissions): string {
        $id = $this->school->call('POST', '/roles', ['name' => "Rol de $who", 'base_role' => $base, 'permissions' => $permissions])->assertCreated()->json('created');
        $this->school->call('PUT', "/people/{$this->$who}/role", ['role_id' => $id])->assertOk()->assertJsonPath('data.role_name', "Rol de $who");

        return $id;
    };
    ($this->as)('admin');
});

it('el catálogo del código es el de la base', function (): void {
    $inCode = collect(Permission::cases())->mapWithKeys(fn (Permission $p): array => [$p->value => $p->label()])->sortKeys()->all();
    expect(DB::table('permissions')->pluck('name', 'code')->sortKeys()->all())->toBe($inCode);
});

it('cada ruta del personal que cambia algo pide un permiso', function (): void {
    // Lo que no cambia nada de la institución, o es de cada quien en su propio espacio
    $free = ['POST api/v1/files', 'POST api/v1/text-files', 'POST api/v1/text-files/bring', 'POST api/v1/text-files/copy/{picture}', 'POST api/v1/questions/preview', 'POST api/v1/formulas/line', 'POST api/v1/notices/read', 'PUT api/v1/me/notices', 'PUT api/v1/me/password', 'POST api/v1/announcements/{announcement}/ack', 'POST api/v1/announcements/{announcement}/close',
        'POST api/v1/support', 'POST api/v1/support/{ticket}', 'POST api/v1/support/{ticket}/solved', 'POST api/v1/support/{ticket}/rating', 'POST api/v1/support/{ticket}/visit', 'DELETE api/v1/support/{ticket}/visit', 'PUT api/v1/panel/layout', 'POST api/v1/calendar/link', 'DELETE api/v1/calendar/link',
        'POST api/v1/courses/{course}/scorm/{package}/open', 'POST api/v1/courses/{course}/items/{item}/tool', 'POST api/v1/ai/credits/requests'];
    $missing = [];
    foreach (Route::getRoutes() as $route) {
        $middleware = implode(' ', array_map(strval(...), $route->gatherMiddleware()));
        $isStaff = preg_match('/(?:person|Authenticate)(?::[A-Z,]*(?:TEACHER|COORDINATOR)|(?= |$))/', $middleware) === 1;
        $line = $route->methods()[0].' '.$route->uri();
        // La cuenta personal de un docente es solo suya: no tiene roles que recortar
        // En los foros, muros y videoclases cada quien escribe lo suyo; quien modera se decide por curso
        if (! str_starts_with($route->uri(), 'api/v1/') || $route->methods()[0] === 'GET' || ! $isStaff || str_contains($middleware, 'may:') || preg_match('/personal|PersonalAccount/', $middleware) === 1 || in_array($line, $free, true) || str_contains((string) $route->getActionName(), 'Participation')) {
            continue;
        }
        $missing[] = $line;
    }
    expect($missing)->toBe([]);
});

it('cada acción de la auditoría tiene su frase', function (): void {
    $found = [];
    foreach (Finder::create()->files()->in(app_path('Modules'))->name('*.php')->notName('AuditSentences.php') as $file) {
        preg_match_all("/'((?:person|family|course|institution|classroom|certificate|question|role|group|schedule|announcement|grade|mock|campus|support|complaint|sale|guests|presentation|transfer)\\.[a-z_]+)'/", $file->getContents(), $m);
        array_push($found, ...$m[1]);
    }
    $isAction = fn (string $a): bool => ! in_array($a, ['institution.manage', 'support.manage', 'support.all', 'support.setup'], true);
    expect(array_values(array_diff(array_filter(array_unique($found), $isAction), array_keys(AuditSentences::ALL))))->toBe([])
        ->and(count($found))->toBeGreaterThan(40);
});

it('quien no tiene el permiso no puede, y al devolvérselo puede de inmediato', function (): void {
    $id = ($this->give)('docente', 'TEACHER', ['grades.change']);

    ($this->as)('docente');
    $this->school->call('GET', '/session')->assertJsonPath('data.permissions', ['grades.change'])->assertJsonPath('data.role_name', 'Rol de docente');
    $this->school->call('GET', '/courses')->assertOk();
    $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->assertForbidden()->assertJsonPath('code', 'FORBIDDEN');
    $this->school->call('GET', '/follow-up')->assertForbidden();
    $this->school->call('POST', '/calendar/events', [])->assertForbidden();

    ($this->as)('admin');
    $this->school->call('PUT', "/roles/$id", ['name' => 'Docente titular', 'permissions' => ['courses.create', 'courses.edit', 'grades.change', 'people.manage']])->assertOk();
    // Un permiso de administrador no se le puede dar a un docente
    expect(($this->role)('Docente titular')['permissions'])->toBe(['courses.create', 'courses.edit', 'grades.change']);
    ($this->as)('docente');
    $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->assertCreated();
    $this->school->call('GET', '/people?role=STUDENT')->assertForbidden();
});

it('el rol de docente de fábrica también se limita, y encenderlo todo lo deja sin límites', function (): void {
    $docente = ($this->role)('Docente');
    expect($docente['permissions'])->toHaveCount(14)->and($docente['people'])->toBe(1);
    $this->school->call('PUT', "/roles/{$docente['id']}", ['name' => 'Otro nombre', 'permissions' => []])->assertOk();
    // Conserva su nombre
    expect(($this->role)('Docente')['permissions'])->toBe([]);
    $this->school->call('PUT', "/roles/{$docente['id']}", ['name' => 'Docente', 'permissions' => $docente['permissions']])->assertOk();
    ($this->as)('docente');
    $this->school->call('GET', '/session')->assertJsonPath('data.permissions', null);
});

it('nadie se quita ni se da permisos a sí mismo, y el administrador de fábrica no se toca', function (): void {
    foreach (['Administrador', 'Alumno', 'Apoderado'] as $name) {
        $role = ($this->role)($name);
        expect($role['locked'])->toBeTrue();
        $this->school->call('PUT', "/roles/{$role['id']}", ['name' => $name, 'permissions' => []])->assertUnprocessable();
        $this->school->call('DELETE', "/roles/{$role['id']}")->assertUnprocessable();
    }
    $teacher = ($this->role)('Docente')['id'];
    $this->school->call('PUT', "/people/{$this->admin}/role", ['role_id' => $teacher])->assertUnprocessable();
    // Un alumno no pasa a ser personal, ni alguien del personal pasa a ser alumno
    $this->school->call('PUT', "/people/{$this->luis}/role", ['role_id' => $teacher])->assertUnprocessable();
    $this->school->call('PUT', "/people/{$this->docente}/role", ['role_id' => ($this->role)('Alumno')['id']])->assertUnprocessable();

    $id = ($this->give)('segunda', 'COORDINATOR', ['roles.manage']);
    ($this->as)('segunda');
    $this->school->call('PUT', "/roles/$id", ['name' => 'Todo', 'permissions' => ['roles.manage', 'people.manage']])->assertUnprocessable();
});

it('quien agrega personas sin poder dar roles no llega a las cuentas de administradores', function (): void {
    ($this->give)('segunda', 'COORDINATOR', ['people.manage']);
    ($this->as)('segunda');
    $this->school->call('GET', '/roles')->assertForbidden();
    $this->school->call('GET', '/audit')->assertForbidden();
    $this->school->call('PUT', '/institution/appearance', [])->assertForbidden();

    $new = ['first_name' => 'Eva', 'last_name' => 'Luna', 'email' => 'eva@ejemplo.test'];
    $this->school->call('POST', '/people', [...$new, 'role' => 'COORDINATOR'])->assertForbidden();
    $this->school->call('PUT', "/people/{$this->admin}", $new)->assertForbidden();
    foreach (['POST' => ['suspend', 'reactivate', 'access'], 'DELETE' => ['phone']] as $method => $paths) {
        foreach ($paths as $path) {
            $this->school->call($method, "/people/{$this->admin}/$path")->assertForbidden();
        }
    }
    $this->school->call('PUT', "/people/{$this->docente}/role", ['role_id' => (string) Str::uuid()])->assertForbidden();
    // Sus propios datos sí, y a los docentes también
    $this->school->call('PUT', "/people/{$this->segunda}", ['first_name' => 'Segunda', 'last_name' => 'Paz', 'email' => 'segunda@ejemplo.test'])->assertOk();
    $this->school->call('POST', '/people', [...$new, 'role' => 'TEACHER'])->assertCreated();
});

it('un docente pasa a administrador y sigue su camino con el teléfono; un rol en uso no se elimina', function (): void {
    $id = ($this->give)('docente', 'COORDINATOR', ['reports.view']);
    $this->school->call('DELETE', "/roles/$id")->assertUnprocessable();
    $this->school->call('DELETE', '/session');
    $this->school->signIn('docente@ejemplo.test')->assertOk()->assertJsonPath('data.second_step', true);

    ($this->as)('admin');
    $this->school->call('PUT', "/people/{$this->docente}/role", ['role_id' => ($this->role)('Docente')['id']])->assertOk()->assertJsonPath('data.role', 'TEACHER');
    $this->school->call('DELETE', "/roles/$id")->assertOk();
    expect(($this->role)('Rol de docente'))->toBeNull();
    // Dos con el mismo nombre no
    $this->school->call('POST', '/roles', ['name' => 'Docente', 'base_role' => 'TEACHER', 'permissions' => []])->assertUnprocessable()->assertJsonValidationErrors('name');
});

it('al agregar a alguien se elige su rol, del mismo tipo de cuenta', function (): void {
    $id = $this->school->call('POST', '/roles', ['name' => 'Auxiliar', 'base_role' => 'TEACHER', 'permissions' => ['attendance.take']])->json('created');
    $new = ['first_name' => 'Eva', 'last_name' => 'Luna', 'email' => 'eva@ejemplo.test', 'role_id' => $id];
    $this->school->call('POST', '/people', [...$new, 'role' => 'COORDINATOR'])->assertUnprocessable()->assertJsonValidationErrors('role_id');
    $this->school->call('POST', '/people', [...$new, 'role' => 'TEACHER'])->assertCreated()->assertJsonPath('data.role_name', 'Auxiliar');
});

it('los roles de otra institución no existen aquí', function (): void {
    $other = new School($this);
    $foreign = School::db()->table('roles')->where('tenant_id', $other->tenant)->where('name', 'Docente')->value('id');
    $this->school->call('PUT', "/roles/$foreign", ['name' => 'x', 'permissions' => []])->assertNotFound();
    $this->school->call('DELETE', "/roles/$foreign")->assertNotFound();
    $this->school->call('PUT', "/people/{$this->docente}/role", ['role_id' => $foreign])->assertUnprocessable();
});

it('la auditoría cuenta con palabras quién hizo qué, y se busca', function (): void {
    ($this->give)('docente', 'TEACHER', ['courses.create', 'courses.edit', 'courses.publish']);
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Uno', 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->school->call('GET', '/audit')->assertForbidden();

    ($this->as)('admin');
    $what = fn (string $query = ''): array => array_map(fn (array $r): string => "{$r['who']} {$r['what']}", $this->school->call('GET', "/audit$query")->assertOk()->json('data'));
    expect($what())->toBe(['Docente Prueba mostró a los alumnos lo último de «Álgebra»', 'Admin Prueba dio a Docente Prueba el rol «Rol de docente»', 'Admin Prueba creó el rol «Rol de docente»'])
        ->and($what('?group=courses'))->toHaveCount(1)
        // Al buscar a alguien salen también sus entradas y salidas
        ->and(array_filter($what('?q=admin'), fn (string $w): bool => str_contains($w, 'rol «')))->toHaveCount(2)
        ->and($what('?q=admin'))->toContain('Admin Prueba entró')->not->toContain('Docente Prueba mostró a los alumnos lo último de «Álgebra»')
        ->and($what('?day=2020-01-01'))->toBe([]);

    // Nada de otra institución
    $other = new School($this);
    $other->asAdmin();
    $other->call('GET', '/audit')->assertOk()->assertJsonPath('meta.total', 0);
});
