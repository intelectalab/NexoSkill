<?php

declare(strict_types=1);

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Ninguna lista corta sin decirlo: o se pasa de página, o dice cuántos hay de verdad. */
beforeEach(function (): void {
    Mail::fake();
    $this->school = (new School($this))->asAdmin();
    $this->admin = School::db()->table('users')->where('tenant_id', $this->school->tenant)->value('id');
    $this->system = fn (Closure $do) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($do));
    $this->rows = fn (string $table, int $count, Closure $row) => ($this->system)(fn () => DB::table($table)->insert(array_map(fn (int $n): array => ['tenant_id' => $this->school->tenant, ...$row($n)], range(1, $count))));
    $this->enter = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
});

it('los anuncios se pasan de 20 en 20, con el total, y lo que falta confirmar va primero aunque sea antiguo', function (): void {
    ($this->rows)('announcements', 55, fn (int $n): array => ['id' => (string) Str::uuid(), 'title' => "Anuncio $n", 'body' => 'Texto', 'audience' => 'ALL', 'author_id' => $this->admin, 'publish_at' => now()->subDays(60 - $n), 'needs_ack' => $n === 1, 'by_email' => false]);
    $this->school->call('GET', '/announcements?page=1')->assertOk()->assertJsonPath('total', 55)->assertJsonCount(20, 'data')->assertJsonPath('data.0.title', 'Anuncio 55');
    $this->school->call('GET', '/announcements?page=3')->assertJsonCount(15, 'data')->assertJsonPath('data.14.title', 'Anuncio 1');
    $this->school->call('GET', '/announcements')->assertJsonCount(50, 'data')->assertJsonPath('total', 55);

    $this->school->person('STUDENT', 'ana@ejemplo.test');
    ($this->enter)('ana@ejemplo.test');
    $id = $this->school->call('GET', '/announcements?page=1')->assertOk()->assertJsonPath('data.0.title', 'Anuncio 1')->assertJsonPath('data.0.acked', false)->json('data.0.id');
    $this->school->call('POST', "/announcements/$id/ack")->assertOk()->assertJsonPath('data.0.title', 'Anuncio 55');
});

it('los avisos de la campana llegan de 50 en 50 y dicen cuántos hay', function (): void {
    ($this->rows)('notifications', 60, fn (int $n): array => ['user_id' => $this->admin, 'template_code' => 'SALE', 'severity' => 'INFO', 'action_path' => '/ventas', 'payload' => json_encode(['title' => "Aviso $n", 'body' => '']), 'status' => 'SENT', 'channel' => 'IN_APP', 'dedupe_key' => "k$n", 'created_at' => now()->subMinutes($n)]);
    $this->school->call('GET', '/notices')->assertOk()->assertJsonPath('data.total', 60)->assertJsonCount(50, 'data.items')->assertJsonPath('data.items.0.title', 'Aviso 1');
    $this->school->call('GET', '/notices?page=2')->assertJsonCount(10, 'data.items')->assertJsonPath('data.items.9.title', 'Aviso 60');
});

it('las conversaciones y sus mensajes se ven todos, por partes', function (): void {
    $family = $this->school->person('PARENT', 'familia@ejemplo.test');
    $thread = (string) Str::uuid();
    $children = array_map(fn (): string => $this->school->person(), range(1, 27));
    foreach ($children as $i => $child) {
        ($this->rows)('family_threads', 1, fn (): array => ['id' => $i === 0 ? $thread : (string) Str::uuid(), 'student_id' => $child, 'guardian_id' => $family, 'staff_id' => null, 'last_at' => now()->subHours($i)]);
    }
    app(TenantContext::class)->runForTenant($this->school->tenant, function () use ($thread, $family): void {
        // Un mensaje solo lo escribe quien lo firma
        app(TenantContext::class)->setActor($family, 'PARENT');
        DB::table('family_messages')->insert(array_map(fn (int $n): array => ['tenant_id' => $this->school->tenant, 'thread_id' => $thread, 'author_id' => $family, 'body' => "Mensaje $n", 'created_at' => now()->subMinutes(200 - $n)], range(1, 130)));
    });
    $this->school->call('GET', '/messages?page=1')->assertOk()->assertJsonPath('total', 27)->assertJsonCount(25, 'data')->assertJsonPath('data.0.id', $thread);
    $this->school->call('GET', '/messages?page=2')->assertJsonCount(2, 'data');
    $this->school->call('GET', '/messages')->assertJsonCount(27, 'data');
    $this->school->call('GET', "/messages/$thread")->assertJsonPath('data.total', 130)->assertJsonCount(100, 'data.messages')->assertJsonPath('data.messages.99.body', 'Mensaje 130');
    $this->school->call('GET', "/messages/$thread?times=2")->assertJsonCount(130, 'data.messages')->assertJsonPath('data.messages.0.body', 'Mensaje 1');
});

it('buscar a alguien para elegirlo dice cuántos hay si no entran todos', function (): void {
    foreach (range(1, 23) as $n) {
        $this->school->person('STUDENT', "igual$n@ejemplo.test");
    }
    $this->school->call('GET', '/course-people?role=STUDENT&q=prueba')->assertOk()->assertJsonCount(20, 'data')->assertJsonPath('total', 23);
    $this->school->call('GET', '/course-people?role=STUDENT&q=igual1@')->assertJsonCount(1, 'data')->assertJsonPath('total', 1);
});

it('la auditoría encuentra a quien le pasó algo aunque se llame como muchos', function (): void {
    $zoe = $this->school->person();
    School::asSystem(fn ($db) => $db->table('users')->where('tenant_id', $this->school->tenant)->where('id', $zoe)->update(['first_name' => 'Zoe']));
    ($this->rows)('audit_events', 1, fn (): array => ['actor_user_id' => $this->admin, 'action' => 'person.suspended', 'subject_type' => 'person', 'subject_id' => $zoe, 'changes_json' => '{}']);
    $this->school->call('GET', '/audit?about=zoe')->assertOk()->assertJsonPath('meta.total', 1);
    $this->school->call('GET', '/audit?about=nadie')->assertJsonPath('meta.total', 0);
});
