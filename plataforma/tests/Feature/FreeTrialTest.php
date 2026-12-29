<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    ($this->as)('admin');

    // Tres secciones con un enlace cada una; la primera lleva además una tarea y un foro
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data.id');
    foreach ([1, 2, 3] as $n) {
        $sections = $this->school->call('POST', "/courses/$this->course/sections", ['title' => "Unidad $n"])->json('data.sections');
        $this->section = end($sections)['id'];
        $this->add = fn (array $item) => $this->school->call('POST', "/courses/$this->course/items", ['section_id' => $this->section, ...$item])->assertCreated();
        ($this->add)(['type' => 'LINK', 'title' => "Lectura $n", 'url' => "https://ejemplo.test/reservado-$n"]);
        if ($n === 1) {
            ($this->add)(['type' => 'FORUM', 'title' => 'Preséntate', 'shared' => ['text' => '', 'attach' => false]]);
        }
    }
    $this->school->call('POST', "/courses/$this->course/publish")->assertOk();
    $this->offer = fn (int $free, bool $listed = true) => $this->school->call('PUT', "/sales/offers/$this->course", ['price' => '100', 'listed' => $listed, 'free' => $free]);
    $this->status = fn (string $who): ?string => School::db()->table('enrollments')->where('student_id', $this->$who)->where('course_id', $this->course)->value('status');
    $this->items = fn (): array => array_column(array_merge(...array_column($this->school->call('GET', "/learn/courses/$this->course")->assertOk()->json('data.sections'), 'items')), null, 'title');
    $this->tryIt = fn () => $this->school->call('POST', "/catalog/$this->course/trial");
});

it('prueba solo la primera sección, y lo demás espera a que lo compre', function (): void {
    ($this->offer)(1)->assertOk()->assertJsonPath('data.0.free', 1)->assertJsonPath('data.0.sections', 3)->assertJsonPath('data.0.trying', 0);
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$this->course")->assertNotFound();
    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.free', 1)->assertJsonPath('data.0.trial', false);
    ($this->tryIt)()->assertNoContent();
    ($this->tryIt)()->assertNoContent();

    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.trial', true)->assertJsonPath('data.0.enrolled', false);
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.on_trial', true)->assertJsonPath('data.0.next.title', 'Lectura 1');
    $items = ($this->items)();
    expect($items['Lectura 1']['lock'])->toBeNull();
    foreach (['Preséntate', 'Lectura 2', 'Lectura 3'] as $title) {
        expect($items[$title]['lock'])->toBe(['reason' => 'TRIAL']);
        $this->school->call('GET', "/learn/courses/$this->course/items/{$items[$title]['id']}")->assertStatus(423)->assertDontSee('reservado');
    }
    $this->school->call('GET', "/learn/courses/$this->course/items/{$items['Lectura 1']['id']}")->assertOk()->assertJsonPath('data.content.url', 'https://ejemplo.test/reservado-1');
    $this->school->call('POST', "/learn/courses/$this->course/items/{$items['Lectura 2']['id']}/done")->assertStatus(423);
    // Otra persona no gana nada con eso
    ($this->as)('eva');
    $this->school->call('GET', "/learn/courses/$this->course")->assertNotFound();
});

it('en la parte gratis se responden las actividades y los videos con preguntas, y el foro sigue cerrado', function (): void {
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
    $question = $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertCreated()->json('data.id');
    $this->section = $this->school->call('GET', "/courses/$this->course")->json('data.sections.1.id');
    ($this->add)(['type' => 'ACTIVITY', 'title' => 'Resuelve', 'question_ids' => [$question]]);
    ($this->add)(['type' => 'VIDEO', 'title' => 'Mira', 'shared' => ['text' => '', 'url' => 'https://youtu.be/dQw4w9WgXcQ', 'no_skip' => false, 'duration' => 60, 'pauses' => [['at' => 10, 'kind' => 'QUESTION', 'question_id' => $question, 'required' => true, 'rewind' => 5]]]]);
    $this->school->call('POST', "/courses/$this->course/publish")->assertOk();
    ($this->offer)(1);
    ($this->as)('luis');
    ($this->tryIt)()->assertNoContent();
    $items = ($this->items)();
    $this->school->call('GET', "/learn/courses/$this->course/items/{$items['Resuelve']['id']}")->assertOk()->assertJsonCount(1, 'data.content.activity.questions');
    $this->school->call('GET', "/courses/$this->course/video/{$items['Mira']['id']}")->assertOk()->assertJsonPath('data.source.ref', 'dQw4w9WgXcQ')->assertJsonPath('data.pauses.0.at', 10);
    $this->school->call('PUT', "/courses/$this->course/video/{$items['Mira']['id']}/progress", ['second' => 5, 'ended' => false])->assertOk();
    $this->school->call('GET', "/courses/$this->course/forum/{$items['Preséntate']['id']}")->assertStatus(423);
});

it('quien prueba no es alumno del curso: sale aparte en participantes, y no en notas ni asistencia', function (): void {
    ($this->offer)(1);
    ($this->as)('luis');
    ($this->tryIt)()->assertNoContent();
    ($this->as)('admin');
    $this->school->call('GET', "/courses/$this->course/participants")->assertOk()->assertJsonPath('data.students.0.status', 'TRIAL');
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.students', 0);
    $this->school->call('GET', '/sales/offers')->assertJsonPath('data.0.trying', 1);
});

it('al confirmarse la compra entra del todo con su avance, y al anularla sale', function (): void {
    ($this->offer)(1);
    ($this->as)('luis');
    ($this->tryIt)();
    $first = ($this->items)()['Lectura 1']['id'];
    $this->school->call('GET', "/learn/courses/$this->course/items/$first")->assertOk();
    $order = $this->school->call('POST', "/catalog/$this->course")->assertCreated()->json('data.id');
    expect(($this->status)('luis'))->toBe('TRIAL');

    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm", ['method' => 'CASH'])->assertOk();
    ($this->as)('luis');
    $items = ($this->items)();
    expect(($this->status)('luis'))->toBe('ACTIVE')->and($items['Lectura 1']['done'])->toBeTrue()->and(array_filter(array_column($items, 'lock')))->toBe([]);
    ($this->tryIt)()->assertJsonValidationErrorFor('course');

    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Se devolvió'])->assertOk();
    expect(($this->status)('luis'))->toBe('CANCELLED');
});

it('la institución lo inscribe aunque lo esté probando', function (): void {
    ($this->offer)(1);
    ($this->as)('luis');
    ($this->tryIt)();
    ($this->as)('admin');
    $this->school->call('POST', "/courses/$this->course/participants", ['student_ids' => [$this->luis]])->assertOk()->assertJsonPath('data.added', 1);
    expect(($this->status)('luis'))->toBe('ACTIVE');
});

it('sin oferta no hay prueba', function (int $free, bool $listed, bool $sells): void {
    ($this->offer)($free, $listed)->assertOk();
    $sells || School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => ['sales']])]);
    ($this->as)('luis');
    ($this->tryIt)()->assertNotFound();
    expect(($this->status)('luis'))->toBeNull();
})->with(['sin secciones gratis' => [0, true, true], 'fuera del catálogo' => [1, false, true], 'la institución no vende' => [1, true, false]]);

it('nunca se regala el curso entero', function (): void {
    ($this->offer)(4)->assertJsonValidationErrorFor('free');
    ($this->offer)(3)->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.free', 2);
    ($this->tryIt)();
    $items = ($this->items)();
    expect($items['Lectura 2']['lock'])->toBeNull()->and($items['Lectura 3']['lock'])->toBe(['reason' => 'TRIAL']);
});

it('a quien ya prueba no se le cierra si la institución cambia la oferta', function (): void {
    ($this->offer)(2);
    ($this->as)('luis');
    ($this->tryIt)();
    ($this->as)('admin');
    ($this->offer)(0);
    ($this->as)('luis');
    expect(($this->items)()['Lectura 2']['lock'])->toBeNull();
    $this->school->call('GET', '/catalog')->assertJsonPath('data.0.free', 0)->assertJsonPath('data.0.trial', true);
});
