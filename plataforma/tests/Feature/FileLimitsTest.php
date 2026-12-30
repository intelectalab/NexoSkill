<?php

declare(strict_types=1);

use App\Modules\Files\Infrastructure\VirusScanner;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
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
    $this->pdf = fn (string $name, int $kb = 1, string $inside = '') => UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n$inside".str_repeat('a', $kb * 1024));
});

it('la institución baja el tope por tipo, y nunca lo sube de lo que recibe el servidor', function (): void {
    $this->school->call('GET', '/institution')->assertJsonPath('data.file_limits', ['video' => 30, 'audio' => 30, 'document' => 25, 'image' => 10]);
    ($this->as)('docente');
    $this->school->call('GET', '/institution/file-limits')->assertForbidden();

    ($this->as)('admin');
    $most = $this->school->call('GET', '/institution/file-limits')->assertOk()->json('data.ceiling');
    expect($most)->toBe(intdiv(min(ini_parse_quantity((string) ini_get('upload_max_filesize')), ini_parse_quantity((string) ini_get('post_max_size'))), 1048576));
    $all = ['video' => 30, 'audio' => 30, 'document' => 25, 'image' => 10];
    $this->school->call('PUT', '/institution/file-limits', [...$all, 'video' => $most + 1])->assertUnprocessable()->assertJsonValidationErrors(['video' => "Escribe de 1 a $most MB"]);
    $this->school->call('PUT', '/institution/file-limits', [...$all, 'document' => 0])->assertJsonValidationErrorFor('document');
    $this->school->call('PUT', '/institution/file-limits', [...$all, 'video' => $most, 'document' => 1])->assertOk()->assertJsonPath('data.limits.video', $most)->assertJsonPath('data.limits.document', 1);
    // Solo se guarda lo que cambió: lo demás sigue lo de fábrica
    expect(json_decode((string) School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->value('file_limits_json'), true))->toEqual(['video' => $most, 'document' => 1]);

    ($this->as)('docente');
    $this->school->call('POST', '/files', ['file' => ($this->pdf)('guia.pdf', 1100), 'kind' => 'document'])->assertUnprocessable()->assertJsonValidationErrors(['file' => 'hasta 1 MB']);
    $this->school->call('POST', '/text-files', ['file' => ($this->pdf)('guia.pdf', 1100), 'kind' => 'file'])->assertUnprocessable()->assertJsonValidationErrors(['file' => 'hasta 1 MB']);
    $this->school->call('POST', '/files', ['file' => ($this->pdf)('guia.pdf', 900), 'kind' => 'document'])->assertCreated();
    // El tope es de cada institución
    (new School($this))->call('GET', '/institution')->assertJsonPath('data.file_limits.document', 25);
});

it('una carpeta se baja en un zip, entera o en parte, sin lo que no se puede descargar', function (): void {
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Costura'])->assertCreated()->json('data');
    $up = fn (string $name, string $inside = ''): string => $this->school->call('POST', '/files', ['file' => ($this->pdf)($name, 1, $inside), 'kind' => 'document'])->assertCreated()->json('data.id');
    [$one, $two, $same, $hidden] = [$up('Molde.pdf', 'uno'), $up('Telas.pdf', 'dos'), $up('molde.pdf', 'tres'), $up('Solo ver.pdf')];
    $add = fn (string $title, array $files, bool $download) => $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'FOLDER', 'title' => $title, 'file_ids' => $files, 'download' => $download])->assertCreated();
    $add('Mis moldes: 2026', [$one, $two, $same], true);
    $add('Para mirar', [$hidden], false);
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

    ($this->as)('ana');
    [$open, $closed] = array_column($this->school->call('GET', "/learn/courses/{$course['id']}")->assertOk()->json('data.sections.0.items'), 'id');
    $inside = function (string $query = '') use ($course, $open): array {
        $answer = $this->school->call('GET', "/learn/courses/{$course['id']}/items/$open/zip$query")->assertOk()->assertHeader('Content-Type', 'application/zip');
        $zip = new ZipArchive;
        $zip->open($answer->baseResponse->getFile()->getPathname());
        $names = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $names[(string) $zip->getNameIndex($i)] = (string) $zip->getFromIndex($i);
        }

        return $names;
    };
    $all = $inside();
    // Dos con el mismo nombre no se tapan
    expect(array_keys($all))->toBe(['Molde.pdf', 'Telas.pdf', 'molde (2).pdf'])->and($all['Telas.pdf'])->toContain('dos');
    expect(array_keys($inside("?only[]=$two")))->toBe(['Telas.pdf']);
    // Uno de otra carpeta no entra aunque se pida
    $this->school->call('GET', "/learn/courses/{$course['id']}/items/$open/zip?only[]=$hidden")->assertNotFound();
    $this->school->call('GET', "/learn/courses/{$course['id']}/items/$closed/zip")->assertNotFound();

    School::asSystem(fn ($db) => $db->table('files')->where('id', $one)->update(['scan_status' => 'INFECTED']));
    $left = $inside();
    expect($left)->not->toHaveKey('Molde.pdf')->and($left['No incluidos.txt'])->toContain('Molde.pdf');

    // Quien no está en el curso no lo baja
    ($this->as)('docente');
    $this->school->call('GET', "/learn/courses/{$course['id']}/items/$open/zip")->assertForbidden();
});
