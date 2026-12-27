<?php

declare(strict_types=1);

use App\Modules\Courses\Application\AdvanceWaitlists;
use App\Modules\Courses\Application\Waitlist;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'caro' => 'STUDENT', 'admin' => 'COORDINATOR'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Costura'])->json('data');
    $this->course = $course['id'];
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Telas', 'text' => 'Algodón'])->assertCreated();
    $this->school->call('PUT', "/courses/{$this->course}", ['enroll_key' => 'hilo', 'seats' => 1])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->inside = fn (string $who): bool => School::db()->table('enrollments')->where('student_id', $who)->where('course_id', $this->course)->where('status', 'ACTIVE')->exists();
    $this->waiting = fn (): array => School::db()->table('course_waitlist')->where('course_id', $this->course)->orderBy('joined_at')->pluck('student_id')->all();
    $this->told = fn (string $who): array => School::db()->table('notifications')->where('user_id', $who)->pluck('payload')->map(fn (string $p): string => json_decode($p, true)['title'])->all();
});

it('con la clave espera su turno y entra solo cuando alguien sale', function (): void {
    foreach (['beto', 'caro'] as $who) {
        ($this->as)($who);
        $this->school->call('POST', '/learn/courses/join', ['key' => 'hilo'])->assertJsonValidationErrorFor('full');
        $this->school->call('POST', '/learn/courses/wait', ['key' => 'HILO'])->assertCreated()->assertJsonPath('data.0.title', 'Costura')->assertJsonPath('data.0.place', $who === 'beto' ? 1 : 2);
        $this->school->call('POST', '/learn/courses/wait', ['key' => 'hilo'])->assertCreated();
    }
    $this->school->call('POST', '/learn/courses/wait', ['key' => 'otra'])->assertJsonValidationErrorFor('key');
    ($this->as)('docente');
    $this->school->call('GET', "/courses/{$this->course}/participants")->assertJsonCount(2, 'data.waiting')->assertJsonPath('data.waiting.0.id', $this->beto);
    $this->school->call('DELETE', "/courses/{$this->course}/participants/{$this->ana}")->assertNoContent();
    expect(($this->inside)($this->beto))->toBeTrue()->and(($this->inside)($this->caro))->toBeFalse()->and(($this->waiting)())->toBe([$this->caro])
        ->and(($this->told)($this->beto))->toBe(['Ya estás en «Costura»']);

    // Subir los cupos también hace avanzar la lista
    $this->school->call('PUT', "/courses/{$this->course}", ['seats' => 2])->assertOk();
    expect(($this->inside)($this->caro))->toBeTrue()->and(($this->waiting)())->toBe([]);
});

it('quien espera puede salir de la lista, y el docente quitarlo', function (): void {
    ($this->as)('beto');
    $this->school->call('POST', '/learn/courses/wait', ['key' => 'hilo'])->assertCreated();
    $this->school->call('GET', '/learn/courses')->assertJsonPath('waiting.0.place', 1);
    $this->school->call('DELETE', "/learn/courses/{$this->course}/wait")->assertNoContent();
    expect(($this->waiting)())->toBe([]);
    $this->school->call('POST', '/learn/courses/wait', ['key' => 'hilo'])->assertCreated();
    ($this->as)('docente');
    $this->school->call('DELETE', "/courses/{$this->course}/waitlist/{$this->beto}")->assertNoContent();
    $this->school->call('PUT', "/courses/{$this->course}", ['seats' => 9])->assertOk();
    expect(($this->inside)($this->beto))->toBeFalse();
    ($this->as)('beto');
    $this->school->call('POST', '/learn/courses/wait', ['key' => 'hilo'])->assertJsonPath('errors.key.0', 'Este curso ya tiene cupos. Vuelve a intentar.');
});

it('a quien tiene que comprar se le avisa por turnos', function (): void {
    ($this->as)('admin');
    $this->school->call('PUT', "/sales/offers/{$this->course}", ['price' => '120', 'listed' => true])->assertOk();
    foreach (['beto', 'caro'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/catalog')->assertJsonPath('data.0.full', true)->assertJsonPath('data.0.waiting', null);
        $this->school->call('POST', "/catalog/{$this->course}/wait")->assertOk()->assertJsonPath('data.0.waiting', $who === 'beto' ? 1 : 2);
    }
    ($this->as)('docente');
    $this->school->call('DELETE', "/courses/{$this->course}/participants/{$this->ana}")->assertNoContent();
    expect(($this->told)($this->beto))->toBe(['Hay un cupo en «Costura»'])->and(($this->told)($this->caro))->toBe([])->and(($this->inside)($this->beto))->toBeFalse();

    $run = fn () => (new AdvanceWaitlists)->handle(app(TenantContext::class), app(Waitlist::class));
    $run();
    expect(($this->told)($this->caro))->toBe([]);
    // No lo tomó en dos días: le toca a quien sigue
    School::asSystem(fn ($db) => $db->table('course_waitlist')->where('course_id', $this->course)->where('student_id', $this->beto)->update(['told_at' => now()->subHours(49)]));
    $run();
    $run();
    expect(($this->told)($this->caro))->toBe(['Hay un cupo en «Costura»'])->and(($this->told)($this->beto))->toHaveCount(1);
});
