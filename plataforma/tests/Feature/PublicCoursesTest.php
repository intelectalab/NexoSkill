<?php

declare(strict_types=1);

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->settings = fn (array $values) => School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($values);
    ($this->settings)(['level' => 'CENTER', 'template_json' => '{"off":[]}']);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person(email: 'eva@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    /** Un curso visible, con algo dentro. */
    $this->course = function (string $title, array $about = []): string {
        $made = $this->school->call('POST', '/courses', ['title' => $title, ...$about])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$made['id']}/items", ['section_id' => $made['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Uno', 'text' => 'x'])->assertCreated();
        $this->school->call('POST', "/courses/{$made['id']}/publish")->assertOk();

        return $made['id'];
    };
    $this->price = fn (string $course, array $more = []) => $this->school->call('PUT', "/sales/offers/$course", ['price' => '4321', 'parts' => 1, 'listed' => true, ...$more])->assertOk();
    $this->set = fn (string $course, array $change) => $this->school->call('PUT', "/courses/$course", $change)->assertOk();
    // Los precios no los ve el equipo de NexoSkill: se tocan como la institución
    $this->inside = fn (Closure $do) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($do));
    $this->web = fn () => $this->school->call('GET', '/web')->assertOk();
    $this->titles = fn (): array => array_column(($this->web)()->json('data.courses'), 'title');
    $this->publish = fn (array $change = []) => $this->school->call('PUT', '/institution/web', ['sections' => array_map(fn (array $s): array => $s['kind'] === 'COURSES' ? [...$s, ...$change] : $s, $this->school->call('GET', '/institution/web')->json('data.draft.sections'))])->assertOk()
        && $this->school->call('POST', '/institution/web/publish')->assertOk();
});

it('un curso nace sin salir afuera, y uno interno no sale aunque tenga precio', function (): void {
    ($this->publish)();
    $course = ($this->course)('Costura');
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.is_public', false);
    ($this->price)($course);
    expect(($this->web)()->getContent())->not->toContain('Costura')->not->toContain('4321');
    $this->school->call('GET', "/web/page?curso=$course");
    // Quien estudia aquí lo sigue encontrando en su catálogo
    ($this->as)('eva');
    $this->school->call('GET', '/catalog')->assertOk()->assertJsonPath('data.0.title', 'Costura')->assertJsonPath('data.0.price', '4321.00');

    ($this->as)('admin');
    ($this->set)($course, ['is_public' => true]);
    ($this->web)()->assertJsonPath('data.courses.0.price', '4321.00');
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.is_public', true);
    $this->school->call('GET', '/sales/offers')->assertJsonPath('data.0.public', true)->assertJsonPath('data.0.featured', false);
    // Oculto para los alumnos, tampoco está afuera
    $this->school->call('PUT', "/courses/$course/visible", ['visible' => false])->assertOk();
    expect(($this->titles)())->toBe([]);
    expect(School::db()->table('audit_events')->where('tenant_id', $this->school->tenant)->where('action', 'course.on_web')->count())->toBe(1);
});

it('sin precio se anuncia y se puede pedir, pero no se compra ni entra al catálogo', function (): void {
    ($this->publish)();
    $course = ($this->course)('Bordado', ['is_public' => true]);
    ($this->web)()->assertJsonPath('data.courses.0.title', 'Bordado')->assertJsonPath('data.courses.0.price', null)->assertJsonPath('data.courses.0.buy', false)->assertJsonPath('data.courses.0.with_key', null);
    $this->school->call('GET', '/institution/web')->assertJsonPath('data.courses.0.title', 'Bordado');
    $this->school->call('DELETE', '/session');
    $this->school->call('POST', '/web/leads', ['name' => 'Rocío Paz', 'email' => 'rocio@ejemplo.test', 'phone' => '', 'message' => '', 'consent' => true, 'product_id' => $course])->assertNoContent();
    ($this->as)('admin');
    $this->school->call('GET', '/sales/leads')->assertJsonPath('data.0.interest', 'Bordado');
    ($this->as)('eva');
    $this->school->call('GET', '/catalog')->assertOk()->assertJsonPath('data', []);
    expect($this->school->call('POST', '/orders', ['product_id' => $course, 'bundle' => false])->status())->toBeGreaterThanOrEqual(400);
});

it('un curso gratuito también va primero', function (): void {
    ($this->publish)();
    ($this->price)(($this->course)('Álgebra', ['is_public' => true]));
    $free = ($this->course)('Taller', ['is_public' => true, 'self_enroll' => true]);
    ($this->set)($free, ['is_featured' => true]);
    $courses = array_column(($this->web)()->json('data.courses'), null, 'title');
    expect($courses['Taller']['featured'])->toBeTrue()->and($courses['Taller']['price'])->toBe('0.00')->and($courses['Álgebra']['featured'])->toBeFalse();
    // Guardar un precio sin decirlo no lo cambia
    ($this->price)($free);
    expect(array_column(($this->web)()->json('data.courses'), 'featured', 'title')['Taller'])->toBeTrue();
    ($this->price)($free, ['featured' => false, 'public' => false]);
    expect(($this->titles)())->toBe(['Álgebra']);
});

it('la copia de un curso no sale afuera sola, y lo decide quien puede mostrar cursos', function (): void {
    $course = ($this->course)('Costura', ['is_public' => true, 'is_featured' => true]);
    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Costura 2'])->assertCreated()->assertJsonPath('data.is_public', false)->assertJsonPath('data.is_featured', false)->json('data.id');
    $this->school->call('POST', "/courses/$course/copy", ['title' => 'Costura 3', 'is_public' => true])->assertCreated()->assertJsonPath('data.is_public', true);
    // Una docente que edita sus cursos, pero no los muestra
    $rosa = $this->school->person('TEACHER', 'rosa@ejemplo.test');
    $role = $this->school->call('POST', '/roles', ['name' => 'Edita', 'base_role' => 'TEACHER', 'permissions' => ['courses.edit']])->assertCreated()->json('created');
    $this->school->call('PUT', "/people/$rosa/role", ['role_id' => $role])->assertOk();
    $this->school->call('PUT', "/courses/$copy/teachers", ['teacher_ids' => [$rosa]])->assertNoContent();
    ($this->as)('rosa');
    ($this->set)($copy, ['is_public' => true, 'summary' => 'Para empezar.']);
    $this->school->call('GET', "/courses/$copy")->assertJsonPath('data.is_public', false)->assertJsonPath('data.summary', 'Para empezar.');
});

it('una institución que no vende también anuncia sus cursos, sin precios ni paquetes', function (): void {
    ($this->publish)();
    ($this->price)(($this->course)('Costura', ['is_public' => true]));
    ($this->settings)(['template_json' => '{"off":["sales"]}']);
    ($this->web)()->assertJsonPath('data.sells', false)->assertJsonPath('data.courses.0.title', 'Costura')->assertJsonPath('data.courses.0.price', null)->assertJsonPath('data.bundles', []);
    School::db()->table('courses')->where('tenant_id', $this->school->tenant)->update(['is_public' => false]);
    expect(array_column(($this->web)()->json('data.page.sections'), 'kind'))->not->toContain('COURSES');
});

it('del pago por módulos sale desde cuánto y el total, sin fechas ni avisos de configuración', function (): void {
    ($this->publish)();
    $course = ($this->course)('Seguridad', ['is_public' => true]);
    $pay = fn (array $change = []) => $this->school->call('PUT', "/sales/offers/$course/modules", ['initial' => '100', 'amounts' => ['200'], 'first_part' => 'NEXT_MONTH', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0,
        'sells_to' => 'ALL', 'in_order' => false, 'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => false, 'opens' => null, 'listed' => true, ...$change]);
    $pay()->assertOk();
    $shown = ($this->web)()->json('data.courses.0');
    expect($shown['modules'])->toBe(['start' => '100.00', 'total' => '300.00'])->and($shown['parts'])->toBe(2);
    // Al comprar, completo
    ($this->as)('eva');
    expect($this->school->call('GET', '/catalog')->json('data.0.modules.calendar'))->toHaveCount(2);
    // Un módulo que ningún pago abre: se anuncia sin precio
    ($this->as)('admin');
    ($this->inside)(fn () => DB::table('course_offers')->where('tenant_id', $this->school->tenant)->update(['modules_auto' => false, 'listed' => true]));
    ($this->inside)(fn () => DB::table('course_offer_parts')->where('tenant_id', $this->school->tenant)->delete());
    ($this->web)()->assertJsonPath('data.courses.0.title', 'Seguridad');
});

it('el docente sale solo si se eligió mostrarlo, sin quien ayuda ni sus datos', function (): void {
    $course = ($this->course)('Costura', ['is_public' => true]);
    foreach (['rosa' => 'TEACHER', 'beto' => 'ASSISTANT'] as $name => $role) {
        $id = $this->school->person('TEACHER', "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $id)->update(['first_name' => ucfirst($name), 'last_name' => 'Quispe']));
        School::db()->table('course_teachers')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $course, 'user_id' => $id, 'role' => $role]);
    }
    ($this->publish)();
    expect(($this->web)()->getContent())->not->toContain('Quispe');
    ($this->publish)(['show' => ['TEACHER', 'IMAGE']]);
    $shown = ($this->web)()->assertJsonPath('data.courses.0.teachers', ['Rosa Quispe']);
    expect($shown->getContent())->not->toContain('Beto')->not->toContain('rosa@');
});

it('el fondo de una sección admite el acento y un color propio, comprobado', function (): void {
    ($this->publish)(['tone' => 'ACCENT']);
    ($this->web)()->assertJsonPath('data.page.sections.1.tone', 'ACCENT')->assertJsonPath('data.page.sections.1.color', null);
    ($this->publish)(['tone' => 'OWN', 'color' => '#FF7A00']);
    ($this->web)()->assertJsonPath('data.page.sections.1.tone', 'OWN')->assertJsonPath('data.page.sections.1.color', '#ff7a00')->assertJsonPath('data.page.sections.0.color', null);
    $sections = $this->school->call('GET', '/institution/web')->json('data.draft.sections');
    foreach (['red', '#fff', 'url(https://otro.test)', "#ff7a00\n", '#ff7a00;x'] as $bad) {
        $answer = $this->school->call('PUT', '/institution/web', ['sections' => [[...$sections[0], 'tone' => 'OWN', 'color' => $bad]]]);
        // El espacio del final se recorta antes de comprobarlo
        $bad === "#ff7a00\n" ? $answer->assertOk() : $answer->assertUnprocessable();
    }
    $this->school->call('PUT', '/institution/web', ['sections' => [[...$sections[0], 'tone' => 'OWN', 'color' => null]]])->assertUnprocessable();
});

it('al actualizar, lo que hoy está afuera sigue afuera y lo demás no se abre', function (): void {
    preg_match_all('/^UPDATE courses .+?;$/ms', File::get(database_path('sql/123_cursos_en_la_pagina_publica.sql')), $found);
    expect($found[0])->toHaveCount(2);
    $ids = [];
    foreach (['Vendido', 'Gratuito', 'Empresas', 'Guardado', 'Interno'] as $title) {
        $ids[$title] = ($this->course)($title, $title === 'Gratuito' ? ['self_enroll' => true] : []);
    }
    ($this->price)($ids['Vendido']);
    ($this->price)($ids['Empresas']);
    ($this->price)($ids['Guardado'], ['listed' => false]);
    ($this->inside)(fn () => DB::table('course_offers')->where('tenant_id', $this->school->tenant)->where('course_id', $ids['Empresas'])->update(['sells_to' => 'COMPANIES']));
    ($this->inside)(fn () => DB::table('course_offers')->where('tenant_id', $this->school->tenant)->where('course_id', $ids['Vendido'])->update(['featured' => true]));
    $run = fn (): array => ($this->inside)(function () use ($found): array {
        $mine = fn () => DB::table('courses')->where('tenant_id', $this->school->tenant);
        $mine()->update(['is_public' => false, 'is_featured' => false]);
        foreach ($found[0] as $sql) {
            DB::statement(rtrim($sql, ';')." AND c.tenant_id = '{$this->school->tenant}'");
        }

        return $mine()->where('is_public', true)->orderBy('title')->pluck('is_featured', 'title')->all();
    });
    expect($run())->toBe(['Gratuito' => false, 'Vendido' => true]);
    ($this->settings)(['template_json' => null]);
    expect($run())->toHaveCount(2);
    ($this->settings)(['template_json' => '{"off":["sales"]}']);
    expect($run())->toBe([]);
    ($this->settings)(['level' => 'SCHOOL', 'template_json' => null]);
    expect($run())->toBe([]);
});
