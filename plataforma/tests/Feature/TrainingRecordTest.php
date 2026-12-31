<?php

declare(strict_types=1);

use App\Shared\Files\SheetReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Carbon::setTestNow('2027-03-01 15:00:00');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'COMPANY', 'legal_name' => 'Kuntur S.A.C.', 'tax_id' => '20512345678', 'address' => 'Av. Grau 100']);
    foreach (['admin' => 'COORDINATOR', 'jefe' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'caro' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->$name)->update(['last_name' => ucfirst($name), 'first_name' => 'X']);
    }
    School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('id', $this->ana)->update(['document_type' => 'DNI', 'document_number' => '45678912']);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    $course = $this->school->call('POST', '/courses', ['title' => 'Trabajo en altura'])->json('data');
    $this->course = $course['id'];
    $this->item = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'TASK', 'title' => 'Prueba',
        'graded' => ['text' => 'Explica', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]])->assertCreated()->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->school->call('POST', '/training/assignments', ['course_id' => $this->course, 'area_id' => null, 'required' => true, 'due_on' => '2027-03-31', 'renew_months' => 12])->assertCreated();
    $this->hand = function (string $who, ?string $grade = null): void {
        ($this->as)($who);
        $this->school->call('PUT', "/learn/courses/{$this->course}/tasks/{$this->item}", ['text' => 'Usé el arnés', 'file_ids' => [], 'submit' => true])->assertOk();
        // La hora de terminar la pone la base, con su propio reloj
        School::asSystem(fn ($db) => $db->table('enrollment_progress')->where('tenant_id', $this->school->tenant)->where('user_id', $this->$who)->update(['completed_at' => now()]));
        ($this->as)('admin');
        if ($grade !== null) {
            $work = School::db()->table('task_submissions')->where('tenant_id', $this->school->tenant)->where('student_id', $this->$who)->value('id');
            $this->school->call('POST', "/task-works/$work/grade", ['grade' => $grade])->assertOk();
        }
    };
    $this->record = fn (string $query = 'from=2027-01-01&to=2027-12-31') => $this->school->call('GET', "/training/record?$query");
});

afterEach(fn () => Carbon::setTestNow());

it('junta tema, fecha, hora, documento, resultado, vencimiento y a quien no aprobó', function (): void {
    ($this->hand)('ana', '18');
    Carbon::setTestNow('2027-03-05 20:30:00');
    ($this->hand)('beto', '5');
    Carbon::setTestNow('2027-04-05 15:00:00');
    ($this->as)('admin');
    $data = ($this->record)()->assertOk()->assertHeader('Cache-Control')->json('data');
    expect($data['employer'])->toBe(['name' => 'Kuntur S.A.C.', 'tax_id' => '20512345678', 'address' => 'Av. Grau 100', 'activity' => null])->and($data['sessions'])->toHaveCount(1);
    $one = $data['sessions'][0];
    expect($one)->title->toBe('Trabajo en altura')->hours->toBeNull()->first_on->toBe('2027-03-01')->last_on->toBe('2027-03-05');
    expect($one['attendees'][0])->toBe(['last_name' => 'Ana', 'first_name' => 'X', 'document' => '45678912', 'area' => null, 'date' => '2027-03-01', 'time' => '10:00', 'grade' => $one['attendees'][0]['grade'], 'result' => 'PASSED', 'valid_until' => '2028-03-01', 'renewal' => null]);
    expect($one['attendees'][1])->result->toBe('FAILED')->document->toBeNull()->time->toBe('15:30');
    // A Caro se le pasó el plazo sin terminarlo
    expect($one['missing'])->toHaveCount(1)->and($one['missing'][0])->last_name->toBe('Caro')->result->toBe('NOT_TAKEN')->percent->toBe(0)->due_on->toBe('2027-03-31');
});

it('el periodo y el área recortan, y quien está por vencer entra en renovación', function (): void {
    $this->school->call('POST', '/training/areas', ['name' => 'Obra', 'responsible_id' => null])->assertOk();
    $area = School::db()->table('org_areas')->where('tenant_id', $this->school->tenant)->value('id');
    $this->school->call('POST', "/training/areas/$area/members", ['person_id' => $this->ana])->assertOk();
    ($this->hand)('ana', '18');
    ($this->hand)('beto');
    ($this->record)('from=2027-01-01&to=2027-02-28')->assertJsonPath('data.sessions', []);
    ($this->record)("from=2027-01-01&to=2027-12-31&area=$area")->assertJsonCount(1, 'data.sessions.0.attendees')->assertJsonPath('data.sessions.0.attendees.0.area', 'Obra')->assertJsonPath('data.areas', [['id' => $area, 'title' => 'Obra']]);
    ($this->record)()->assertJsonPath('data.sessions.0.attendees.1.result', 'REVIEW');
    ($this->record)('from=2027-01-01&to=2027-12-31&course='.Str::uuid())->assertJsonPath('data.sessions', []);
    ($this->record)('from=2027-12-31&to=2027-01-01')->assertJsonValidationErrorFor('to');

    Carbon::setTestNow('2028-02-15 15:00:00');
    ($this->as)('admin');
    ($this->record)()->assertJsonPath('data.sessions.0.attendees.0.renewal', 'SOON');
    // Lo lleva otra vez: la primera sigue en su periodo, y su nota ya no se supone
    ($this->as)('ana');
    $this->school->call('POST', "/training/mine/{$this->course}/renew")->assertOk();
    // Una tarea entregada no se repite al renovar: aquí se quita, como si fuera un cuestionario por rendir
    School::asSystem(fn ($db) => $db->table('enrollment_progress')->where('tenant_id', $this->school->tenant)->where('user_id', $this->ana)->delete());
    ($this->as)('admin');
    ($this->record)()->assertJsonPath('data.sessions.0.attendees.0.result', 'UNKNOWN')->assertJsonPath('data.sessions.0.attendees.0.renewal', 'SOON');
});

it('quien ya renovó sale en los dos periodos', function (): void {
    ($this->hand)('ana', '18');
    School::asSystem(fn ($db) => $db->table('enrollments')->where('tenant_id', $this->school->tenant)->where('student_id', $this->ana)->update(['previous_done_at' => '2026-03-10 15:00:00+00', 'restarted_at' => '2027-02-20 15:00:00+00']));
    ($this->record)('from=2026-01-01&to=2026-12-31')->assertJsonPath('data.sessions.0.attendees.0.date', '2026-03-10')->assertJsonPath('data.sessions.0.attendees.0.renewal', null)->assertJsonPath('data.sessions.0.attendees.0.result', 'UNKNOWN');
    ($this->record)()->assertJsonPath('data.sessions.0.attendees.0.date', '2027-03-01')->assertJsonPath('data.sessions.0.attendees.0.result', 'PASSED');
});

it('se descarga en Excel, queda en la auditoría y lleva la actividad económica', function (): void {
    $details = $this->school->call('GET', '/institution/details')->assertJsonPath('data.economic_activity', null)->json('data');
    $this->school->call('PUT', '/institution/details', [...$details, 'economic_activity' => 'Construcción de edificios'])->assertOk()->assertJsonPath('data.economic_activity', 'Construcción de edificios');
    ($this->hand)('ana', '18');
    $file = $this->school->call('GET', '/training/record/file?from=2027-01-01&to=2027-12-31&kind=INDUCTION')->assertOk();
    $rows = iterator_to_array(SheetReader::rows($file->baseResponse->getFile()->getPathname(), 'xlsx'), false);
    $all = json_encode($rows, JSON_UNESCAPED_UNICODE);
    foreach (['Construcción de edificios', '20512345678', 'Inducción', '45678912', 'Ana, X', 'Aprobó', 'Firma'] as $word) {
        expect($all)->toContain($word);
    }
    expect($this->school->audit($this->school->tenant))->toContain('training.record_downloaded');
});

it('solo lo ve quien administra y puede ver los informes', function (): void {
    foreach (['jefe', 'ana'] as $who) {
        ($this->as)($who);
        ($this->record)()->assertForbidden();
        $this->school->call('GET', '/training/record/file?from=2027-01-01&to=2027-12-31')->assertForbidden();
    }
    // Un administrador sin los informes tampoco
    ($this->as)('admin');
    $role = $this->school->call('POST', '/roles', ['name' => 'Apoyo', 'base_role' => 'COORDINATOR', 'permissions' => ['courses.enroll']])->assertCreated()->json('created');
    School::asSystem(fn ($db) => $db->table('user_roles')->where('tenant_id', $this->school->tenant)->where('user_id', $this->admin)->update(['role_id' => $role]));
    ($this->as)('admin');
    ($this->record)()->assertForbidden();
});
