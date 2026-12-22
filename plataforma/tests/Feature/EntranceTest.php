<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
});

it('el administrador escribe el mensaje de su entrada, y solo el de la suya', function (): void {
    $other = new School($this);
    $this->school->call('GET', '/institution')->assertJsonPath('data.login_title', null)->assertJsonPath('data.photo', null);
    $this->school->asAdmin()->call('PUT', '/institution/entrance', ['login_title' => 'Bienvenidos al 2027', 'login_text' => ''])
        ->assertOk()->assertJsonPath('data.login_title', 'Bienvenidos al 2027')->assertJsonPath('data.login_text', null);

    $this->school->call('GET', '/institution')->assertJsonPath('data.login_title', 'Bienvenidos al 2027');
    $other->call('GET', '/institution')->assertJsonPath('data.login_title', null);
    expect($this->school->audit($this->school->tenant))->toBe(['institution.entrance_changed']);
});

it('la foto la ve cualquiera antes de ingresar', function (): void {
    $this->school->asAdmin();
    $url = $this->school->call('POST', '/institution/entrance/photo', ['photo' => UploadedFile::fake()->image('patio.jpg', 2000, 1000)])->assertOk()->json('data.photo');
    $this->school->call('DELETE', '/session');

    $this->school->call('GET', '/institution')->assertJsonPath('data.photo', $url);
    $photo = $this->get("http://{$this->school->slug}.nexoskill.test$url")->assertOk()->assertHeader('Content-Type', 'image/webp');
    expect(getimagesizefromstring($photo->streamedContent()))->toMatchArray([0 => 1600, 1 => 800]);
});

it('el administrador quita la foto', function (): void {
    $this->school->asAdmin()->call('POST', '/institution/entrance/photo', ['photo' => UploadedFile::fake()->image('patio.jpg', 20, 10)])->assertOk();
    $this->school->call('DELETE', '/institution/entrance/photo')->assertOk()->assertJsonPath('data.photo', null);
    $this->school->call('GET', '/institution')->assertJsonPath('data.photo', null);
    $this->school->call('GET', '/institution/entrance/photo')->assertNotFound();
});

it('rechaza un mensaje muy largo y lo que no es una imagen', function (): void {
    $this->school->asAdmin();
    $this->school->call('PUT', '/institution/entrance', ['login_title' => str_repeat('a', 91), 'login_text' => str_repeat('a', 301)])
        ->assertJsonValidationErrors(['login_title', 'login_text']);
    $svg = UploadedFile::fake()->createWithContent('foto.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    $this->school->call('POST', '/institution/entrance/photo', ['photo' => $svg])->assertJsonValidationErrorFor('photo');
});

it('docentes y alumnos no cambian la entrada', function (string $role): void {
    $this->school->person($role, 'yo@ejemplo.test');
    $this->school->signIn('yo@ejemplo.test');

    $this->school->call('PUT', '/institution/entrance', ['login_title' => 'Hola'])->assertForbidden();
    $this->school->call('DELETE', '/institution/entrance/photo')->assertForbidden();
})->with(['STUDENT', 'TEACHER']);
