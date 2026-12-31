<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->set = fn (array $values) => School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($values);
    ($this->set)(['level' => 'CENTER', 'template_json' => '{"off":[]}', 'contact_phone' => '01 555 0101']);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person(email: 'luis@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->out = fn () => $this->school->call('DELETE', '/session');
    $this->draft = fn (): array => $this->school->call('GET', '/institution/web')->assertOk()->json('data.draft');
    $this->save = fn (array $change) => $this->school->call('PUT', '/institution/web', $change);
    /** El borrador con cambios en una sección. */
    $this->with = fn (string $kind, array $change): array => array_map(fn (array $s): array => $s['kind'] === $kind ? [...$s, ...$change] : $s, ($this->draft)()['sections']);
    $this->item = ['title' => null, 'detail' => null, 'text' => null, 'image' => null, 'allowed' => false];
    $this->publish = fn () => $this->school->call('POST', '/institution/web/publish');
    $this->kinds = fn (): array => array_column($this->school->call('GET', '/web')->assertOk()->json('data.page.sections'), 'kind');
    ($this->as)('admin');
});

it('nada se ve afuera hasta publicarlo, y lo vacío tampoco se publica', function (): void {
    expect(array_column(($this->draft)()['sections'], 'kind'))->toBe(['HERO', 'COURSES', 'WHY', 'TEACHERS', 'FAQ', 'REVIEWS', 'CONTACT'])
        ->and(($this->draft)()['phone'])->toBe('01 555 0101');
    ($this->save)(['sections' => ($this->with)('WHY', ['text' => 'Clases en **vivo**.'])])->assertOk()->assertJsonPath('data', ['open' => false, 'published_at' => null, 'changed' => true]);
    $this->school->call('PUT', '/institution/web/open', ['open' => true])->assertStatus(409);
    ($this->out)();
    $this->school->call('GET', '/web')->assertNotFound();
    $this->school->call('GET', '/institution')->assertJsonPath('data.web', false);

    ($this->as)('admin');
    ($this->publish)()->assertOk()->assertJsonPath('data.open', true)->assertJsonPath('data.changed', false);
    ($this->save)(['foot' => 'Desde 2010', 'whatsapp' => '+51 999-888-777'])->assertOk()->assertJsonPath('data.changed', true);
    ($this->out)();
    // Docentes, preguntas y opiniones siguen vacías o apagadas
    expect(($this->kinds)())->toBe(['HERO', 'COURSES', 'WHY', 'CONTACT']);
    $this->school->call('GET', '/web')->assertJsonPath('data.page.foot', null);
    $this->school->call('GET', '/institution')->assertJsonPath('data.web', true);

    ($this->as)('admin');
    ($this->publish)()->assertOk();
    $this->school->call('GET', '/web')->assertJsonPath('data.page.foot', 'Desde 2010')->assertJsonPath('data.page.whatsapp', '51999888777');
    $this->school->call('PUT', '/institution/web/open', ['open' => false])->assertOk();
    $this->school->call('GET', '/web')->assertNotFound();
    $this->school->call('PUT', '/institution/web/open', ['open' => true])->assertOk()->assertJsonPath('data.open', true);
});

it('las secciones se ordenan, se apagan y se agregan', function (): void {
    [$hero, $courses, $why] = ($this->draft)()['sections'];
    $text = [...$why, 'id' => 'libre-1', 'kind' => 'TEXT', 'title' => 'Horarios', 'text' => 'De lunes a viernes.'];
    $places = [...$why, 'id' => 'sedes', 'kind' => 'CAMPUSES', 'title' => 'Dónde estamos'];
    $this->school->call('POST', '/campuses', ['name' => 'Sede Norte', 'address' => 'Av. Perú 123', 'open' => true, 'manager_id' => null, 'capacity' => null])->assertCreated();
    ($this->save)(['sections' => [$text, $hero, [...$courses, 'on' => false], $places, [...$text, 'id' => 'libre-2']]])->assertOk();
    ($this->publish)()->assertOk();
    expect(($this->kinds)())->toBe(['TEXT', 'HERO', 'CAMPUSES', 'TEXT']);
    $this->school->call('GET', '/web')->assertJsonPath('data.campuses', [['name' => 'Sede Norte', 'address' => 'Av. Perú 123']])->assertJsonPath('data.courses', []);
    ($this->save)(['sections' => [$hero, [...$hero, 'id' => 'otra']]])->assertJsonValidationErrorFor('sections');
    ($this->save)(['sections' => []])->assertJsonValidationErrorFor('sections');
});

it('una opinión se publica solo con permiso de su autor', function (): void {
    $review = [...$this->item, 'title' => 'Rosa Quiroz', 'detail' => 'Alumna', 'text' => 'Aprendí mucho.'];
    ($this->save)(['sections' => ($this->with)('REVIEWS', ['on' => true, 'items' => [$review]])])->assertOk();
    ($this->publish)()->assertUnprocessable()->assertJsonPath('errors', ['sections.5.items.0.allowed' => ['Falta el permiso de Rosa Quiroz para publicar su opinión.']]);
    ($this->save)(['sections' => ($this->with)('REVIEWS', ['items' => [[...$review, 'allowed' => true]]])])->assertOk();
    ($this->publish)()->assertOk();
    expect(($this->kinds)())->toContain('REVIEWS');
});

it('las direcciones de sus redes son de esas redes, y lo que está mal no se guarda', function (array $change, string $field): void {
    ($this->save)([...$change, 'foot' => 'Hola'])->assertJsonValidationErrorFor($field);
    expect(($this->draft)()['foot'])->toBeNull();
})->with([
    [['facebook' => 'https://otrositio.test/facebook.com/x'], 'facebook'], [['instagram' => 'javascript:alert(1)'], 'instagram'], [['youtube' => 'http://www.youtube.com/x'], 'youtube'],
    [['whatsapp' => 'escríbeme'], 'whatsapp'], [['email' => 'no'], 'email'], [['seo_title' => str_repeat('a', 71)], 'seo_title'], [['seo_image' => 'x'], 'seo_image'],
]);

it('guarda veinte versiones, y volver a una no la publica', function (): void {
    foreach (range(1, 22) as $n) {
        ($this->save)(['foot' => "Pie $n"])->assertOk();
        ($this->publish)()->assertOk();
    }
    $versions = $this->school->call('GET', '/institution/web/versions')->assertOk()->assertJsonCount(20, 'data')->assertJsonPath('data.0.number', 22)->json('data');
    expect($versions[19]['number'])->toBe(3)->and($versions[0]['author'])->not->toBeNull();
    $this->school->call('POST', "/institution/web/versions/{$versions[19]['id']}")->assertOk()->assertJsonPath('data.draft.foot', 'Pie 3')->assertJsonPath('data.changed', true);
    $this->school->call('GET', '/web')->assertJsonPath('data.page.foot', 'Pie 22');
    $this->school->call('POST', '/institution/web/versions/'.Str::uuid())->assertNotFound();
});

it('solo entrega las imágenes que la página publicada muestra', function (): void {
    Storage::fake('files');
    $upload = fn (): string => $this->school->call('POST', '/text-files', ['file' => UploadedFile::fake()->image('foto.jpg', 900, 600), 'kind' => 'image'])->assertCreated()->json('data.id');
    [$hero, $teacher, $inText, $shared, $hidden] = [$upload(), $upload(), $upload(), $upload(), $upload()];
    ($this->save)(['sections' => ($this->with)('HERO', ['image' => $hero, 'text' => "![Aula](imagen:$inText)"])])->assertOk();
    ($this->save)(['sections' => ($this->with)('TEACHERS', ['items' => [[...$this->item, 'title' => 'Rosa', 'image' => $teacher]]]), 'seo_image' => $shared])->assertOk();
    ($this->publish)()->assertOk();
    ($this->save)(['sections' => ($this->with)('WHY', ['image' => $hidden])])->assertOk();
    ($this->out)();
    foreach ([$hero, $teacher, $inText, $shared] as $id) {
        $this->school->call('GET', "/web/files/$id")->assertOk()->assertHeader('Content-Type', 'image/webp');
    }
    // Todavía está en el borrador
    $this->school->call('GET', "/web/files/$hidden")->assertNotFound();
});

it('sin marca propia en su plan cambia los textos y el contacto, no las secciones ni las imágenes', function (): void {
    ($this->set)(['own_brand' => false]);
    $sent = array_reverse(($this->with)('HERO', ['title' => 'Capacítate', 'on' => false, 'image' => (string) Str::uuid(), 'items' => [[...$this->item, 'title' => 'Uno', 'image' => (string) Str::uuid()]]]));
    ($this->save)(['sections' => $sent, 'seo_image' => (string) Str::uuid(), 'email' => 'hola@ejemplo.test'])->assertOk();
    $draft = ($this->draft)();
    expect($draft['sections'][0])->toMatchArray(['kind' => 'HERO', 'title' => 'Capacítate', 'on' => true, 'image' => null])
        ->and($draft['sections'][0]['items'][0])->toMatchArray(['title' => 'Uno', 'image' => null])
        ->and($draft['seo_image'])->toBeNull()->and($draft['email'])->toBe('hola@ejemplo.test');
    ($this->publish)()->assertOk();
    $version = $this->school->call('GET', '/institution/web/versions')->json('data.0.id');
    $this->school->call('POST', "/institution/web/versions/$version")->assertForbidden();
});

it('una institución que no vende tiene su página, sin cursos ni Prospectos', function (): void {
    ($this->set)(['level' => 'SCHOOL', 'template_json' => '{"off":["sales"]}']);
    expect(array_column(($this->draft)()['sections'], 'kind'))->not->toContain('COURSES')->and(($this->draft)()['sections'][0]['button'])->toBe('Ingresar');
    ($this->publish)()->assertOk();
    ($this->out)();
    $this->school->call('GET', '/web')->assertOk()->assertJsonPath('data.sells', false);
    $this->school->call('POST', '/web/leads', ['name' => 'Ana', 'email' => 'ana@ejemplo.test', 'consent' => true])->assertNotFound();
});

it('la edita solo la administración de esa institución', function (): void {
    ($this->save)(['foot' => 'Solo nuestro'])->assertOk();
    ($this->publish)()->assertOk();
    $version = $this->school->call('GET', '/institution/web/versions')->json('data.0.id');
    ($this->as)('luis');
    $this->school->call('GET', '/institution/web')->assertForbidden();
    ($this->publish)()->assertForbidden();
    $other = new School($this);
    $other->person('COORDINATOR', 'admin@ejemplo.test');
    $other->signIn('admin@ejemplo.test')->assertOk();
    $other->call('GET', '/institution/web')->assertOk()->assertJsonPath('data.draft.foot', null)->assertJsonPath('data.published_at', null);
    $other->call('GET', '/institution/web/versions')->assertJsonCount(0, 'data');
    $other->call('POST', "/institution/web/versions/$version")->assertNotFound();
});

it('Google y quien comparte el enlace reciben su título y su imagen, sin poder colar código', function (): void {
    if (! is_dir(resource_path('site'))) {
        mkdir(resource_path('site'));
    }
    $file = resource_path('site/index.html');
    $before = is_file($file) ? file_get_contents($file) : null;
    file_put_contents($file, '<!doctype html><head><title>Aula virtual</title></head><body><div id="root"></div></body>');
    try {
        ($this->out)();
        // Sin publicar responde que no, y el servidor web abre la interfaz de siempre
        $this->school->call('GET', '/web/page')->assertNotFound();
        ($this->as)('admin');
        ($this->save)(['seo_title' => 'Cursos </title><script>alert(1)</script>', 'seo_text' => 'Con "certificado"', 'seo_image' => $image = (string) Str::uuid()])->assertOk();
        ($this->publish)()->assertOk();
        ($this->out)();
        $page = $this->school->call('GET', '/web/page')->assertOk()->assertHeader('X-Robots-Tag', 'all');
        expect($page->getContent())->toContain('<title>Cursos &lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>')->toContain('content="Con &quot;certificado&quot;"')
            ->toContain("/api/v1/web/files/$image\"")->toContain('<div id="root"></div>')->not->toContain('<script>');

        // El enlace de un curso se presenta con su nombre y su portada
        ($this->as)('admin');
        $made = $this->school->call('POST', '/courses', ['title' => 'Costura <b>', 'summary' => 'Aprende a **coser**.', 'is_public' => true])->json('data');
        $this->school->call('POST', "/courses/{$made['id']}/items", ['section_id' => $made['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Uno', 'text' => 'x'])->assertCreated();
        $photo = $this->school->picture(School::db()->table('users')->where('tenant_id', $this->school->tenant)->value('id'));
        $this->school->call('PUT', "/courses/{$made['id']}/cover", ['cover' => ['background' => 'white', 'image' => ['id' => $photo, 'ratio' => 1.6], 'elements' => []]])->assertOk();
        $this->school->call('POST', "/courses/{$made['id']}/publish")->assertOk();
        $this->school->call('PUT', "/sales/offers/{$made['id']}", ['price' => '100', 'listed' => true])->assertOk();
        ($this->out)();
        $shared = $this->school->call('GET', "/web/page?curso={$made['id']}")->assertOk()->getContent();
        expect($shared)->toContain('content="Costura &lt;b&gt; · ')->toContain('content="Aprende a coser."')->toContain("/api/v1/web/pictures/$photo\"")->toContain("?curso={$made['id']}\"");
        // Uno que no se muestra no se nombra: es la página de siempre
        expect($this->school->call('GET', '/web/page?curso='.Str::uuid())->assertOk()->getContent())->toContain("/api/v1/web/files/$image\"")->not->toContain('Costura');
    } finally {
        $before === null ? unlink($file) : file_put_contents($file, $before);
    }
});

it('cada sección tiene su forma, y lo de antes se ve como siempre', function (): void {
    [$hero, , $why] = ($this->draft)()['sections'];
    // Así quedó guardado antes de que hubiera formas
    $old = array_diff_key($why, array_flip(['look', 'tone', 'size', 'align', 'link']));
    ($this->save)(['sections' => [$hero, [...$old, 'text' => 'Hola']]])->assertOk();
    expect(($this->draft)()['sections'][1])->toMatchArray(['look' => 'TEXT', 'tone' => 'AUTO', 'size' => 'M', 'align' => 'LEFT', 'link' => null]);

    $film = [...$why, 'id' => 'video', 'kind' => 'VIDEO', 'look' => 'WIDE', 'link' => 'https://youtu.be/aqz-KE-bpKQ'];
    $stats = [...$why, 'id' => 'stats', 'kind' => 'STATS', 'look' => 'CARDS', 'tone' => 'BRAND', 'items' => [[...$this->item, 'title' => '500', 'detail' => 'alumnos']]];
    ($this->save)(['sections' => [$hero, [...$film, 'link' => 'javascript:alert(1)']]])->assertJsonValidationErrorFor('sections.1.link');
    ($this->save)(['sections' => [$hero, [...$stats, 'tone' => 'ROJO']]])->assertJsonValidationErrorFor('sections.1.tone');
    // Una forma que no es de esa sección vuelve a la de siempre
    ($this->save)(['sections' => [[...$hero, 'look' => 'MOSAIC'], $film, $stats, [...$stats, 'id' => 'stats-2'], [...$why, 'id' => 'mapa', 'kind' => 'MAP']]])->assertOk();
    expect(array_column(($this->draft)()['sections'], 'look'))->toBe(['PHOTO', 'WIDE', 'CARDS', 'CARDS', 'WIDE']);
    ($this->save)(['sections' => [$hero, [...$why, 'id' => 'm1', 'kind' => 'MAP'], [...$why, 'id' => 'm2', 'kind' => 'MAP']]])->assertJsonValidationErrorFor('sections');

    ($this->save)(['notice' => 'Matrícula abierta', 'notice_to' => 'CONTACT', 'float' => true, 'motion' => true])->assertOk();
    ($this->publish)()->assertOk()->assertJsonPath('data.changed', false);
    // Sin dirección no hay mapa que mostrar
    expect(($this->kinds)())->toBe(['HERO', 'VIDEO', 'STATS', 'STATS']);
    $this->school->call('GET', '/web')->assertJsonPath('data.page.notice', 'Matrícula abierta')->assertJsonPath('data.page.float', true);
    ($this->save)(['address' => 'Av. Perú 123'])->assertOk();
    ($this->publish)()->assertOk();
    expect(($this->kinds)())->toBe(['HERO', 'VIDEO', 'STATS', 'STATS', 'MAP']);
});

it('guarda su página, una sección o su estilo, y los vuelve a usar', function (): void {
    $keep = fn (string $kind, string $name, array $body) => $this->school->call('POST', '/institution/web/designs', ['kind' => $kind, 'name' => $name, 'body' => $body]);
    $sections = ($this->draft)()['sections'];
    $keep('PAGE', '', ['sections' => $sections])->assertJsonValidationErrorFor('name');
    $keep('PAGE', 'Verano', ['sections' => []])->assertUnprocessable();
    $keep('PAGE', 'Verano', ['sections' => $sections])->assertCreated();
    // Con el mismo nombre lo reemplaza
    $keep('PAGE', 'VERANO', ['sections' => [$sections[0]]])->assertCreated()->assertJsonCount(1, 'data')->assertJsonCount(1, 'data.0.body.sections');
    $keep('SECTION', 'Portada', ['section' => [...$sections[0], 'look' => 'CENTER']])->assertCreated();
    $keep('STYLE', 'Rojo', ['brand_color' => 'rojo', 'style' => 'CLEAN', 'look' => []])->assertUnprocessable();
    $all = $keep('STYLE', 'Azul', ['brand_color' => '#0B5FB3', 'style' => 'CLEAN', 'look' => ['page' => '#FDF6EC']])->assertCreated()->json('data');
    $by = array_column($all, null, 'kind');
    expect($by['SECTION']['body']['section']['look'])->toBe('CENTER')->and($by['STYLE']['body'])->toMatchArray(['brand_color' => '#0b5fb3', 'style' => 'CLEAN'])->and($by['STYLE']['body']['look']['page'])->toBe('#fdf6ec');

    $other = new School($this);
    $other->person('COORDINATOR', 'otro@ejemplo.test');
    $other->signIn('otro@ejemplo.test')->assertOk();
    $other->call('GET', '/institution/web/designs')->assertOk()->assertJsonCount(0, 'data');
    $other->call('DELETE', "/institution/web/designs/{$by['PAGE']['id']}")->assertNotFound();
    ($this->as)('admin');
    $this->school->call('DELETE', "/institution/web/designs/{$by['PAGE']['id']}")->assertOk()->assertJsonCount(2, 'data');

    // Sin marca propia no hay qué guardar
    ($this->set)(['own_brand' => false]);
    $keep('PAGE', 'Otra', ['sections' => $sections])->assertForbidden();
    ($this->as)('luis');
    $this->school->call('GET', '/institution/web/designs')->assertForbidden();
});
