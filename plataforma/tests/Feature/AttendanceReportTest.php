<?php

declare(strict_types=1);

use App\Shared\Files\SheetReader;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'caro' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test", $role === 'STUDENT' ? strtoupper("A-$name") : null);
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $named = fn (string $who, string $last, string $first) => School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->$who)->update(['last_name' => $last, 'first_name' => $first]);
    $named('ana', 'Álvarez', 'Ana');
    $named('beto', '=HYPERLINK("x")', 'Beto');
    $named('caro', 'Castro', 'Caro');
    $named('docente', 'Díaz', 'Rosa');
    $named('ajeno', 'Paz', 'Luis');
    $this->open = function (string $title, array $students): string {
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Lectura', 'type' => 'TEXT', 'text' => 'Lee esto'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students])->assertOk();
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return $course['id'];
    };
    $this->list = fn (string $course, string $date, array $marks) => $this->school->call('PUT', "/courses/$course/attendance", ['date' => $date, 'title' => 'Tema', 'marks' => array_map(fn (string $who, string $s): array => ['student_id' => $this->$who, 'status' => $s, 'reason' => $s === 'EXCUSED' ? 'Viaje' : null], array_keys($marks), array_values($marks))])->assertOk();
    ($this->as)('ajeno');
    $this->other = ($this->open)('Química', [$this->caro]);
    ($this->list)($this->other, '2026-11-10', ['caro' => 'ABSENT']);
    ($this->as)('docente');
    $this->course = ($this->open)('Historia', [$this->ana, $this->beto]);
    ($this->list)($this->course, '2026-11-20', ['ana' => 'PRESENT', 'beto' => 'ABSENT']);
    ($this->list)($this->course, '2026-12-01', ['ana' => 'LATE', 'beto' => 'EXCUSED']);
    ($this->list)($this->course, '2026-12-02', ['ana' => 'PRESENT', 'beto' => 'PRESENT']);
    $this->rows = fn (string $path): array => array_values(iterator_to_array(SheetReader::rows($this->school->call('GET', $path)->assertOk()->baseResponse->getFile()->getPathname(), 'xlsx')));
});

it('dentro del curso, cada alumno contra cada sesión, con su porcentaje y el del curso', function (): void {
    $data = $this->school->call('GET', "/courses/{$this->course}/report/attendance")->assertOk()->json('data');
    expect(array_column($data['sessions'], 'date'))->toBe(['2026-11-20', '2026-12-01', '2026-12-02'])->and(array_column($data['sessions'], 'percent'))->toBe([50, 100, 100])
        ->and($data['percent'])->toBe(80)->and($data['graded'])->toBeFalse();
    $ana = collect($data['people'])->firstWhere('id', $this->ana);
    $beto = collect($data['people'])->firstWhere('id', $this->beto);
    expect($ana)->toMatchArray(['percent' => 100, 'late' => 1, 'grade' => null])->and($beto)->toMatchArray(['percent' => 50, 'excused' => 1, 'absent' => 1])
        ->and($beto['marks'][$data['sessions'][0]['id']])->toBe('ABSENT');
    $file = ($this->rows)("/courses/{$this->course}/report/attendance/export");
    $ana = collect($file)->first(fn (array $r): bool => ($r[0] ?? '') === 'Álvarez, Ana');
    expect(array_slice($ana, 1))->toEqual(['100', '2', '1', '0', '0', 'Asistió', 'Tarde', 'Asistió']);
    // Lo que empieza con «=» no se ejecuta
    expect(json_encode($file))->toContain("'=HYPERLINK");
    ($this->as)('ajeno');
    foreach (['', '/export'] as $more) {
        $this->school->call('GET', "/courses/{$this->course}/report/attendance$more")->assertForbidden();
    }
    ($this->as)('ana');
    $this->school->call('GET', "/courses/{$this->course}/report/attendance")->assertForbidden();
});

it('si la asistencia cuenta, al pasar lista se ve la nota de hoy', function (): void {
    $this->school->call('PUT', "/courses/{$this->course}/weights", ['mode' => 'SINGLE', 'pending' => 'EXCLUDE', 'items' => [], 'attendance' => ['weight' => 10, 'present' => 100, 'late' => 50, 'absent' => 0]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $data = $this->school->call('GET', "/courses/{$this->course}/report/attendance")->assertJsonPath('data.graded', true)->json('data.people');
    expect(collect($data)->firstWhere('id', $this->ana)['grade'])->toBe('16.7 de 20')->and(collect($data)->firstWhere('id', $this->beto)['grade'])->toBe('10 de 20');
});

it('la institución ve sus cursos, sus docentes y a quién falta más; un docente, solo lo suyo', function (): void {
    ($this->as)('admin');
    $ask = fn (string $more = '') => $this->school->call('GET', "/reports/attendance?$more")->assertOk();
    $all = $ask()->json();
    expect($all['data']['numbers'])->toBe(['percent' => 67, 'sessions' => 4, 'low' => 2])->and($all['meta']['total'])->toBe(2)
        ->and(array_column($all['data']['rows'], 'percent'))->toBe([0, 50])->and($all['data']['rows'][0])->toMatchArray(['name' => 'Castro, Caro', 'course' => 'Química'])
        ->and(array_values($all['data']['teachers']))->toBe(['Díaz, Rosa', 'Paz, Luis']);
    $ask('below=50')->assertJsonPath('meta.total', 1);
    $ask('from=2026-12-01&to=2026-12-31')->assertJsonPath('data.numbers.percent', 100)->assertJsonPath('meta.total', 0);
    expect(array_column($ask('view=courses')->json('data.rows'), 'title'))->toBe(['Química', 'Historia']);
    $ask('view=courses')->assertJsonPath('data.rows.1.teachers', 'Díaz, Rosa')->assertJsonPath('data.rows.1.sessions', 3)->assertJsonPath('data.rows.1.percent', 80)->assertJsonPath('data.rows.1.low', 1);
    $ask("view=teachers&teacher={$this->docente}")->assertJsonCount(1, 'data.rows')->assertJsonPath('data.rows.0.name', 'Díaz, Rosa')->assertJsonPath('data.rows.0.percent', 80);
    $ask("course={$this->other}")->assertJsonPath('meta.total', 1)->assertJsonPath('data.numbers.sessions', 1);
    $this->school->call('GET', '/reports/attendance?below=0')->assertJsonValidationErrorFor('below');
    // Quien ya no está en el curso no es alguien a quien llamar
    School::db()->table('enrollments')->where('tenant_id', $this->school->tenant)->where('student_id', $this->caro)->update(['status' => 'CANCELLED']);
    $ask()->assertJsonPath('meta.total', 1);

    ($this->as)('docente');
    $ask()->assertJsonPath('data.numbers.sessions', 3)->assertJsonPath('meta.total', 1)->assertJsonCount(1, 'data.courses');
    $this->school->call('GET', "/reports/attendance?course={$this->other}")->assertNotFound();
    foreach (['', '/export', '/months'] as $more) {
        $this->school->call('GET', "/reports/attendance$more?course={$this->other}")->assertNotFound();
    }
    ($this->as)('ana');
    $this->school->call('GET', '/reports/attendance')->assertForbidden();
});

it('mira solo una sección, y no crece en consultas con los cursos', function (): void {
    ($this->as)('admin');
    School::db()->table('groups')->insert(['id' => $group = (string) Str::uuid(), 'tenant_id' => $this->school->tenant, 'name' => 'A']);
    School::db()->table('group_members')->insert(['tenant_id' => $this->school->tenant, 'group_id' => $group, 'user_id' => $this->ana]);
    $this->school->call('GET', "/reports/attendance?course={$this->course}&group=$group")->assertJsonPath('data.numbers.percent', 100)->assertJsonPath('meta.total', 0);
    $this->school->call('GET', "/courses/{$this->course}/report/attendance?group=$group")->assertJsonCount(1, 'data.people');
    $queries = function (): int {
        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->school->call('GET', '/reports/attendance?view=courses')->assertOk();

        return count(DB::getQueryLog());
    };
    $queries();
    $few = $queries();
    foreach (range(1, 4) as $n) {
        ($this->open)("Curso $n", [$this->ana]);
    }
    expect($queries())->toBe($few);
});

it('el consolidado por alumno y por mes sale listo para pasarlo a la planilla', function (): void {
    School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->ana)->update(['document_type' => 'DNI', 'document_number' => '45678912']);
    ($this->as)('admin');
    $file = ($this->rows)('/reports/attendance/months');
    $at = array_search('Apellidos y nombres', array_map(fn (array $r): string => (string) ($r[0] ?? ''), $file), true);
    expect(array_slice($file[$at], 0, 8))->toBe(['Apellidos y nombres', 'Código', 'N.º de documento', 'Noviembre 2026 · Asistió', 'Noviembre 2026 · Tarde', 'Noviembre 2026 · Faltó', 'Noviembre 2026 · Justificada', 'Diciembre 2026 · Asistió']);
    $ana = collect($file)->first(fn (array $r): bool => ($r[0] ?? '') === 'Álvarez, Ana');
    expect($ana)->toEqual(['Álvarez, Ana', 'A-ANA', '45678912', '1', '0', '0', '0', '1', '1', '0', '0', '2', '1', '0', '0', '100']);
    expect(json_encode($file))->toContain("'=HYPERLINK");
    // Un docente lo saca de sus cursos, sin documentos de identidad
    ($this->as)('docente');
    $mine = json_encode(($this->rows)('/reports/attendance/months'), JSON_UNESCAPED_UNICODE);
    expect($mine)->not->toContain('45678912')->not->toContain('Castro')->toContain('Álvarez');
});

it('la vista respeta a la institución y a quien pregunta', function (): void {
    $other = new School($this);
    $seen = DB::connection('pgsql')->transaction(function () use ($other): array {
        $count = function (string $tenant, string $role, string $user): int {
            DB::select("select set_config('app.tenant_id', ?, true), set_config('app.user_role', ?, true), set_config('app.user_id', ?, true)", [$tenant, $role, $user]);

            return DB::table('attendance_record')->count();
        };

        return [$count($this->school->tenant, 'COORDINATOR', $this->admin), $count($this->school->tenant, 'STUDENT', $this->ana), $count($other->tenant, 'COORDINATOR', $this->admin)];
    });
    expect($seen)->toBe([7, 3, 0]);
});

it('un rol solo de ventas no ve la asistencia; con el de pasar lista o el de informes, sí la del curso', function (): void {
    ($this->as)('admin');
    $role = $this->school->call('POST', '/roles', ['name' => 'Ventas', 'base_role' => 'COORDINATOR', 'permissions' => ['sales.manage']])->assertSuccessful()->json('created');
    $seller = $this->school->person('COORDINATOR', 'ventas@ejemplo.test');
    $this->school->call('PUT', "/people/$seller/role", ['role_id' => $role])->assertOk();
    $with = function (array $permissions) use ($role): array {
        School::db()->table('role_permissions')->where('tenant_id', $this->school->tenant)->where('role_id', $role)->delete();
        foreach ($permissions as $p) {
            School::db()->table('role_permissions')->insert(['tenant_id' => $this->school->tenant, 'role_id' => $role, 'permission_code' => $p]);
        }
        ($this->as)('ventas');

        return array_map(fn (string $path): int => $this->school->call('GET', $path)->getStatusCode(), ["/courses/{$this->course}/report/attendance", "/courses/{$this->course}/report/attendance/export", '/reports/attendance', '/reports/attendance/export', '/reports/attendance/months']);
    };
    expect($with(['sales.manage']))->toBe([403, 403, 403, 403, 403])
        ->and($with(['attendance.take']))->toBe([200, 200, 403, 403, 403])
        ->and($with(['reports.view']))->toBe([200, 200, 200, 200, 200]);
});
