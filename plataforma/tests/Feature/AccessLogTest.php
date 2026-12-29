<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    School::asSystem(fn () => School::db()->table('users')->where('id', $this->ana)->update(['first_name' => 'Ana', 'last_name' => 'Quispe']));
    $this->out = fn () => $this->school->call('DELETE', '/session');
    $this->log = fn (string $query): array => $this->school->call('GET', "/audit?$query")->assertOk()->json('data');
    $this->asAdmin = fn () => $this->school->signIn('admin@ejemplo.test')->assertOk();
});

it('queda escrito quién entró, salió y no pudo, con su dirección', function (): void {
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    ($this->out)();
    $this->school->signIn('ana@ejemplo.test', 'clave-que-no-es')->assertUnprocessable();
    $this->school->signIn('nadie@ejemplo.test')->assertUnprocessable();
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    ($this->out)();
    ($this->asAdmin)();

    $rows = ($this->log)('group=sessions');
    $what = array_column($rows, 'what');
    expect(array_count_values($what))->toMatchArray(['salió' => 2, 'entró' => 3])
        ->and($rows[0]['ip'])->toBe('127.0.0.1');
    // Lo mismo para quien existe y quien no, sin el correo entero
    $failed = array_values(array_filter($rows, fn (array $r): bool => str_contains($r['what'], 'no pudo')));
    expect(array_column($failed, 'who'))->toBe(['Alguien', 'Alguien'])
        ->and($failed[0]['what'])->toContain('na…@ejemplo.test')->and($failed[1]['what'])->toContain('an…@ejemplo.test');
    // En «Todo» no tapan lo demás
    expect(array_intersect(['entró', 'salió'], array_column(($this->log)(''), 'what')))->toBe([]);
});

it('se busca por la persona a quien le pasó, y no solo por quien lo hizo', function (): void {
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    ($this->out)();
    ($this->asAdmin)();
    $this->school->call('POST', "/people/{$this->ana}/suspend")->assertSuccessful();
    $about = ($this->log)('about=ana+quispe');
    expect($about)->toHaveCount(3)->and($about[0]['who'])->not->toBe('Ana Quispe')->and(array_column($about, 'what'))->toContain('entró', 'salió');
    // Quien lo hizo: solo lo suyo
    expect(array_unique(array_column(($this->log)('q=quispe'), 'who')))->toBe(['Ana Quispe'])->and(($this->log)('about=nadie'))->toBe([]);
});
