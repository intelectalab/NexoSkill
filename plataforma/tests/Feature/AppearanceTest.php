<?php

declare(strict_types=1);

use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
});

it('el administrador cambia el color de su institución, y solo el de la suya', function (): void {
    $other = new School($this);
    $this->school->asAdmin()->call('PUT', '/institution/appearance', ['brand_color' => '#0E7882'])->assertOk()->assertJsonPath('data.brand_color', '#0e7882');

    $this->school->call('GET', '/institution')->assertJsonPath('data.brand_color', '#0e7882');
    $other->call('GET', '/institution')->assertJsonPath('data.brand_color', '#b0124a');
    $other->call('PUT', '/institution/appearance', ['brand_color' => '#000000'])->assertUnauthorized();
    expect($this->school->audit($this->school->tenant))->toBe(['institution.appearance_changed']);
});

it('docentes y alumnos no lo cambian', function (string $role): void {
    $this->school->person($role, 'yo@ejemplo.test');
    $this->school->signIn('yo@ejemplo.test');

    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#000000'])->assertForbidden();
})->with(['STUDENT', 'TEACHER']);

it('rechaza lo que no es un color', function (mixed $color): void {
    $this->school->asAdmin()->call('PUT', '/institution/appearance', ['brand_color' => $color])->assertJsonValidationErrorFor('brand_color');
})->with(['red', '#fff', '#12345g', 'url(x)', '#1234567', null]);

it('el administrador elige el nivel sin tocar el color, y repetirlo no deja otra línea', function (): void {
    $this->school->asAdmin();
    foreach ([1, 2] as $_) {
        $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'level' => 'KINDER'])->assertOk()->assertJsonPath('data.level', 'KINDER');
    }
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'level' => 'OTRO'])->assertJsonValidationErrorFor('level');
    // Quien solo cambia el color conserva su nivel
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#0e7882'])->assertOk();

    $this->school->call('GET', '/institution')->assertJsonPath('data.level', 'KINDER')->assertJsonPath('data.brand_color', '#0e7882');
    expect($this->school->audit($this->school->tenant))->toHaveCount(2);
});
