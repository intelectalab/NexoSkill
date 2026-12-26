<?php

declare(strict_types=1);

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Cache::flush();
    $this->travelTo('2026-12-21 15:00:00'); // lunes, 10:00 en Lima
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Circuitos'])->json('data');
    $this->school->call('POST', "/courses/{$this->course['id']}/items", ['section_id' => $this->course['sections'][0]['id'], 'title' => 'Parte 1', 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    $this->system = fn (Closure $do) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($do));
    $this->restrict = function (array $permissions): void {
        $role = $this->school->call('POST', '/roles', ['name' => 'Apoyo', 'base_role' => 'COORDINATOR', 'permissions' => $permissions])->assertCreated()->json('created');
        School::asSystem(fn ($db) => $db->table('user_roles')->where('user_id', $this->admin)->update(['role_id' => $role]));
    };
});

it('compara las matrículas con el periodo anterior y cuenta quién entró', function (): void {
    School::db()->table('enrollments')->where('student_id', $this->beto)->update(['enrolled_at' => now()->subDays(8)]);
    ($this->as)('ana');
    ($this->as)('admin');
    $seen = $this->school->call('GET', '/panel/institution?days=7')->assertOk()->json('data');
    expect($seen['enrollments'])->toMatchArray(['now' => 1, 'before' => 1])->and($seen['enrollments']['series'])->toHaveCount(7)
        ->and($seen['enrollments']['series'][0])->toBe(['from' => '2026-12-15', 'now' => 0, 'before' => 0])->and(end($seen['enrollments']['series']))->toBe(['from' => '2026-12-21', 'now' => 1, 'before' => 0])
        ->and($seen['active'])->toBe(['now' => 1, 'all' => 2])->and($seen['ungraded'])->toBe(['answers' => 0, 'tasks' => 0])
        ->and($seen['teachers'])->toHaveCount(1)->and($seen['teachers'][0])->toMatchArray(['id' => $this->docente, 'courses' => 1]);
    // Cada periodo se divide exacto en sus puntos
    foreach ([30 => 15, 90 => 15, 180 => 15] as $days => $points) {
        expect($this->school->call('GET', "/panel/institution?days=$days")->assertOk()->json('data.enrollments'))->toMatchArray(['now' => 2, 'before' => 0])->series->toHaveCount($points);
    }
    // Una matrícula anulada no cuenta
    School::db()->table('enrollments')->where('student_id', $this->beto)->update(['status' => 'CANCELLED']);
    $this->school->call('GET', '/panel/institution?days=30')->assertJsonPath('data.enrollments.now', 1);
    $this->school->call('GET', '/panel/institution?days=5')->assertStatus(422);
});

it('cuenta a quien fue invitado y todavía no entra', function (): void {
    ($this->as)('admin');
    $this->school->call('GET', '/panel/institution?days=30')->assertJsonPath('data.invited', 0);
    $this->school->call('POST', '/people', ['role' => 'TEACHER', 'first_name' => 'Nora', 'last_name' => 'Vidal', 'email' => 'nora@ejemplo.test'])->assertCreated();
    $this->school->call('GET', '/panel/institution?days=30')->assertJsonPath('data.invited', 1);
});

it('dice cuánto se tarda en responder y muestra las últimas consultas', function (): void {
    ($this->as)('ana');
    $first = $this->school->call('POST', '/support', ['subject' => 'No veo mi nota', 'topic' => 'GRADES', 'body' => 'Ayuda'])->assertCreated()->json('data.id');
    // Lo que agrega quien preguntó no es una respuesta
    $this->school->call('POST', "/support/$first", ['body' => '¿Hola?'])->assertOk();
    ($this->as)('admin');
    $this->school->call('GET', '/support/desk/recent')->assertOk()->assertJsonPath('data.minutes', null)->assertJsonPath('data.waiting', 1);
    // La hora de un mensaje la pone la base: aquí se escribe la respuesta como si hubiera llegado dos horas después
    ($this->system)(function () use ($first): void {
        $asked = DB::table('support_tickets')->where('id', $first)->value('created_at');
        app(TenantContext::class)->setActor($this->admin, 'COORDINATOR');
        DB::table('support_messages')->insert(['tenant_id' => $this->school->tenant, 'ticket_id' => $first, 'author_id' => $this->admin, 'body' => 'Ya está', 'created_at' => Carbon::parse($asked)->addHours(2)]);
        DB::table('support_tickets')->where('id', $first)->update(['status' => 'ANSWERED']);
    });
    ($this->as)('beto');
    $this->school->call('POST', '/support', ['subject' => 'Otra', 'topic' => 'OTHER', 'body' => 'x'])->assertCreated();
    ($this->as)('admin');
    $recent = $this->school->call('GET', '/support/desk/recent')->assertOk()->json('data');
    expect($recent['minutes'])->toBe(120)->and($recent['waiting'])->toBe(1)->and(array_column($recent['latest'], 'status'))->toContain('ANSWERED', 'OPEN');
});

it('suma lo cobrado, lo vencido, los planes y cómo pagan', function (): void {
    $db = School::db();
    $db->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY']);
    $db->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":[]}']);
    $order = function (int $number, string $total, array $more): void {
        $id = (string) Str::uuid();
        ($this->system)(function () use ($id, $number, $total, $more): void {
            DB::table('sales_orders')->insert(['id' => $id, 'tenant_id' => $this->school->tenant, 'number' => $number, 'student_id' => $this->ana, 'total' => $total, 'created_by' => $this->admin, ...$more]);
            DB::table('sales_order_items')->insert(['tenant_id' => $this->school->tenant, 'order_id' => $id, 'title' => $number === 3 ? 'Redes' : 'Circuitos', 'price' => $total]);
        });
    };
    $paid = fn (int $ago, string $method): array => ['status' => 'PAID', 'method' => $method, 'paid_at' => now()->subDays($ago), 'confirmed_by' => $this->admin];
    $order(1, '100.50', $paid(1, 'YAPE'));
    $order(2, '50', $paid(8, 'YAPE'));
    $order(3, '30', $paid(0, 'CASH'));
    $order(4, '20', ['status' => 'REFUNDED', 'closed_at' => now()] + $paid(0, 'CASH'));
    $plan = (string) Str::uuid();
    $order(5, '40', ['plan_id' => $plan, 'part' => 1, 'parts' => 2, 'due_on' => '2026-12-20']);
    $order(6, '40', ['plan_id' => $plan, 'part' => 2, 'parts' => 2, 'due_on' => '2026-12-21']);
    $order(7, '15', ['status' => 'REVIEW', 'method' => 'PLIN']);

    ($this->as)('admin');
    $seen = $this->school->call('GET', '/sales/summary?days=7')->assertOk()->json('data');
    expect($seen['income'])->toMatchArray(['now' => 130.5, 'before' => 50])->and($seen['waiting'])->toBe(1)->and($seen['late'])->toEqual(['orders' => 1, 'amount' => 40])
        ->and($seen['methods'])->toEqual([['method' => 'YAPE', 'amount' => 100.5], ['method' => 'CASH', 'amount' => 30]])
        ->and($seen['products'])->toEqual([['title' => 'Circuitos', 'sales' => 1], ['title' => 'Redes', 'sales' => 1]])
        ->and($seen['subscribers'])->toEqual(['paying' => 0, 'monthly' => 0, 'late' => 0, 'plans' => []]);
});

it('cada cifra pide su permiso, y nadie más que la administración las ve', function (): void {
    foreach (['docente', 'ana'] as $who) {
        ($this->as)($who);
        foreach (['/panel/institution?days=30', '/sales/summary?days=30', '/support/desk/recent'] as $path) {
            $this->school->call('GET', $path)->assertForbidden();
        }
    }
    ($this->as)('admin');
    ($this->restrict)(['reports.view']);
    ($this->as)('admin');
    $this->school->call('GET', '/panel/institution?days=30')->assertOk();
    $this->school->call('GET', '/sales/summary?days=30')->assertForbidden();
    $this->school->call('GET', '/support/desk/recent')->assertForbidden();
    $this->school->call('PUT', '/panel/layout', ['blocks' => [['id' => 'income', 'on' => false]]])->assertOk();
});
