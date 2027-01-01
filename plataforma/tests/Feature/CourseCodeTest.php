<?php

declare(strict_types=1);

use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person('TEACHER', 'otra@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->make = fn (array $about) => $this->school->call('POST', '/courses', $about);
    $this->code = fn (string $code, array $more = []): array => $this->school->call('GET', '/course-code?'.http_build_query(['code' => $code, ...$more]))->assertOk()->json('data');
});

it('el código vacío no deja crear ni copiar, y se guarda sin espacios de más', function (): void {
    foreach (['', '   ', null] as $empty) {
        ($this->make)(['title' => 'Matemática 3A', 'short_name' => $empty])->assertUnprocessable()->assertJsonPath('errors.short_name.0', 'Escribe el código del curso.');
    }
    ($this->make)(['title' => 'Matemática 3A', 'short_name' => str_repeat('M', 31)])->assertJsonPath('errors.short_name.0', 'El código del curso admite hasta 30 letras.');
    $id = ($this->make)(['title' => 'Matemática 3A', 'short_name' => ' MAT-3A '])->assertCreated()->assertJsonPath('data.short_name', 'MAT-3A')->json('data.id');

    $this->school->call('POST', "/courses/$id/copy", ['title' => 'Otra', 'short_name' => ''])->assertJsonPath('errors.short_name.0', 'Escribe el código del curso.');
    $this->school->call('POST', "/courses/$id/copy", ['title' => 'Otra', 'short_name' => 'mat-3a'])->assertJsonPath('errors.short_name.0', 'Otro curso ya usa ese código. Elige otro.');
    $this->school->call('POST', "/courses/$id/copy", ['title' => 'Otra', 'short_name' => 'MAT-3A-2'])->assertCreated()->assertJsonPath('data.short_name', 'MAT-3A-2');
    // Se encuentra por su código
    $this->school->call('GET', '/courses?q=mat-3a-2')->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Otra');
});

it('dice si un código ya está tomado, también por el curso de otra persona, y propone uno libre', function (): void {
    expect(($this->code)('MAT-3A'))->toBe(['taken' => false, 'free' => null]);
    $id = ($this->make)(['title' => 'Matemática', 'short_name' => 'MAT-3A'])->json('data.id');
    ($this->make)(['title' => 'Matemática', 'short_name' => 'MAT-3A-2'])->assertCreated();
    $this->school->call('DELETE', '/session');
    $this->school->signIn('otra@ejemplo.test')->assertOk();
    expect(($this->code)('mat-3a'))->toBe(['taken' => true, 'free' => 'mat-3a-3'])
        // El propio no cuenta
        ->and(($this->code)('MAT-3A', ['except' => $id]))->toBe(['taken' => false, 'free' => null]);
    $long = str_repeat('Á', 30);
    ($this->make)(['title' => 'Largo', 'short_name' => $long])->assertCreated();
    $free = ($this->code)($long)['free'];
    expect(mb_strlen($free))->toBeLessThanOrEqual(30);
    ($this->make)(['title' => 'Largo', 'short_name' => $free])->assertCreated();
    $this->school->call('GET', '/course-code')->assertUnprocessable();
});

it('un curso de antes sigue sin código y se guarda igual; el que ya tiene lo cambia, pero no lo pierde', function (): void {
    // Los caminos que no muestran el código, como crear con IA, no lo mandan
    $old = ($this->make)(['title' => 'Historia'])->assertCreated()->assertJsonPath('data.short_name', null)->json('data.id');
    $this->school->call('PUT', "/courses/$old", ['summary' => 'Del Perú'])->assertOk()->assertJsonPath('data.short_name', null);
    $this->school->call('PUT', "/courses/$old", ['short_name' => null])->assertOk();
    $this->school->call('PUT', "/courses/$old", ['short_name' => 'HIS'])->assertOk()->assertJsonPath('data.short_name', 'HIS');
    $this->school->call('PUT', "/courses/$old", ['short_name' => null])->assertJsonPath('errors.short_name.0', 'Escribe el código del curso.');
    $this->school->call('PUT', "/courses/$old", ['short_name' => 'HIS-1'])->assertOk()->assertJsonPath('data.short_name', 'HIS-1');
});

it('al elegir plantilla, los cursos patrón van primero y después el resto', function (): void {
    foreach (['Álgebra', 'Biología', 'Zoología'] as $title) {
        ($this->make)(['title' => $title])->assertCreated();
    }
    $last = $this->school->call('GET', '/courses?q=zoo')->json('data.0.id');
    $this->school->call('PUT', "/courses/$last", ['is_template' => true, 'short_name' => 'ALG-0'])->assertOk();
    $titles = fn (string $query): array => array_column($this->school->call('GET', "/courses?$query")->assertOk()->json('data'), 'title');
    expect($titles('templates_first=1'))->toBe(['Zoología', 'Álgebra', 'Biología'])
        ->and($titles('templates_first=1&q=gebra'))->toBe(['Álgebra'])
        ->and($titles('templates_first=1&q=alg'))->toBe(['Zoología'])
        ->and($titles('')[2])->toBe('Zoología');
});

it('la vista previa de la venta por módulos calcula todo y no guarda nada', function (): void {
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":[]}']);
    $this->school->call('DELETE', '/session');
    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $id = ($this->make)(['title' => 'Seguridad', 'visible' => true])->assertCreated()->json('data.id');
    $before = School::db()->table('course_versions')->where('course_id', $id)->count();
    $body = ['initial' => '100', 'amounts' => ['150', '150', '150'], 'first_part' => 'SAME_DAY', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0, 'sells_to' => 'ALL', 'in_order' => false,
        'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => false, 'opens' => null, 'listed' => true];
    $send = fn (array $more) => $this->school->call('PUT', "/sales/offers/$id/modules", [...$body, ...$more]);

    $send(['create' => true, 'preview' => true])->assertOk()->assertJsonCount(2, 'created')->assertJsonPath('data.modules.total', '550.00')->assertJsonCount(4, 'data.modules.calendar');
    $send(['preview' => true])->assertJsonValidationErrorFor('opens');
    $this->school->call('GET', "/courses/$id")->assertJsonCount(1, 'data.sections');
    $this->school->call('GET', "/sales/offers/$id")->assertJsonPath('data.modules', null)->assertJsonPath('data.listed', false);
    // Tampoco se publica nada nuevo
    expect(School::db()->table('course_versions')->where('course_id', $id)->count())->toBe($before);

    $send(['create' => true])->assertOk()->assertJsonCount(2, 'created');
    $this->school->call('GET', "/courses/$id")->assertJsonCount(3, 'data.sections');
});
