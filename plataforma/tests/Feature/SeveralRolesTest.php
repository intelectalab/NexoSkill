<?php

declare(strict_types=1);

use App\Modules\Courses\Domain\CourseRole;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Route::middleware(['institution', 'person:STUDENT,TEACHER,COORDINATOR'])->get('api/v1/probando-roles/{course}',
        fn (CurrentPerson $me): array => ['role' => $me->role(), 'base' => DB::scalar('select app.role()')]);
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'eva' => 'STUDENT', 'docente' => 'TEACHER', 'madre' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->go = fn (string $method, string $path, array $data = []) => $this->school->call($method, $path, $data);
    $this->as = fn (string $who) => ($this->go)('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->give = fn (string $who, string $role, array $more = []) => ($this->go)('POST', "/people/{$this->$who}/roles", ['role' => $role, ...$more]);
    $this->has = fn (string $who): array => School::db()->table('user_roles as x')->join('roles as r', 'r.id', '=', 'x.role_id')->where('x.user_id', $this->$who)->orderBy('r.base_role')->pluck('r.base_role')->all();
    /** Eva: dicta A y estudia B. */
    $this->both = function (): void {
        ($this->give)('eva', 'TEACHER')->assertOk();
        foreach (['a' => 'Álgebra', 'b' => 'Biología'] as $key => $title) {
            $course = ($this->go)('POST', '/courses', ['title' => $title])->assertCreated()->json('data');
            $this->$key = $course['id'];
            ($this->go)('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'LABEL', 'title' => 'Hola', 'text' => 'Hola a todos'])->assertCreated();
            ($this->go)('POST', "/courses/{$this->$key}/publish")->assertOk();
        }
        ($this->go)('PUT', "/courses/{$this->a}/teachers", ['teacher_ids' => [$this->eva]])->assertNoContent();
        ($this->go)('POST', "/courses/{$this->b}/participants", ['student_ids' => [$this->eva]])->assertOk();
        ($this->as)('eva');
    };
    ($this->as)('admin');
});

it('con los dos roles la fila los muestra y sale en las dos pestañas, una vez en cada una', function (): void {
    ($this->give)('eva', 'TEACHER')->assertOk()->assertJsonPath('data.roles.0.role', 'STUDENT')->assertJsonPath('data.roles.1.role', 'TEACHER');

    foreach (['STUDENT', 'TEACHER'] as $role) {
        $rows = array_values(array_filter(($this->go)('GET', "/people?role=$role")->assertOk()->json('data'), fn (array $p): bool => $p['id'] === $this->eva));
        expect($rows)->toHaveCount(1)->and(array_column($rows[0]['roles'], 'name'))->toBe(['Alumno', 'Docente']);
    }
    expect(array_count_values(array_column(($this->go)('GET', '/people')->json('data'), 'id'))[$this->eva])->toBe(1);
    $teacher = School::db()->table('roles')->where('tenant_id', $this->school->tenant)->where('base_role', 'TEACHER')->value('id');
    expect(($this->go)('GET', "/people?role_id=$teacher")->json('meta.total'))->toBe(2);
    // Pedirlo otra vez no lo repite, y queda en la auditoría
    ($this->give)('eva', 'TEACHER')->assertOk();
    expect(($this->has)('eva'))->toBe(['STUDENT', 'TEACHER'])->and(array_count_values($this->school->audit($this->eva))['person.role_given'])->toBe(1);
});

it('edita el curso que dicta y ve como alumna el que estudia, sin poder editarlo', function (): void {
    ($this->both)();

    ($this->go)('GET', '/session')->assertJsonPath('data.role', 'TEACHER')->assertJsonCount(2, 'data.roles');
    ($this->go)('PUT', "/courses/{$this->a}", ['title' => 'Álgebra 2'])->assertSuccessful();
    ($this->go)('GET', "/courses/{$this->b}")->assertForbidden();
    ($this->go)('PUT', "/courses/{$this->b}", ['title' => 'Mío'])->assertForbidden();
    ($this->go)('POST', "/courses/{$this->b}/publish")->assertForbidden();
    // Lo de alumna abre igual, sin cambiar de vista
    ($this->go)('GET', "/learn/courses/{$this->b}")->assertOk();
    ($this->go)('GET', "/learn/courses/{$this->a}")->assertNotFound();

    ($this->go)('GET', '/me/places')->assertOk()->assertJsonPath('data.teaches.0.id', $this->a)->assertJsonPath('data.studies', [['id' => $this->b, 'title' => 'Biología']])->assertJsonCount(1, 'data.teaches');

    // Con el de alumna sigue sin poder editar el que estudia, y conserva el que dicta
    ($this->go)('PUT', '/session/role', ['role' => 'STUDENT'])->assertOk()->assertJsonPath('data.role', 'STUDENT')->assertJsonPath('data.role_name', 'Alumno');
    ($this->go)('GET', '/session')->assertJsonPath('data.role', 'STUDENT');
    ($this->go)('PUT', "/courses/{$this->b}", ['title' => 'Mío'])->assertForbidden();
    ($this->go)('PUT', "/courses/{$this->a}", ['title' => 'Álgebra 3'])->assertSuccessful();
    // Nada de administración, con ninguno de los dos
    ($this->go)('GET', '/people')->assertForbidden();
});

it('en lo que comparten docentes y alumnos decide el curso, no la vista abierta', function (): void {
    ($this->both)();
    foreach (['TEACHER', 'STUDENT'] as $view) {
        ($this->go)('PUT', '/session/role', ['role' => $view])->assertOk();
        ($this->go)('GET', "/probando-roles/{$this->a}")->assertOk()->assertExactJson(['role' => 'TEACHER', 'base' => 'TEACHER']);
        ($this->go)('GET', "/probando-roles/{$this->b}")->assertOk()->assertExactJson(['role' => 'STUDENT', 'base' => 'STUDENT']);
    }
});

it('elegir a quien solo es alumno avisa y no guarda; con el rol dado ahí mismo, sí', function (): void {
    $course = ($this->go)('POST', '/courses', ['title' => 'Álgebra'])->json('data.id');
    $found = collect(($this->go)('GET', '/course-people?role=TEACHER&q=prueba')->json('data'))->keyBy('id');
    expect($found[$this->eva]['needs_role'])->toBeTrue()->and($found[$this->docente])->not->toHaveKey('needs_role')->and($found->has($this->madre))->toBeFalse();

    ($this->go)('PUT', "/courses/$course/teachers", ['teacher_ids' => [$this->docente, $this->eva]])->assertUnprocessable()
        ->assertJsonPath('code', 'NEEDS_ROLE')->assertJsonPath('people', [['id' => $this->eva, 'name' => 'Eva Prueba']]);
    ($this->go)('PUT', "/courses/$course/staff/{$this->eva}", ['role' => 'ASSISTANT'])->assertUnprocessable()->assertJsonPath('code', 'NEEDS_ROLE');
    ($this->go)('PUT', "/courses/$course/teachers", ['teacher_ids' => [$this->madre]])->assertUnprocessable()->assertJsonPath('code', 'NOT_STAFF');
    expect(School::db()->table('course_teachers')->where('course_id', $course)->count())->toBe(0);

    ($this->give)('eva', 'TEACHER')->assertOk();
    ($this->go)('PUT', "/courses/$course/staff/{$this->eva}", ['role' => 'ASSISTANT'])->assertNoContent();

    // Un docente no los ve al buscar: no puede dar roles
    ($this->give)('eva', 'STUDENT')->assertOk();
    ($this->as)('docente');
    expect(collect(($this->go)('GET', '/course-people?role=TEACHER&q=prueba')->json('data'))->whereNotNull('needs_role'))->toBeEmpty();
});

it('el papel en el curso sigue recortando: sin edición no lo muestra ni lo cambia', function (): void {
    ($this->both)();
    School::db()->table('course_teachers')->where('course_id', $this->a)->update(['role' => CourseRole::Assistant->value]);
    ($this->go)('GET', "/courses/{$this->a}")->assertOk();
    ($this->go)('PUT', "/courses/{$this->a}", ['title' => 'Otro'])->assertForbidden();
    ($this->go)('POST', "/courses/{$this->a}/publish")->assertForbidden();
});

it('al quitarle el de docente la sesión abierta lo pierde y conserva lo que estudia', function (): void {
    ($this->both)();
    $open = session('person');

    ($this->as)('admin');
    // Lo que estudia no se pierde por descuido
    ($this->go)('DELETE', "/people/{$this->eva}/roles/STUDENT")->assertUnprocessable();
    ($this->go)('DELETE', "/people/{$this->eva}/roles/TEACHER")->assertOk()->assertJsonCount(1, 'data.roles');
    expect(School::db()->table('course_teachers')->where('user_id', $this->eva)->count())->toBe(0);

    ($this->go)('DELETE', '/session');
    $this->withSession(['person' => $open]);
    ($this->go)('GET', '/session')->assertJsonPath('data.id', $this->eva)->assertJsonPath('data.role', 'STUDENT')->assertJsonMissingPath('data.roles');
    ($this->go)('PUT', "/courses/{$this->a}", ['title' => 'Otro'])->assertForbidden();
    ($this->go)('PUT', '/session/role', ['role' => 'TEACHER'])->assertForbidden();
    ($this->go)('GET', "/learn/courses/{$this->b}")->assertOk();
});

it('solo quien maneja los roles los da, y nadie a sí mismo', function (): void {
    ($this->go)('POST', "/people/{$this->admin}/roles", ['role' => 'STUDENT'])->assertUnprocessable();
    ($this->give)('madre', 'TEACHER')->assertUnprocessable();
    ($this->give)('eva', 'COORDINATOR')->assertUnprocessable();
    ($this->go)('DELETE', "/people/{$this->eva}/roles/STUDENT")->assertUnprocessable();

    $role = ($this->go)('POST', '/roles', ['name' => 'Secretaría', 'base_role' => 'COORDINATOR', 'permissions' => ['people.manage']])->json('created');
    $clerk = $this->school->person('COORDINATOR', 'clerk@ejemplo.test');
    ($this->go)('PUT', "/people/$clerk/role", ['role_id' => $role])->assertOk();
    foreach (['clerk', 'docente', 'eva'] as $who) {
        ($this->as)($who);
        ($this->give)('eva', 'TEACHER')->assertForbidden();
        ($this->go)('DELETE', "/people/{$this->docente}/roles/TEACHER")->assertForbidden();
        ($this->go)('PUT', '/session/role', ['role' => 'COORDINATOR'])->assertStatus($who === 'clerk' ? 200 : 403);
    }
    expect(($this->has)('eva'))->toBe(['STUDENT']);

    // La de otra institución no existe aquí
    $stranger = (new School($this))->person('STUDENT', 'lejos@ejemplo.test');
    ($this->as)('admin');
    ($this->go)('POST', "/people/$stranger/roles", ['role' => 'TEACHER'])->assertNotFound();
});

it('a un docente se le suma el de alumno con su fecha de nacimiento, y un menor no enseña', function (): void {
    School::asSystem(fn ($db) => $db->table('learner_profiles')->where('user_id', $this->docente)->update(['birth_date' => null]));
    ($this->give)('docente', 'STUDENT')->assertUnprocessable()->assertJsonValidationErrors('birth_date');
    ($this->give)('docente', 'STUDENT', ['birth_date' => now()->subYears(10)->toDateString()])->assertUnprocessable();
    ($this->give)('docente', 'STUDENT', ['birth_date' => '1990-05-04'])->assertOk()->assertJsonPath('data.needs_authorization', false);
    // Al corregir sus datos necesita el correo, como todo el personal, y no pierde los de alumno
    ($this->go)('PUT', "/people/{$this->docente}", ['first_name' => 'Iván', 'last_name' => 'Prueba', 'email' => '', 'code' => 'D-10'])->assertUnprocessable()->assertJsonValidationErrors('email');
    ($this->go)('PUT', "/people/{$this->docente}", ['first_name' => 'Iván', 'last_name' => 'Prueba', 'email' => 'docente@ejemplo.test'])->assertOk()->assertJsonPath('data.birth_date', '1990-05-04');

    $this->nina = $this->school->person('STUDENT', 'nina@ejemplo.test', birthDate: now()->subYears(12)->toDateString());
    ($this->give)('nina', 'TEACHER')->assertUnprocessable();
    $this->sin = $this->school->person('STUDENT', code: 'A-77');
    ($this->give)('sin', 'TEACHER')->assertUnprocessable();
});

it('quien administra y además estudia sigue necesitando el código de su teléfono', function (): void {
    $this->segunda = $this->school->person('COORDINATOR', 'segunda@ejemplo.test');
    ($this->give)('segunda', 'STUDENT')->assertOk();
    School::asSystem(fn ($db) => $db->table('user_credentials')->where('user_id', $this->segunda)->update(['two_factor_secret_enc' => null]));
    ($this->go)('DELETE', '/session');
    ($this->go)('POST', '/session', ['identifier' => 'segunda@ejemplo.test', 'password' => School::PASSWORD])->assertOk()->assertJsonPath('data.second_step', true);
    ($this->go)('GET', '/session')->assertJsonPath('data', null);

    School::asSystem(fn ($db) => $db->table('user_credentials')->where('user_id', $this->segunda)->update(['two_factor_secret_enc' => Crypt::encryptString(School::PHONE)]));
    ($this->as)('segunda');
    ($this->go)('GET', '/session')->assertJsonPath('data.role', 'COORDINATOR');
    ($this->go)('PUT', '/session/role', ['role' => 'STUDENT'])->assertOk()->assertJsonPath('data.role', 'STUDENT');
});

it('nadie estudia y dicta el mismo curso: vería las respuestas de lo que rinde', function (): void {
    ($this->both)();
    ($this->as)('admin');
    ($this->go)('PUT', "/courses/{$this->b}/staff/{$this->eva}", ['role' => 'TEACHER'])->assertUnprocessable()->assertJsonPath('code', 'STUDIES_HERE');
    ($this->go)('POST', "/courses/{$this->a}/participants", ['student_ids' => [$this->eva]])->assertUnprocessable();
    ($this->go)('POST', "/courses/{$this->a}/participants", ['list' => 'eva@ejemplo.test'])->assertUnprocessable();

    // Aunque quedara en las dos listas, manda lo de alumna
    School::db()->table('course_teachers')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->b, 'user_id' => $this->eva]);
    ($this->as)('eva');
    ($this->go)('GET', "/courses/{$this->b}")->assertForbidden();
    ($this->go)('GET', "/courses/{$this->b}/bank")->assertForbidden();
    expect(array_column(($this->go)('GET', '/me/places')->json('data.teaches'), 'id'))->toBe([$this->a]);
});

it('del banco general no ve las que van a tomarle, ni una por una ni al descargar; las demás, sí', function (): void {
    ($this->both)();
    ($this->as)('admin');
    $bank = ($this->go)('GET', '/bank')->json('data.id');
    $topics = $questions = [];
    foreach (['fija', 'azar', 'libre'] as $name) {
        $topics[$name] = ($this->go)('POST', "/banks/$bank/topics", ['title' => $name, 'parent' => null])->assertCreated()->json('topic_id');
        $questions[$name] = ($this->go)('POST', "/banks/$bank/questions", question($topics[$name]))->assertCreated()->json('data.id');
    }
    $section = School::db()->table('course_sections')->where('tenant_id', $this->school->tenant)->where('course_id', $this->b)->value('id');
    ($this->go)('POST', "/courses/{$this->b}/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Parcial', 'graded' => ['questions' => [['id' => $questions['fija'], 'points' => 1]],
        'picks' => [['topic' => $topics['azar'], 'level' => null, 'count' => 1, 'points' => 1]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated();

    ($this->as)('eva');
    expect(array_column(($this->go)('GET', "/banks/$bank/questions")->assertOk()->json('data'), 'id'))->toBe([$questions['libre']]);
    foreach (['fija', 'azar'] as $name) {
        ($this->go)('GET', "/questions/{$questions[$name]}")->assertForbidden();
        ($this->go)('GET', "/questions/{$questions[$name]}/look")->assertForbidden();
    }
    ($this->go)('GET', "/questions/{$questions['libre']}")->assertOk();
    // Tampoco trayéndola al curso que dicta
    ($this->go)('POST', "/courses/{$this->a}/bank/questions", ['question_ids' => array_values($questions)]);
    expect(School::db()->table('course_bank_questions')->where('course_id', $this->a)->pluck('question_id')->all())->toBe([$questions['libre']]);
    // Ni jugándola en vivo, que al cerrar cada pregunta muestra la respuesta
    ($this->go)('POST', "/courses/{$this->a}/live-games", ['topics' => [$topics['azar']], 'count' => 5, 'seconds' => 20])->assertConflict();
    ($this->go)('POST', "/courses/{$this->a}/live-games", ['topics' => [$topics['libre']], 'count' => 5, 'seconds' => 20])->assertCreated();

    // Otro docente, que no estudia nada, las ve todas
    ($this->as)('docente');
    expect(($this->go)('GET', "/banks/$bank/questions")->json('data'))->toHaveCount(3);
});

it('la base no deja dos roles del personal ni sumar algo a la cuenta de una familia', function (): void {
    $id = fn (string $base): string => School::db()->table('roles')->where('tenant_id', $this->school->tenant)->where('base_role', $base)->where('is_system', true)->value('id');
    foreach ([['docente', 'COORDINATOR'], ['madre', 'STUDENT'], ['eva', 'PARENT']] as [$who, $base]) {
        expect(fn () => School::asSystem(fn ($db) => $db->table('user_roles')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $this->$who, 'role_id' => $id($base)])))->toThrow(QueryException::class);
    }
    // Pasar de docente a administrador, sí, y conserva lo de alumno
    ($this->give)('docente', 'STUDENT')->assertOk();
    ($this->go)('PUT', "/people/{$this->docente}/role", ['role_id' => $id('COORDINATOR')])->assertOk();
    expect(($this->has)('docente'))->toBe(['COORDINATOR', 'STUDENT']);
});

it('su calendario fuera de la plataforma trae lo de sus dos roles, sin repetir', function (): void {
    ($this->both)();
    School::db()->table('courses')->whereIn('id', [$this->a, $this->b])->update(['starts_on' => now()->addDays(3)->toDateString()]);
    $url = ($this->go)('POST', '/calendar/link')->assertSuccessful()->json('data.url');
    $file = $this->get($url)->assertOk()->getContent();
    expect(substr_count($file, 'Álgebra'))->toBeGreaterThan(0)->and(substr_count($file, 'Biología'))->toBeGreaterThan(0);
    preg_match_all('/^UID:.+$/m', $file, $uids);
    expect($uids[0])->toBe(array_values(array_unique($uids[0])));
});

it('quien tiene un solo rol no recibe nada nuevo ni puede pedir otro', function (): void {
    ($this->as)('docente');
    ($this->go)('GET', '/session')->assertJsonPath('data.role', 'TEACHER')->assertJsonMissingPath('data.roles');
    ($this->go)('PUT', '/session/role', ['role' => 'STUDENT'])->assertForbidden();
    ($this->go)('GET', '/learn/courses')->assertForbidden();
});
