<?php

declare(strict_types=1);

use App\Modules\Files\Infrastructure\VirusScanner;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    $this->app->instance(VirusScanner::class, new class implements VirusScanner
    {
        public function isClean(string $path): bool
        {
            return ! str_contains((string) file_get_contents($path), 'VIRUS');
        }
    });
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'ana' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->pdf = fn (string $inside = 'hola') => UploadedFile::fake()->createWithContent('Guía 1.pdf', "%PDF-1.4\n$inside");
    $this->put = fn (UploadedFile $file, string $kind) => $this->school->call('POST', '/text-files', ['file' => $file, 'kind' => $kind]);
});

it('un alumno pone una foto y un PDF en su texto, y los abre cualquiera que ingresó a su institución', function (): void {
    ($this->as)('ana');
    $photo = ($this->put)(UploadedFile::fake()->image('foto.png', 3000, 1000), 'image')->assertCreated()->assertJsonPath('data.status', 'CLEAN')->json('data.id');
    $pdf = ($this->put)(($this->pdf)(), 'file')->assertCreated()->assertJsonPath('data.name', 'Guía 1.pdf')->json('data.id');

    ($this->as)('docente');
    $shown = $this->school->call('GET', "/text-files/$photo")->assertOk()->assertHeader('Content-Type', 'image/webp')->assertHeader('X-Content-Type-Options', 'nosniff');
    expect(getimagesizefromstring($shown->streamedContent())[0])->toBe(1600);
    expect($this->school->call('GET', "/text-files/$pdf")->assertOk()->headers->get('Content-Disposition'))->toStartWith('attachment');

    $this->school->call('DELETE', '/session');
    $this->school->call('GET', "/text-files/$photo")->assertUnauthorized();
    // Otra institución no lo ve, aunque tenga el identificador
    $other = new School($this);
    $other->person('TEACHER', 'otro@ejemplo.test');
    $other->signIn('otro@ejemplo.test')->assertOk();
    $other->call('GET', "/text-files/$photo")->assertNotFound();
});

it('no entrega un archivo que no es de un texto, ni uno con virus o sin revisar', function (): void {
    ($this->as)('ana');
    $this->school->call('GET', '/text-files/'.$this->school->file($this->docente))->assertNotFound();
    $this->school->call('GET', '/text-files/'.$this->school->file($this->docente, 'text', 'PENDING'))->assertConflict();
    $this->school->call('GET', '/text-files/'.$this->school->file($this->docente, 'text', 'INFECTED'))->assertConflict();
    $bad = ($this->put)(($this->pdf)('VIRUS'), 'file')->assertCreated()->json('data.id');
    $this->school->call('GET', "/text-files/$bad")->assertConflict();
});

it('se reconoce por su contenido, y nada de páginas ni programas', function (): void {
    ($this->as)('docente');
    ($this->put)(UploadedFile::fake()->createWithContent('a.pdf', '<html><script>alert(1)</script></html>'), 'file')->assertUnprocessable()->assertJsonValidationErrors('file');
    ($this->put)(UploadedFile::fake()->createWithContent('a.png', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'image')->assertUnprocessable();
    ($this->put)(($this->pdf)(), 'otro')->assertUnprocessable();
});

it('una imagen de la biblioteca se copia: borrarla de ahí no la quita del texto', function (): void {
    ($this->as)('docente');
    $picture = $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('a.png', 40, 20), 'alt' => 'Un plano', 'author' => 'Ana', 'license' => 'OWN', 'source' => ''])->assertCreated()->json('data.id');
    $copy = $this->school->call('POST', "/text-files/copy/$picture")->assertCreated()->json('data.id');
    $this->school->call('DELETE', "/images/$picture")->assertNoContent();
    $this->school->call('GET', "/text-files/$copy")->assertOk();
    $this->school->call('POST', '/text-files/copy/'.Str::uuid())->assertNotFound();
    ($this->as)('ana');
    $this->school->call('POST', "/text-files/copy/$picture")->assertForbidden();
});

it('la página pública muestra solo las imágenes que lleva, y solo si está encendida', function (): void {
    // Cambiar el nivel pone la plantilla de ese nivel: después se enciende todo
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":[]}']);
    ($this->as)('admin');
    $shown = ($this->put)(UploadedFile::fake()->image('a.png', 40, 20), 'image')->json('data.id');
    $hidden = ($this->put)(UploadedFile::fake()->image('b.png', 40, 20), 'image')->json('data.id');
    $sections = $this->school->call('GET', '/institution/web')->json('data.draft.sections');
    $sections[0]['text'] = "Hola\n\n![Aula](imagen:$shown mediana centro)";
    $this->school->call('PUT', '/institution/web', ['sections' => $sections])->assertSuccessful();
    $this->school->call('POST', '/institution/web/publish')->assertSuccessful();
    $this->school->call('DELETE', '/session');
    $this->school->call('GET', "/web/files/$shown")->assertOk();
    $this->school->call('GET', "/web/files/$hidden")->assertNotFound();
    ($this->as)('admin');
    $this->school->call('PUT', '/institution/web/open', ['open' => false])->assertSuccessful();
    $this->school->call('GET', "/web/files/$shown")->assertNotFound();
});

it('el equipo de NexoSkill abre lo que le mandan en una consulta y nada más, y sube lo suyo', function (): void {
    ($this->as)('admin');
    $sent = ($this->put)(UploadedFile::fake()->image('error.png', 40, 20), 'image')->json('data.id');
    $other = ($this->put)(UploadedFile::fake()->image('otra.png', 40, 20), 'image')->json('data.id');
    $this->school->call('POST', '/support', ['subject' => 'Error', 'topic' => 'OTHER', 'body' => "Sale esto:\n\n![Un error](imagen:$sent mediana centro)"])->assertCreated();
    $this->getJson(PLATFORM."/support/files/$sent")->assertUnauthorized();
    $this->school->call('DELETE', '/session');

    $team = asTeam($this, platformAdmin());
    $team->get(PLATFORM."/support/files/$sent")->assertOk();
    $team->get(PLATFORM."/support/files/$other")->assertNotFound();

    $mine = $team->post(PLATFORM.'/site-files', ['file' => UploadedFile::fake()->image('a.png', 40, 20), 'kind' => 'image'], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
    expect($mine)->toStartWith('s-');
    $this->get('http://nexoskill.test/api/v1/site/files/'.substr($mine, 2))->assertOk()->assertHeader('Content-Type', 'image/webp');
    $doc = $team->post(PLATFORM.'/site-files', ['file' => ($this->pdf)(), 'kind' => 'file'], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.status', 'CLEAN')->json('data.id');
    $this->get('http://nexoskill.test/api/v1/site/files/'.substr($doc, 2))->assertOk()->assertHeader('Content-Type', 'application/pdf');
    $team->post(PLATFORM.'/site-files', ['file' => ($this->pdf)('VIRUS'), 'kind' => 'file'], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.status', 'INFECTED');
    $this->get('http://nexoskill.test/api/v1/site/files/'.Str::uuid())->assertNotFound();
});

it('un archivo de un ticket no se abre desde otra institución, ni escribiendo su número en un ticket propio', function (): void {
    ($this->as)('admin');
    $sent = ($this->put)(UploadedFile::fake()->image('error.png', 40, 20), 'image')->json('data.id');
    $this->school->call('POST', '/support', ['subject' => 'Error', 'topic' => 'OTHER', 'body' => "![Un error](imagen:$sent mediana centro)"])->assertCreated();
    $this->school->call('GET', "/text-files/$sent")->assertOk();

    $other = new School($this);
    $other->person('COORDINATOR', 'director@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $other->signIn('director@ejemplo.test')->assertOk();
    $other->call('GET', "/text-files/$sent")->assertNotFound();
    $other->call('POST', '/support', ['subject' => 'Copia', 'topic' => 'OTHER', 'body' => "![Ajena](imagen:$sent mediana centro)"]);
    $other->call('GET', "/text-files/$sent")->assertNotFound();
    $other->call('DELETE', '/session');

    // Y el equipo sigue viendo la de quien la mandó
    $seen = asTeam($this, platformAdmin())->get(PLATFORM."/support/files/$sent");
    $seen->assertOk();
});

it('un aviso guarda sus marcas, y la notificación llega sin ellas y sin signos invisibles', function (): void {
    ($this->as)('admin');
    $this->school->call('POST', '/announcements', ['title' => 'Reunión', 'body' => "Es **mañana**\u{0007}\u{202E}", 'audience' => 'STUDENTS', 'course_id' => null, 'until' => null, 'email' => false])->assertSuccessful();
    expect(School::db()->table('announcements')->where('tenant_id', $this->school->tenant)->value('body'))->toBe('Es **mañana**');
    ($this->as)('ana');
    expect($this->school->call('GET', '/notices')->json('data.items.0.body'))->toBe('Es mañana');
});
