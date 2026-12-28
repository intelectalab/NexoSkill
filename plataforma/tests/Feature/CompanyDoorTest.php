<?php

declare(strict_types=1);

use App\Shared\Leads\LeadLetter;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $course = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'x', 'text' => 'y'])->assertCreated();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->school->call('PUT', "/sales/offers/{$course['id']}", ['price' => '100', 'listed' => true])->assertOk();
    $this->company = $this->school->call('POST', '/sales/companies', ['name' => 'Minera Sur', 'email' => 'rrhh@minera.test'])->assertCreated()->json('data.id');
    $list = fn (string $row): array => ['file' => UploadedFile::fake()->createWithContent('lista.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código\n$row"), 'signed' => '1'];
    $this->deal = $this->school->call('POST', "/sales/companies/{$this->company}/deals", ['product_id' => $course['id'], 'bundle' => '0', 'amount' => '900', 'informed' => '1', ...$list('L;P;;luis@ejemplo.test;')])->assertOk()->json('data.deals.0.id');
    $this->school->call('POST', "/sales/companies/{$this->company}/deals/{$this->deal}/workers", $list('E;P;;eva@ejemplo.test;'))->assertOk();
    $this->letters = fn (): array => Mail::sent(LeadLetter::class)->merge(Mail::queued(LeadLetter::class))->map(fn (LeadLetter $m): string => (string) preg_replace('/^.*\/empresa#(\w+).*$/s', '$1', $m->body))->values()->all();
    $this->look = fn (string $link) => $this->school->call('POST', '/company-door/look', ['link' => $link]);
});

it('la empresa ve cómo va su gente, solo de quien fue informado', function (): void {
    $this->school->call('POST', "/sales/companies/{$this->company}/access")->assertOk()->assertJsonPath('data.access.open', true)->assertJsonPath('data.access.seen_at', null);
    $link = ($this->letters)()[0];
    $this->school->call('DELETE', '/session');
    $page = ($this->look)($link)->assertOk()->assertJsonPath('data.company', 'Minera Sur')->assertJsonPath('data.deals.0.hidden', 1)->assertJsonCount(1, 'data.deals.0.workers')->json('data');
    expect($page['deals'][0]['workers'][0])->toMatchArray(['name' => 'Luis Prueba', 'percent' => 0])->toHaveKeys(['id', 'last_seen'])->toHaveCount(4)
        // Sin los identificadores, que son al azar y a veces llevan un 900
        ->and(preg_replace('/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/', '', (string) json_encode($page)))->not->toContain('ejemplo.test')->not->toContain('900');
    ($this->look)('otro')->assertStatus(410);

    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $this->school->call('PUT', "/sales/companies/{$this->company}/deals/{$this->deal}/informed")->assertOk()->assertJsonPath('data.access.open', true);
    ($this->look)($link)->assertJsonCount(2, 'data.deals.0.workers')->assertJsonPath('data.deals.0.hidden', 0);
    $this->school->call('DELETE', "/sales/companies/{$this->company}/access")->assertOk()->assertJsonPath('data.access', null);
    ($this->look)($link)->assertStatus(410);
});

it('un enlace vencido pide otro, que solo llega al correo registrado', function (): void {
    $this->school->call('POST', "/sales/companies/{$this->company}/access")->assertOk();
    $link = ($this->letters)()[0];
    $this->school->call('POST', '/company-door/again', ['link' => $link])->assertStatus(202);
    expect(($this->letters)())->toHaveCount(1);
    // La bandeja de salida mira el reloj de la base: se vence el enlace, no se viaja en el tiempo
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('sales_companies')->where('id', $this->company)->update(['access_until' => now()->subMinute()])));
    ($this->look)($link)->assertStatus(410);
    $this->school->call('POST', '/company-door/again', ['link' => 'nada'])->assertStatus(202);
    $this->school->call('POST', '/company-door/again', ['link' => $link])->assertStatus(202);
    $this->school->call('POST', '/company-door/again', ['link' => $link])->assertStatus(202);
    $letters = ($this->letters)();
    expect($letters)->toHaveCount(2)->and($letters[1])->not->toBe($link);
    ($this->look)($letters[1])->assertOk();
});

it('si cambia el correo, el enlace anterior deja de servir', function (): void {
    $this->school->call('POST', "/sales/companies/{$this->company}/access")->assertOk();
    $link = ($this->letters)()[0];
    $this->school->call('PUT', "/sales/companies/{$this->company}", ['name' => 'Minera Sur', 'email' => 'rrhh@minera.test', 'contact' => 'Rosa'])->assertOk()->assertJsonPath('data.access.open', true);
    $this->school->call('PUT', "/sales/companies/{$this->company}", ['name' => 'Minera Sur', 'email' => ''])->assertOk()->assertJsonPath('data.access', null);
    ($this->look)($link)->assertStatus(410);
    $this->school->call('POST', "/sales/companies/{$this->company}/access")->assertJsonValidationErrorFor('email');
});
