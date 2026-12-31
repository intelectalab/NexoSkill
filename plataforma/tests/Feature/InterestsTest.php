<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'luis' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY', 'template_json' => '{"off":[]}']);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->sell = function (string $title, string $category, array $students = []): string {
        ($this->as)('docente');
        $course = $this->school->call('POST', '/courses', ['title' => $title])->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'Uno', 'type' => 'TEXT', 'text' => 'x'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => $students]);
        School::asSystem(fn ($db) => $db->table('courses')->where('id', $course['id'])->update(['category' => $category]));
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        ($this->as)('admin');
        $this->school->call('PUT', "/sales/offers/{$course['id']}", ['price' => '90', 'parts' => 1, 'listed' => true])->assertOk();

        return $course['id'];
    };
    $this->category = fn (string $name): string => School::db()->table('course_categories')->where('tenant_id', $this->school->tenant)->where('name', $name)->value('id');
    $this->field = fn (array $more = []): array => ['name' => '¿Qué te interesa?', 'kind' => 'CHOICE', 'choices' => ['Ciencias', 'Letras'], 'recommends' => true, ...$more];
});

it('«Para ti» trae lo de sus intereses donde aún no está, y sin intereses no trae nada', function (): void {
    [$biology, $chemistry, $history] = [($this->sell)('Biología', 'Naturales'), ($this->sell)('Química', 'Exactas', [$this->luis]), ($this->sell)('Historia', 'Humanidades')];
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertOk()->assertJsonPath('interest', null)->assertJsonPath('for_you', []);
    $this->school->call('PUT', '/catalog/interest', ['choice' => 'Ciencias'])->assertNotFound();

    ($this->as)('admin');
    $links = [['choice' => 'Ciencias', 'category' => ($this->category)('Naturales')], ['choice' => 'Ciencias', 'category' => ($this->category)('Exactas')], ['choice' => 'Ya no existe', 'category' => ($this->category)('Exactas')]];
    $saved = $this->school->call('PUT', '/own-fields/people', ['fields' => [($this->field)(['links' => $links])]])->assertOk()->json('data.0');
    expect($saved['recommends'])->toBeTrue()->and($saved['links'])->toHaveCount(2);

    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonPath('interest', ['name' => '¿Qué te interesa?', 'choices' => ['Ciencias', 'Letras'], 'mine' => null])->assertJsonPath('for_you', []);
    $this->school->call('PUT', '/catalog/interest', ['choice' => 'Danza'])->assertJsonValidationErrorFor('choice');
    // Química también es de ciencias, pero ya está dentro; el catálogo sigue completo
    $this->school->call('PUT', '/catalog/interest', ['choice' => 'Ciencias'])->assertOk()->assertJsonPath('interest.mine', 'Ciencias')->assertJsonPath('for_you', [$biology])->assertJsonCount(3, 'data');
    $this->school->call('PUT', '/catalog/interest', ['choice' => 'Letras'])->assertJsonPath('for_you', []);
    $this->school->call('PUT', '/catalog/interest', ['choice' => null])->assertJsonPath('interest.mine', null)->assertJsonPath('for_you', []);
});

it('solo un dato recomienda, y tiene que ser una lista', function (): void {
    ($this->as)('admin');
    $this->school->call('PUT', '/own-fields/people', ['fields' => [($this->field)(), ($this->field)(['name' => 'Otro'])]])->assertJsonValidationErrorFor('fields');
    $this->school->call('PUT', '/own-fields/people', ['fields' => [['name' => 'Sede', 'kind' => 'TEXT', 'recommends' => true]]])->assertOk()->assertJsonPath('data.0.recommends', false);
    $fields = $this->school->call('PUT', '/own-fields/people', ['fields' => [($this->field)(), ($this->field)(['name' => 'Otro', 'recommends' => false])]])->assertOk()->json('data');
    // Pasa de uno a otro sin chocar
    $this->school->call('PUT', '/own-fields/people', ['fields' => [[...$fields[0], 'recommends' => false], [...$fields[1], 'recommends' => true]]])->assertOk()->assertJsonPath('data.0.recommends', false)->assertJsonPath('data.1.recommends', true);
});

it('un interesado que marcó ciencias sale al buscar a quién anunciarle un curso de esa categoría', function (): void {
    $biology = ($this->sell)('Biología', 'Naturales');
    ($this->sell)('Historia', 'Humanidades');
    ($this->as)('admin');
    $this->school->call('PUT', '/own-fields/leads', ['fields' => [($this->field)(['links' => [['choice' => 'Ciencias', 'category' => ($this->category)('Naturales')]]])]])->assertOk();
    $field = $this->school->call('GET', '/own-fields/leads')->json('data.0.id');
    foreach (['Ana' => ['own' => [$field => 'Ciencias']], 'Beto' => ['own' => [$field => 'Letras']], 'Caro' => ['product' => $biology], 'Dina' => []] as $name => $more) {
        $this->school->call('POST', '/sales/leads', ['name' => $name, 'email' => mb_strtolower($name).'@ejemplo.test', 'source' => 'MANUAL', ...$more])->assertCreated();
    }
    $found = fn (string $query): array => collect($this->school->call('GET', "/sales/leads?$query")->assertOk()->json('data'))->pluck('name')->sort()->values()->all();
    expect($found('area='.($this->category)('Naturales')))->toBe(['Ana', 'Caro'])->and($found('area='.($this->category)('Humanidades')))->toBe([])->and($found(''))->toHaveCount(4);
    expect(array_column($this->school->call('GET', '/sales/leads/setup')->assertOk()->json('data.areas'), 'name'))->toContain('Naturales');
});

it('quien pide información en la página pública puede decir qué le interesa', function (): void {
    ($this->as)('admin');
    $this->school->call('PUT', '/own-fields/leads', ['fields' => [($this->field)()]])->assertOk();
    $draft = $this->school->call('GET', '/institution/web')->assertOk()->json('data.draft');
    $this->school->call('PUT', '/institution/web', ['sections' => $draft['sections'], 'phone' => '01 555 0101'])->assertOk();
    $this->school->call('POST', '/institution/web/publish')->assertOk();
    $this->school->call('DELETE', '/session');
    $this->school->call('GET', '/web')->assertOk()->assertJsonPath('data.asks', ['name' => '¿Qué te interesa?', 'choices' => ['Ciencias', 'Letras']]);
    $this->school->call('POST', '/web/leads', ['name' => 'Ana', 'email' => 'ana@ejemplo.test', 'consent' => true, 'choice' => 'Ciencias'])->assertNoContent();
    // Una opción inventada no se guarda, y no le impide escribir
    $this->school->call('POST', '/web/leads', ['name' => 'Beto', 'email' => 'beto@ejemplo.test', 'consent' => true, 'choice' => '<b>x</b>'])->assertNoContent();
    expect(School::db()->table('own_values')->where('tenant_id', $this->school->tenant)->pluck('value')->all())->toBe(['Ciencias']);
});
