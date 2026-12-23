<?php

declare(strict_types=1);

use App\Modules\Tenancy\Application\Template;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->mine = [
        'words' => ['student' => 'Cadete', 'students' => 'cadetes', 'teacher' => 'instructor', 'teachers' => 'instructores', 'course' => 'módulo', 'courses' => 'módulos'],
        'off' => ['mocks', 'families'], 'home' => ['news', 'next'],
    ];
});

it('cada tipo trae su plantilla completa', function (string $level): void {
    $template = Template::of($level, null);

    expect(array_keys($template['words']))->toBe(Template::WORDS)->and($template['custom'])->toBeFalse()
        ->and(array_diff($template['off'], Template::FEATURES))->toBe([])
        ->and($template['home'])->not->toBeEmpty()->and(array_diff($template['home'], Template::BLOCKS))->toBe([]);
})->with(['KINDER', 'PRIMARY', 'SCHOOL', 'HIGHER', 'ACADEMY', 'CENTER', 'COMPANY']);

it('solo la academia y el centro de capacitación empiezan vendiendo', function (string $level, bool $sells): void {
    $this->school->asAdmin()->call('PUT', '/institution/appearance', ['brand_color' => '#0e7882', 'level' => $level])->assertOk();
    $this->school->call('GET', '/institution')->assertJsonPath('data.template', Template::of($level, null));
    $template = Template::of($level, null);
    expect(in_array('sales', $template['off'], true))->toBe(! $sells)->and(in_array('shop', $template['home'], true))->toBe($sells);
})->with([['KINDER', false], ['PRIMARY', false], ['HIGHER', false], ['ACADEMY', true], ['CENTER', true], ['COMPANY', false]]);

it('una academia o un centro pueden dejar un curso en espera por una deuda', function (string $level): void {
    $this->school->asAdmin()->call('PUT', '/institution/appearance', ['brand_color' => '#0e7882', 'level' => $level])->assertOk();
    $this->school->call('PUT', '/sales/overdue', ['overdue' => 'KEEP_DONE'])->assertOk();
})->with(['ACADEMY', 'CENTER']);

it('el administrador la ajusta, todos la reciben y la otra institución sigue igual', function (): void {
    $other = new School($this);
    $this->school->asAdmin()->call('PUT', '/institution/template', $this->mine)->assertOk()
        ->assertJsonPath('data.words.student', 'cadete')->assertJsonPath('data.custom', true);

    $this->school->call('GET', '/institution')->assertJsonPath('data.template.words.courses', 'módulos')
        ->assertJsonPath('data.template.off', ['mocks', 'families'])->assertJsonPath('data.template.home', ['news', 'next']);
    $other->call('GET', '/institution')->assertJsonPath('data.template', Template::of('SCHOOL', null));
    expect($this->school->audit($this->school->tenant))->toBe(['institution.template_changed']);
});

it('puede volver a la de su tipo', function (): void {
    $this->school->asAdmin()->call('PUT', '/institution/template', $this->mine)->assertOk();
    $this->school->call('DELETE', '/institution/template')->assertOk()->assertJsonPath('data', Template::of('SCHOOL', null));
    $this->school->call('GET', '/institution')->assertJsonPath('data.template.custom', false);
});

it('al cambiar de tipo empieza con la del nuevo, y cambiar solo el color la conserva', function (): void {
    $this->school->asAdmin()->call('PUT', '/institution/template', $this->mine)->assertOk();
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#0e7882', 'level' => 'SCHOOL'])->assertOk()->assertJsonPath('data.template.words.student', 'cadete');
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#0e7882', 'level' => 'COMPANY'])->assertOk()->assertJsonPath('data.template', Template::of('COMPANY', null));
    $this->school->call('GET', '/institution')->assertJsonPath('data.template.words.students', 'colaboradores');
});

it('apagar una opción no borra nada ni cierra lo que ya usaban', function (): void {
    $this->school->person('PARENT', 'rosa@ejemplo.test');
    $this->school->asAdmin()->call('PUT', '/institution/template', $this->mine)->assertOk();
    $this->school->call('GET', '/people?role=PARENT')->assertOk()->assertJsonPath('meta.total', 1);
    $this->school->signIn('rosa@ejemplo.test');
    $this->school->call('GET', '/family')->assertOk();
});

it('rechaza lo que no sirve', function (string $field, mixed $value, string $error): void {
    $body = $this->mine;
    data_set($body, $field, $value);
    $this->school->asAdmin()->call('PUT', '/institution/template', $body)->assertJsonValidationErrorFor($error);
})->with([
    ['words.student', '', 'words.student'], ['words.student', '<b>niño</b>', 'words.student'], ['words.courses', str_repeat('a', 21), 'words.courses'],
    ['off', ['cursos'], 'off.0'], ['off', ['mocks', 'mocks'], 'off.0'], ['home', [], 'home'], ['home', ['next', 'otro'], 'home.1'], ['words', 'x', 'words'],
]);

it('solo la cambia el administrador', function (string $role): void {
    $this->school->person($role, 'yo@ejemplo.test');
    $this->school->signIn('yo@ejemplo.test');
    $this->school->call('PUT', '/institution/template', $this->mine)->assertForbidden();
    $this->school->call('DELETE', '/institution/template')->assertForbidden();
})->with(['STUDENT', 'TEACHER', 'PARENT']);

it('la base no admite una plantilla que no sea un objeto', function (): void {
    expect(fn () => DB::connection('pgsql_platform')->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '[]']))
        ->toThrow(QueryException::class);
});
