<?php

declare(strict_types=1);

use App\Modules\Ai\Application\StudentGuard;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseParcels;
use App\Modules\Courses\Domain\AlikeNames;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY', 'template_json' => '{"off":[]}']);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    $this->rows = fn (string $table) => School::db()->table($table)->where('tenant_id', $this->school->tenant);
    $this->list = fn (): array => array_column($this->school->call('GET', '/course-categories')->assertOk()->json('data'), null, 'name');
    $this->create = fn (string $name, ?string $parent = null): string => array_column($this->school->call('POST', '/course-categories', ['name' => $name, 'parent' => $parent, 'sure' => true])->assertOk()->json('data'), 'id', 'name')[$name];
    /** Un curso visible, y en venta si lleva precio. */
    $this->make = function (string $title, string $category): string {
        $course = $this->school->call('POST', '/courses', ['title' => $title, 'category' => $category])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'LINK', 'title' => 'Uno', 'url' => 'https://ejemplo.test/'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        $this->school->call('PUT', "/sales/offers/{$course['id']}", ['price' => '100', 'listed' => true])->assertOk();

        return $course['id'];
    };
    $this->plan = fn (string $title, array $categories, array $courses = []) => $this->school->call('POST', '/sales/plans', ['title' => $title, 'price' => '50', 'listed' => true, 'courses' => $courses, 'categories' => $categories])->assertSuccessful();
    /** Los cursos de un plan, por su nombre. */
    $this->sold = fn (string $title): array => collect(collect($this->school->call('GET', '/sales/plans')->json('data'))->firstWhere('title', $title)['courses'])->pluck('title')->sort()->values()->all();
});

it('reconoce el nombre con una letra de más, sin tilde o en desorden, y no confunde los que son distintos', function (): void {
    foreach ([['Excel', 'Exxcel'], ['Excel', 'Ecxel'], ['Física', 'fisica'], ['Ofi mática', 'Ofimática'], ['Contabilidad', 'Contabilidades'], ['Excel básico', 'Exel basico'], ['Arte', 'Artes']] as [$a, $b]) {
        expect(AlikeNames::are($a, $b))->toBeTrue("$a / $b");
    }
    foreach ([['Inglés 1', 'Inglés 2'], ['Excel', 'Word'], ['Física', 'Química'], ['Excel', 'Excel avanzado'], ['Nivel A', 'Nivel B'], ['Sol', 'Sal'], ['中文', '日本']] as [$a, $b]) {
        expect(AlikeNames::are($a, $b))->toBeFalse("$a / $b");
    }
});

it('al crear una parecida avisa con cuántos cursos tiene la otra, desde la lista y desde el curso', function (): void {
    ($this->make)('Excel 1', 'Excel');
    ($this->make)('Excel 2', 'Excel');
    ($this->as)('docente');
    $this->school->call('POST', '/course-categories', ['name' => ' exxcel '])->assertConflict()->assertJsonPath('code', 'ALIKE')
        ->assertJsonPath('message', 'Ya existe «Excel» con 2 cursos. ¿Querías esa?')->assertJsonPath('alike.0.name', 'Excel')->assertJsonPath('alike.0.courses', 2);
    // Por el curso tampoco pasa en silencio, ni al crearlo ni en sus ajustes
    $this->school->call('POST', '/courses', ['title' => 'Otro', 'category' => 'Exxcel'])->assertJsonPath('errors.category.0', 'Ya existe «Excel» con 2 cursos. Elige esa, o créala igual desde la lista de categorías.');
    $course = $this->school->call('POST', '/courses', ['title' => 'Otro', 'category' => 'EXCEL'])->assertCreated()->assertJsonPath('data.category', 'Excel')->json('data.id');
    $this->school->call('PUT', "/courses/$course", ['category' => 'Exxcel'])->assertJsonValidationErrorFor('category');
    expect(($this->list)())->toHaveCount(1);
    // Quien está seguro la crea igual, y desde ahí es una más
    $this->school->call('POST', '/course-categories', ['name' => ' Exxcel ', 'sure' => true])->assertOk()->assertJsonPath('name', 'Exxcel');
    $this->school->call('PUT', "/courses/$course", ['category' => 'Exxcel'])->assertOk()->assertJsonPath('data.category', 'Exxcel');
    $this->school->call('GET', '/courses')->assertJsonPath('categories', ['Excel', 'Exxcel'])->assertJsonPath('areas.1', ['name' => 'Exxcel', 'drawing' => null, 'parent' => null]);
    // El docente agrega y elige; no ordena, no une y no elimina
    $id = ($this->list)()['Exxcel']['id'];
    $this->school->call('GET', "/course-categories/$id/uses")->assertForbidden();
    $this->school->call('POST', "/course-categories/$id/merge", ['into' => $id])->assertForbidden();
    ($this->as)('ana');
    $this->school->call('POST', '/course-categories', ['name' => 'Mía'])->assertForbidden();
});

it('al unir, el curso que estaba en «Exxcel» sí aparece en el plan de venta de «Excel»', function (): void {
    ($this->make)('Tablas', 'Excel');
    $exxcel = ($this->create)('Exxcel');
    ($this->make)('Macros', 'Exxcel');
    ($this->make)('Fórmulas', 'Exxcel');
    $excel = ($this->list)()['Excel']['id'];
    ($this->plan)('Todo Excel', [$excel]);
    ($this->plan)('El otro', [$exxcel]);
    $this->school->call('POST', '/sales/bundles', ['title' => 'Paquete', 'price' => '150', 'listed' => true, 'courses' => [], 'categories' => [$exxcel]])->assertSuccessful();
    expect(($this->sold)('Todo Excel'))->toBe(['Tablas'])->and(($this->sold)('El otro'))->toBe(['Fórmulas', 'Macros']);
    $this->school->call('GET', "/course-categories/$exxcel/uses")->assertOk()->assertJsonPath('data', ['plans' => 1, 'bundles' => 1, 'announcements' => 0, 'popups' => 0, 'words' => 0, 'interests' => 0, 'tests' => 0]);

    $this->school->call('POST', "/course-categories/$exxcel/merge", ['into' => $exxcel])->assertJsonValidationErrorFor('into');
    $this->school->call('POST', "/course-categories/$exxcel/merge", ['into' => $excel])->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Excel')->assertJsonPath('data.0.courses', 3);
    $all = ['Fórmulas', 'Macros', 'Tablas'];
    expect(($this->sold)('Todo Excel'))->toBe($all)->and(($this->sold)('El otro'))->toBe($all)
        ->and($this->school->call('GET', '/sales/offers')->json('bundles.0.courses'))->toHaveCount(3)
        ->and(($this->rows)('audit_events')->where('action', 'category.merged')->count())->toBe(1);
    // Y los que se publiquen después siguen entrando
    ($this->make)('Gráficos', 'Excel');
    expect(($this->sold)('El otro'))->toContain('Gráficos');
    $this->school->call('POST', "/course-categories/$exxcel/merge", ['into' => $excel])->assertNotFound();
});

it('unir pasa los anuncios, los avisos, las palabras de la IA, los intereses y las pruebas de nivel', function (): void {
    $from = ($this->create)('Exxcel');
    $into = ($this->create)('Excel');
    $me = ['tenant_id' => $this->school->tenant];
    $admin = ($this->rows)('users')->where('email', 'admin@ejemplo.test')->value('id');
    $field = (string) Str::uuid();
    $exam = ($this->make)('Macros', 'Exxcel');
    School::asSystem(function ($db) use ($me, $from, $into, $admin, $field): void {
        $db->table('announcements')->insert([...$me, 'title' => 'x', 'body' => 'x', 'audience' => 'ALL', 'category_id' => $from, 'author_id' => $admin]);
        $db->table('popups')->insert([...$me, 'title' => 'x', 'kind' => 'IMAGE_TEXT', 'body' => 'x', 'position' => 'CENTER', 'category_id' => $from, 'created_by' => $admin]);
        $db->table('ai_word_lists')->insert([[...$me, 'category_id' => $from, 'words_json' => '["uno","dos"]'], [...$me, 'category_id' => $into, 'words_json' => '["dos","tres"]']]);
        $db->table('own_fields')->insert([...$me, 'id' => $field, 'about' => 'PERSON', 'name' => 'Interés', 'kind' => 'CHOICE', 'choices_json' => '["A","B"]']);
        $db->table('own_choice_categories')->insert([[...$me, 'field_id' => $field, 'choice' => 'A', 'category_id' => $from], [...$me, 'field_id' => $field, 'choice' => 'A', 'category_id' => $into], [...$me, 'field_id' => $field, 'choice' => 'B', 'category_id' => $from]]);
        foreach ([['Exxcel', null], ['Excel', null], ['Exxcel', now()]] as [$name, $at]) {
            $submission = (string) Str::uuid();
            $db->table('submissions')->insert([...$me, 'id' => $submission, 'user_id' => $this->ana, 'mode' => 'DIAGNOSTIC']);
            $db->table('placement_results')->insert([...$me, 'user_id' => $this->ana, 'category' => $name, 'submission_id' => $submission, 'finished_at' => $at, 'difficulty' => $at ? 'BASIC' : null]);
        }
    });
    $this->school->call('POST', "/course-categories/$from/merge", ['into' => $into])->assertOk();
    $words = json_decode((string) ($this->rows)('ai_word_lists')->sole()->words_json, true);
    sort($words);
    expect(($this->rows)('announcements')->where('category_id', $into)->count())->toBe(1)->and(($this->rows)('popups')->where('category_id', $into)->count())->toBe(1)
        ->and($words)->toBe(['dos', 'tres', 'uno'])->and(($this->rows)('own_choice_categories')->orderBy('choice')->pluck('category_id', 'choice')->all())->toBe(['A' => $into, 'B' => $into])
        // La sin terminar que se repite se va; la terminada queda
        ->and(($this->rows)('placement_results')->pluck('category')->all())->toBe(['Excel', 'Excel'])->and(($this->rows)('courses')->where('id', $exam)->value('category'))->toBe('Excel');
});

it('elegir la madre incluye lo de sus hijas al vender, y sacar una hija la saca del plan', function (): void {
    $science = ($this->create)('Ciencias');
    $chemistry = ($this->create)('Química', $science);
    ($this->make)('Átomos', 'Química');
    ($this->make)('Método', 'Ciencias');
    $dance = ($this->create)('Danza');
    ($this->make)('Tango', 'Danza');
    expect(array_column(($this->list)(), 'path'))->toBe(['Ciencias', 'Ciencias › Química', 'Danza']);
    ($this->plan)('Ciencias', [$science]);
    ($this->plan)('Solo química', [$chemistry]);
    expect(($this->sold)('Ciencias'))->toBe(['Método', 'Átomos'])->and(($this->sold)('Solo química'))->toBe(['Átomos']);
    ($this->make)('Moléculas', 'Química');
    expect(($this->sold)('Ciencias'))->toContain('Moléculas')->and(($this->sold)('Solo química'))->toContain('Moléculas');
    // Guardar el nombre sin decir dónde va la deja en su sitio
    $this->school->call('PUT', "/course-categories/$chemistry", ['name' => 'Química'])->assertOk();
    expect(($this->sold)('Ciencias'))->toHaveCount(3);
    $this->school->call('PUT', "/course-categories/$dance", ['name' => 'Danza', 'parent' => $science])->assertOk();
    expect(($this->sold)('Ciencias'))->toContain('Tango');
    $this->school->call('PUT', "/course-categories/$dance", ['name' => 'Danza', 'parent' => null])->assertOk();
    expect(($this->sold)('Ciencias'))->not->toContain('Tango');

    // Una hija unida a otra que no está en la madre: lo que ya se vendía por la madre se sigue vendiendo
    $this->school->call('POST', "/course-categories/$chemistry/merge", ['into' => $dance])->assertOk();
    expect(($this->sold)('Ciencias'))->toBe(['Moléculas', 'Método', 'Átomos'])->and(($this->sold)('Solo química'))->toBe(['Moléculas', 'Tango', 'Átomos']);
});

it('hay un solo nivel, y la madre no se une dentro de una hija', function (): void {
    $a = ($this->create)('Ciencias');
    $b = ($this->create)('Química', $a);
    $c = ($this->create)('Letras');
    $put = fn (string $id, string $name, ?string $parent) => $this->school->call('PUT', "/course-categories/$id", ['name' => $name, 'parent' => $parent]);
    $put($c, 'Letras', $b)->assertJsonValidationErrorFor('parent');
    $put($a, 'Ciencias', $c)->assertJsonValidationErrorFor('parent');
    $put($c, 'Letras', $c)->assertJsonValidationErrorFor('parent');
    // Aunque alguien se salte la pantalla, la base tampoco lo deja
    expect(fn () => School::asSystem(fn ($db) => $db->table('course_categories')->where('id', $c)->update(['parent_id' => $b])))->toThrow('CATEGORY_TOO_DEEP');
    $this->school->call('POST', "/course-categories/$a/merge", ['into' => $b])->assertJsonValidationErrorFor('into');
    $this->school->call('POST', "/course-categories/$a/merge", ['into' => $c])->assertOk();
    expect(array_column(($this->list)(), 'path'))->toBe(['Letras', 'Letras › Química']);
    $other = new School($this);
    $other->person('COORDINATOR', 'otro@ejemplo.test');
    $other->signIn('otro@ejemplo.test')->assertOk();
    $other->call('POST', "/course-categories/$b/merge", ['into' => $c])->assertNotFound();
    $other->call('POST', '/course-categories', ['name' => 'X', 'parent' => $c])->assertJsonValidationErrorFor('parent');
});

it('no elimina la que tiene cursos u otras dentro, y dice por qué; el orden se mantiene', function (): void {
    $excel = ($this->create)('Excel');
    $course = $this->school->call('POST', '/courses', ['title' => 'Uno', 'category' => 'Excel'])->json('data.id');
    $this->school->call('DELETE', "/course-categories/$excel")->assertJsonPath('errors.name.0', '«Excel» tiene 1 curso. Únela con otra, o cambia de categoría esos cursos, y después elimínala.');
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.category', 'Excel');
    $word = ($this->create)('Word');
    $basic = ($this->create)('Básico', $word);
    $pro = ($this->create)('Avanzado', $word);
    $this->school->call('DELETE', "/course-categories/$word")->assertJsonPath('errors.name.0', 'Tiene otras categorías dentro. Sácalas primero, o únela con otra.');
    $this->school->call('PUT', '/course-categories/order', ['ids' => [$word, $pro, $basic, $excel]])->assertOk();
    $this->school->call('GET', '/courses')->assertJsonPath('categories', ['Word', 'Avanzado', 'Básico', 'Excel']);
    $this->school->call('PUT', "/courses/$course", ['category' => null])->assertOk();
    $this->school->call('DELETE', "/course-categories/$excel")->assertOk()->assertJsonCount(3, 'data');
});

it('un anuncio a la madre llega a quien lleva un curso de la hija', function (): void {
    $science = ($this->create)('Ciencias');
    ($this->create)('Química', $science);
    $course = ($this->make)('Átomos', 'Química');
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', '/announcements', ['title' => 'Feria', 'body' => 'El lunes.', 'audience' => 'STUDENTS', 'category_id' => $science, 'email' => false])->assertSuccessful();
    ($this->as)('ana');
    $this->school->call('GET', '/announcements')->assertJsonPath('data.0.title', 'Feria');
});

it('las palabras que la IA no toca en la madre valen en los cursos de la hija, y no en los de otra', function (): void {
    $science = ($this->create)('Ciencias');
    ($this->create)('Química', $science);
    [$inside, $outside] = [($this->make)('Átomos', 'Química'), ($this->make)('Tango', 'Danza')];
    ($this->rows)('ai_word_lists')->insert(['tenant_id' => $this->school->tenant, 'category_id' => $science, 'words_json' => '["pólvora"]']);
    $blocks = fn (string $course): bool => app(TenantContext::class)->runForTenant($this->school->tenant, fn (): bool => app(StudentGuard::class)->blocks('¿Cómo se hace la pólvora?', $course));
    expect($blocks($inside))->toBeTrue()->and($blocks($outside))->toBeFalse();
});

it('la prueba de nivel y el reparto por categoría incluyen lo de las hijas', function (): void {
    $science = ($this->create)('Ciencias');
    ($this->create)('Química', $science);
    ($this->make)('Átomos', 'Química');
    $inside = fn (string $name): array => app(TenantContext::class)->runForTenant($this->school->tenant, fn (): array => app(CourseCategories::class)->within($name));
    expect($inside('Ciencias'))->toEqualCanonicalizing(['Ciencias', 'Química'])->and($inside('Química'))->toBe(['Química'])->and($inside('No existe'))->toBe(['No existe']);
    ($this->as)('ana');
    $this->school->call('GET', '/catalog/level?category=Ciencias')->assertOk();
    $this->school->call('GET', '/catalog')->assertJsonPath('areas.1', ['name' => 'Química', 'drawing' => null, 'parent' => 'Ciencias']);
});

it('un curso traído de otra institución dice si su categoría se parece a una de aquí', function (): void {
    ($this->make)('Tablas', 'Exxcel');
    $id = ($this->rows)('courses')->where('title', 'Tablas')->value('id');
    $inside = fn (School $school, string $who, Closure $do): mixed => app(TenantContext::class)->runForTenant($school->tenant, function () use ($who, $do): mixed {
        app(TenantContext::class)->setActor($who, 'COORDINATOR');

        return $do();
    });
    $parcel = $inside($this->school, ($this->rows)('users')->where('email', 'admin@ejemplo.test')->value('id'), fn (): array => app(CourseParcels::class)->pack($id));
    $other = new School($this);
    $me = $other->person('COORDINATOR', 'otro@ejemplo.test');
    School::db()->table('course_categories')->insert(['tenant_id' => $other->tenant, 'name' => 'Excel']);
    $done = $inside($other, $me, fn (): array => app(CourseParcels::class)->unpack($parcel, fn (string $old): string => (string) Str::uuid()));
    expect($done['left'])->toContain('Su categoría «Exxcel» se creó. Ya existe «Excel» sin cursos. Si son la misma, únelas en «Cursos», «Categorías».');
});
