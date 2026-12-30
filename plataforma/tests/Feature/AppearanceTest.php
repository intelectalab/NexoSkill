<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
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

it('elige entre todos los tipos de institución y los tres diseños', function (): void {
    $this->school->asAdmin();
    foreach (['KINDER', 'PRIMARY', 'SCHOOL', 'HIGHER', 'ACADEMY', 'CENTER', 'COMPANY'] as $level) {
        $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'level' => $level])->assertOk()->assertJsonPath('data.level', $level);
    }
    foreach (['CLEAN', 'FORMAL', 'COVER'] as $style) {
        $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'style' => $style])->assertOk();
        $this->school->call('GET', '/institution')->assertJsonPath('data.style', $style)->assertJsonPath('data.level', 'COMPANY');
    }
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'style' => 'OTRO'])->assertJsonValidationErrorFor('style');
});

it('«Crea tu sitio» se muestra una sola vez, y solo lo cierra el administrador', function (): void {
    $other = new School($this);
    $this->school->call('GET', '/institution')->assertJsonPath('data.needs_setup', true);
    $this->school->call('POST', '/institution/setup')->assertUnauthorized();
    $this->school->asAdmin();
    foreach ([1, 2] as $_) {
        $this->school->call('POST', '/institution/setup')->assertOk();
    }

    $this->school->call('GET', '/institution')->assertJsonPath('data.needs_setup', false);
    $other->call('GET', '/institution')->assertJsonPath('data.needs_setup', true);
    expect($this->school->audit($this->school->tenant))->toBe(['institution.setup_finished']);
});

it('guarda barra, acento, letra, bordes y aspecto; repetirlo no deja otra línea y vaciarlo vuelve al de su tipo', function (): void {
    $this->school->asAdmin();
    $look = ['frame' => '#0A2A4D', 'accent' => '#5fd0c5', 'font' => 'Lora', 'corners' => 'SQUARE', 'edition' => 'FORMAL', 'areas' => 'BRAND',
        'page' => '#fdf6ec', 'box' => '#ffffff', 'ink' => '#222222', 'line' => '#ddccbb', 'bar' => '#0a2a4d', 'titles' => 'Merriweather', 'size' => 'LARGE', 'space' => 'WIDE', 'buttons' => 'ROUND', 'boxes' => 'SHADOW', 'door' => 'RIGHT', 'door_color' => '#0a2a4d', 'door_logo' => 'LARGE'];
    foreach ([1, 2] as $_) {
        $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'look' => $look])->assertOk()->assertJsonPath('data.look', [...$look, 'frame' => '#0a2a4d']);
    }
    // Quien no manda el aspecto lo conserva
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a'])->assertOk()->assertJsonPath('data.look.font', 'Lora');
    $this->school->call('GET', '/institution')->assertJsonPath('data.look.frame', '#0a2a4d');
    expect($this->school->audit($this->school->tenant))->toHaveCount(1);

    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'look' => array_fill_keys(array_keys($look), null)])->assertOk();
    $this->school->call('GET', '/institution')->assertJsonPath('data.look', array_fill_keys(array_keys($look), null));
});

it('del aspecto solo acepta lo que está en sus listas', function (string $field, string $value): void {
    $this->school->asAdmin()->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'look' => [$field => $value]])->assertJsonValidationErrorFor("look.$field");
})->with([['frame', 'red'], ['accent', 'url(x)'], ['font', 'Comic Sans'], ['corners', '99px'], ['edition', 'KINDER'], ['areas', 'ROJO'], ['page', '#fff'], ['bar', 'var(--x)'], ['titles', 'Papyrus'], ['size', 'NORMAL'], ['space', '9'], ['buttons', 'PILL'], ['boxes', 'LINE'], ['door', 'LEFT'], ['door_color', 'red'], ['door_logo', 'HUGE']]);

it('elige el aspecto de otro público sin cambiar de tipo', function (string $edition): void {
    $this->school->asAdmin()->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'look' => ['edition' => $edition]])->assertOk();
    $this->school->call('GET', '/institution')->assertJsonPath('data.look.edition', $edition)->assertJsonPath('data.level', 'SCHOOL');
})->with(['PRIMARY', 'SCHOOL', 'FORMAL', 'ACADEMY', 'CENTER', 'COMPACT']);

it('«También damos cursos para otras edades» nace apagado, y solo lo enciende el administrador de esa institución', function (): void {
    $other = new School($this);
    $this->school->person('TEACHER', 'profe@ejemplo.test');
    $this->school->signIn('profe@ejemplo.test');
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'other_ages' => true])->assertForbidden();
    $this->school->call('GET', '/institution')->assertJsonPath('data.other_ages', false);

    $this->school->asAdmin();
    foreach ([1, 2] as $_) {
        $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'other_ages' => true])->assertOk()->assertJsonPath('data.other_ages', true);
    }
    // Quien solo cambia el color lo conserva
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#0e7882'])->assertOk();
    $this->school->call('GET', '/institution')->assertJsonPath('data.other_ages', true);
    $other->call('GET', '/institution')->assertJsonPath('data.other_ages', false);
    expect($this->school->audit($this->school->tenant))->toHaveCount(2);
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#b0124a', 'other_ages' => 'quizás'])->assertJsonValidationErrorFor('other_ages');
});

it('la bienvenida del inicio la cambia el administrador y la ve solo quien ingresó a esa institución', function (): void {
    $other = new School($this);
    $this->school->asAdmin()->call('PUT', '/institution/welcome', ['text' => 'Hola a todos'])->assertOk()->assertJsonPath('data', ['text' => 'Hola a todos', 'photo' => null]);
    $url = $this->school->call('POST', '/institution/welcome/photo', ['photo' => UploadedFile::fake()->image('patio.jpg', 2000, 1000)])->assertOk()->json('data.photo');
    expect($url)->toStartWith('/api/v1/institution/welcome/photo?v=');
    $this->school->call('PUT', '/institution/welcome', ['text' => str_repeat('a', 201)])->assertJsonValidationErrorFor('text');
    $this->school->call('GET', '/institution')->assertDontSee('Hola a todos');

    $this->school->call('DELETE', '/session');
    $this->school->call('GET', '/institution/welcome')->assertUnauthorized();
    $this->school->call('GET', '/institution/welcome/photo')->assertUnauthorized();
    $this->school->person('STUDENT', 'yo@ejemplo.test');
    $this->school->signIn('yo@ejemplo.test');
    $this->school->call('GET', '/institution/welcome')->assertOk()->assertJsonPath('data.text', 'Hola a todos');
    $this->school->call('GET', '/institution/welcome/photo')->assertOk()->assertHeader('Content-Type', 'image/webp');
    $this->school->call('PUT', '/institution/welcome', ['text' => 'x'])->assertForbidden();
    $this->school->call('DELETE', '/institution/welcome/photo')->assertForbidden();

    $other->asAdmin()->call('GET', '/institution/welcome')->assertJsonPath('data', ['text' => null, 'photo' => null]);
    $this->school->signIn('admin@ejemplo.test');
    $this->school->call('DELETE', '/institution/welcome/photo')->assertJsonPath('data.photo', null);
});
