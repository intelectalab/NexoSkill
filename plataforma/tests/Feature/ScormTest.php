<?php

declare(strict_types=1);

use App\Modules\Files\Infrastructure\VirusScanner;
use App\Modules\Scorm\Application\DeleteUnusedPackages;
use App\Modules\Scorm\Application\Permit;
use App\Modules\Scorm\Domain\Manifest;
use App\Modules\Scorm\Domain\Tracking;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

function manifest(string $version = '1.2', string $item = '', string $href = 'index.html', int $lessons = 1): string
{
    $items = $resources = '';
    for ($i = 1; $i <= $lessons; $i++) {
        $items .= "<item identifier=\"i$i\" identifierref=\"r$i\"><title>Lección $i</title>$item</item>";
        $resources .= "<resource identifier=\"r$i\" type=\"webcontent\" adlcp:scormtype=\"sco\" href=\"$href\"/>";
    }

    return "<?xml version=\"1.0\"?><manifest identifier=\"m\" xmlns=\"http://www.imsproject.org/xsd/imscp_rootv1p1p2\" xmlns:adlcp=\"http://www.adlnet.org/xsd/adlcp_rootv1p2\" xmlns:imsss=\"http://www.imsglobal.org/xsd/imsss\"><metadata><schema>ADL SCORM</schema><schemaversion>$version</schemaversion></metadata>"
        ."<organizations default=\"o\"><organization identifier=\"o\"><title>Trabajo en altura</title>$items</organization></organizations><resources>$resources</resources></manifest>";
}

/** @param array<string, string> $files */
function package(array $files, ?Closure $change = null): string
{
    $path = (string) tempnam(sys_get_temp_dir(), 'scorm');
    $zip = new ZipArchive;
    $zip->open($path, ZipArchive::OVERWRITE);
    foreach ($files as $name => $body) {
        $zip->addFromString($name, $body);
    }
    $change === null || $change($zip);
    $zip->close();

    return tap((string) file_get_contents($path), fn () => unlink($path));
}

beforeEach(function (): void {
    Mail::fake();
    Storage::fake('files');
    $this->app->instance(VirusScanner::class, new class implements VirusScanner
    {
        public function isClean(string $path): bool
        {
            return ! str_contains((string) file_get_contents($path), 'VIRUS');
        }
    });
    $this->travelTo('2027-03-10 17:00:00');
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Seguridad'])->assertCreated()->json('data');

    /** Lo sube en trozos, como la pantalla. */
    $this->upload = function (string $zip, ?string $course = null): array {
        $course ??= $this->course['id'];
        $upload = (string) Str::uuid();
        foreach (str_split($zip, (int) ceil(strlen($zip) / 2)) as $i => $part) {
            $this->school->call('POST', "/courses/$course/scorm/parts", ['upload' => $upload, 'offset' => $i * (int) ceil(strlen($zip) / 2), 'size' => strlen($zip), 'file' => UploadedFile::fake()->createWithContent('p', $part)])->assertOk();
        }
        $id = $this->school->call('POST', "/courses/$course/scorm", ['upload' => $upload, 'name' => 'altura.zip', 'size' => strlen($zip)])->assertCreated()->json('data.id');

        return $this->school->call('GET', "/courses/$course/scorm/$id")->assertOk()->json('data');
    };
    $this->item = fn (string $package, array $more = []): array => ['type' => 'SCORM', 'title' => 'Altura', 'section_id' => $this->course['sections'][0]['id'],
        'scorm' => ['package_id' => $package, 'text' => 'Con audífonos', 'attempts' => 1, 'policy' => 'BEST', ...$more]];
    $this->enroll = function (): void {
        $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$this->ana]])->assertOk();
        $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    };
    $this->as = function (string $who): void {
        $this->school->call('DELETE', '/session');
        $this->school->signIn("$who@ejemplo.test")->assertOk();
    };
    $this->at = fn (string $item, string $path = ''): string => "/learn/courses/{$this->course['id']}/items/$item/scorm$path";
    /** Pide un archivo al dominio de contenido. */
    $this->content = fn (string $url) => $this->get(str_starts_with($url, 'http') ? $url : "https://contenido.test$url");
});

it('sube un paquete por partes, lo revisa y dice qué trae', function (): void {
    $package = ($this->upload)(package(['imsmanifest.xml' => manifest('1.2', '<adlcp:masteryscore>70</adlcp:masteryscore>', lessons: 2), 'index.html' => '<h1>Hola</h1>', 'img/a.png' => 'x']));
    expect($package)->toMatchArray(['status' => 'READY', 'version' => '1.2', 'title' => 'Trabajo en altura', 'lessons' => 2, 'mastery' => 70.0, 'name' => 'altura.zip', 'problem' => null]);
    // Quien comprimió la carpeta en lugar de su contenido también puede
    expect(($this->upload)(package(['curso/imsmanifest.xml' => manifest('2004 4th Edition'), 'curso/index.html' => 'x', '__MACOSX/curso/._a' => 'x']))['version'])->toBe('2004');
    // Lo que ocupa cuenta para la institución
    expect((int) School::db()->table('files')->where('purpose', 'scorm')->min('size_bytes'))->toBeGreaterThan(100);
});

it('no admite un paquete peligroso, dañado o que no es SCORM', function (Closure $zip, string $why): void {
    $package = ($this->upload)($zip());
    expect($package['status'])->toBe('REJECTED')->and($package['problem'])->toContain($why);
    expect(Storage::disk('files')->allFiles())->toBe([]);
    $this->school->call('POST', "/courses/{$this->course['id']}/items", ($this->item)($package['id']))->assertStatus(422)->assertJsonValidationErrors('scorm.package_id');
})->with([
    'sale de su carpeta' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'index.html' => 'x', '../../fuera.php' => 'x']), 'nombres que no se admiten'],
    'sale con barras de Windows' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'index.html' => 'x', '..\\fuera.php' => 'x']), 'nombres que no se admiten'],
    'ruta absoluta' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'index.html' => 'x', '/etc/x' => 'x']), 'nombres que no se admiten'],
    'enlace simbólico' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'index.html' => 'x', 'clave' => '/etc/passwd'], fn (ZipArchive $z) => $z->setExternalAttributesName('clave', ZipArchive::OPSYS_UNIX, 0120777 << 16)), 'accesos directos'],
    'sin manifiesto' => [fn (): string => package(['index.html' => 'x']), 'imsmanifest.xml'],
    'con virus' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'index.html' => 'x', 'a.js' => 'VIRUS']), 'virus'],
    'sin su primera pantalla' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'otra.html' => 'x']), 'el archivo con el que empieza'],
    'empieza en otro sitio' => [fn (): string => package(['imsmanifest.xml' => manifest(href: 'https://malo.test/x'), 'index.html' => 'x']), 'no está dentro del paquete'],
    'empieza fuera de su carpeta' => [fn (): string => package(['imsmanifest.xml' => manifest(href: '%2e%2e/%2e%2e/x.html'), 'index.html' => 'x']), 'no está dentro del paquete'],
    'manifiesto con entidades' => [fn (): string => package(['imsmanifest.xml' => str_replace('<manifest', '<!DOCTYPE m [<!ENTITY x SYSTEM "file:///etc/passwd">]><manifest', manifest()), 'index.html' => 'x']), 'dañado'],
    'demasiados archivos' => [fn (): string => package(['imsmanifest.xml' => manifest(), 'index.html' => 'x', ...array_fill_keys(array_map(fn (int $n): string => "a/$n", range(1, 10_000)), '')]), '10 000'],
]);

it('un archivo que no es .zip, que no llegó entero o que pesa de más no pasa', function (): void {
    $path = "/courses/{$this->course['id']}/scorm";
    $send = fn (string $upload, string $body, int $size, int $offset = 0) => $this->school->call('POST', "$path/parts", ['upload' => $upload, 'offset' => $offset, 'size' => $size, 'file' => UploadedFile::fake()->createWithContent('p', $body)]);
    $id = (string) Str::uuid();
    $send($id, 'hola', 4)->assertOk()->assertJsonPath('data.received', 4);
    $this->school->call('POST', $path, ['upload' => $id, 'name' => 'x.zip', 'size' => 4])->assertStatus(422)->assertJsonValidationErrors('file');
    $half = (string) Str::uuid();
    $send($half, 'PK', 9)->assertOk();
    // Repetir un trozo que ya llegó no lo escribe dos veces: dice por dónde va
    $send($half, 'PK', 9, 1)->assertOk()->assertJsonPath('data.received', 2);
    $this->school->call('POST', $path, ['upload' => $half, 'name' => 'x.zip', 'size' => 9])->assertStatus(422);
    $send((string) Str::uuid(), 'x', 201 * 1024 * 1024)->assertStatus(422);
    // La subida de otra persona no se puede seguir
    $this->school->person('COORDINATOR', 'coord@ejemplo.test');
    ($this->as)('coord');
    $this->school->call('POST', $path, ['upload' => $half, 'name' => 'x.zip', 'size' => 2])->assertStatus(422);
});

it('solo se lee en el dominio de contenido, con un permiso firmado, vigente y de ese paquete', function (): void {
    $package = ($this->upload)(package(['imsmanifest.xml' => manifest(), 'index.html' => "<p>ma\xF1ana</p>", 'a b/c.js' => 'let x', 'datos.php' => '<?php']));
    $open = $this->school->call('POST', "/courses/{$this->course['id']}/scorm/{$package['id']}/open")->assertOk()->json('data');
    expect($open['src'])->toStartWith('https://contenido.test/contenido/')->and($open['attempt'])->toBeNull()->and($open['entry'])->toBe('index.html')->and($open['data']['cmi.core.lesson_mode'])->toBe('browse');

    $bridge = ($this->content)($open['src'])->assertOk();
    $aula = "http://{$this->school->slug}.nexoskill.test";
    expect($bridge->headers->get('Content-Security-Policy'))->toContain("frame-ancestors $aula")->and($bridge->getContent())->toContain("data-app=\"$aula\"");
    expect($bridge->headers->getCookies())->toBe([]);
    ($this->content)('/contenido/puente.js')->assertOk();
    $page = ($this->content)("{$open['src']}p/index.html")->assertOk();
    // Sin inventarle la codificación a un paquete antiguo
    expect($page->headers->get('Content-Type'))->toBe('text/html')->and($page->headers->get('Content-Security-Policy'))->toContain("frame-ancestors 'self' $aula");
    ($this->content)("{$open['src']}p/a%20b/c.js")->assertOk()->assertHeader('Content-Type', 'text/javascript');
    ($this->content)("{$open['src']}p/datos.php")->assertOk()->assertHeader('Content-Type', 'application/octet-stream');
    foreach (['p/no.html', 'p/..%2f..%2f..%2f.env', 'p/', 'p/a%20b'] as $bad) {
        expect(($this->content)($open['src'].$bad)->status())->toBeIn([400, 404]);
    }

    // En el aula esa dirección no existe
    $path = (string) parse_url($open['src'], PHP_URL_PATH);
    $this->get("$aula$path")->assertNotFound();
    // Cambiado, de otra institución o vencido
    [$body, $sign] = explode('.', trim(substr($path, strlen('/contenido/')), '/'));
    $other = Permit::give((string) Str::uuid(), (string) Str::uuid(), $aula);
    ($this->content)("/contenido/{$body}A.$sign/p/index.html")->assertForbidden();
    ($this->content)('/contenido/'.explode('.', $other)[0].".$sign/p/index.html")->assertForbidden();
    ($this->content)("/contenido/$other/p/index.html")->assertNotFound();
    $this->travel(7)->hours();
    ($this->content)("{$open['src']}p/index.html")->assertForbidden();
    ($this->content)($open['src'])->assertForbidden();
});

it('el alumno lo abre, lo deja a medias, lo retoma donde quedó y su nota llega al libro', function (): void {
    $package = ($this->upload)(package(['imsmanifest.xml' => manifest('1.2', '<adlcp:masteryscore>60</adlcp:masteryscore><adlcp:datafromlms>modo=1</adlcp:datafromlms>'), 'index.html' => 'x']));
    $item = $this->school->call('POST', "/courses/{$this->course['id']}/items", ($this->item)($package['id'], ['weight' => 30]))->assertCreated()->json('data.sections.0.items.0');
    expect($item['scorm'])->toMatchArray(['attempts' => 1, 'policy' => 'BEST', 'weight' => 30, 'text' => 'Con audífonos'])->and($item['rule']['required'])->toBeTrue();
    expect($this->school->call('GET', "/courses/{$this->course['id']}/weights")->json('data.items.0'))->toMatchArray(['type' => 'SCORM', 'weight' => 30]);
    ($this->enroll)();

    ($this->as)('ana');
    $at = fn (string $path = ''): string => ($this->at)($item['id'], $path);
    expect($this->school->call('GET', $at())->assertOk()->json('data'))->toMatchArray(['state' => 'NEW', 'attempts_left' => 1, 'text' => 'Con audífonos', 'attempts' => []]);
    $open = $this->school->call('POST', $at('/open'))->assertOk()->json('data');
    expect($open['data'])->toMatchArray(['cmi.core.entry' => 'ab-initio', 'cmi.core.lesson_status' => 'not attempted', 'cmi.launch_data' => 'modo=1', 'cmi.student_data.mastery_score' => '60', 'cmi.core.student_id' => $this->ana, 'cmi.core.credit' => 'credit']);

    $this->school->call('PUT', $at("/{$open['attempt']}"), ['data' => ['cmi.core.lesson_location' => '7', 'cmi.suspend_data' => 'a|b', 'cmi.core.lesson_status' => 'incomplete', 'cmi.core.session_time' => '00:10:30',
        'cmi.core.student_name' => 'Otra persona', 'otra.cosa' => 'x', 'cmi.core.score.raw' => '20']])->assertOk()->assertJson(['data' => ['status' => 'INCOMPLETE', 'done' => false]]);
    $again = $this->school->call('POST', $at('/open'))->assertOk()->json('data');
    expect($again['attempt'])->toBe($open['attempt'])->and($again['data'])->toMatchArray(['cmi.core.entry' => 'resume', 'cmi.core.lesson_location' => '7', 'cmi.suspend_data' => 'a|b', 'cmi.core.total_time' => '0000:10:30'])
        ->and($again['data']['cmi.core.student_name'])->not->toBe('Otra persona')->and($again['data'])->not->toHaveKey('otra.cosa')->not->toHaveKey('cmi.core.session_time');
    expect($this->school->call('GET', "/learn/courses/{$this->course['id']}")->json('data.progress'))->toBe(0);

    // Dice «completado», pero no llega al mínimo del paquete: decide el puntaje. Después lo supera en la misma sesión
    $commit = fn (array $data) => $this->school->call('PUT', $at("/{$open['attempt']}"), ['data' => $data, 'ended' => true]);
    $commit(['cmi.core.lesson_status' => 'completed', 'cmi.core.score.raw' => '40'])->assertOk()->assertJsonPath('data.status', 'FAILED');
    $commit(['cmi.core.score.raw' => '80', 'cmi.core.session_time' => '00:05:00'])->assertOk()->assertJson(['data' => ['status' => 'PASSED', 'done' => true]]);
    expect($this->school->call('GET', "/learn/courses/{$this->course['id']}")->json('data.progress'))->toBe(100);
    expect($this->school->call('GET', $at())->json('data'))->toMatchArray(['state' => 'OVER', 'attempts_left' => 0, 'percent' => 80])->and($this->school->call('GET', $at())->json('data.attempts.0.seconds'))->toBe(930);
    expect($this->school->call('GET', "/learn/courses/{$this->course['id']}/grades")->json('data.items.0'))->toMatchArray(['type' => 'SCORM', 'percent' => 80, 'state' => 'DONE']);

    // Ya terminado, se mira y no se cambia; y no le queda otro intento
    $this->school->call('POST', $at('/open'), ['again' => true])->assertStatus(409)->assertJsonPath('code', 'NO_ATTEMPTS');
    $review = $this->school->call('POST', $at('/open'))->assertOk()->json('data');
    expect($review['attempt'])->toBeNull()->and($review['data'])->toMatchArray(['cmi.core.lesson_mode' => 'review', 'cmi.core.credit' => 'no-credit']);
    $commit(['cmi.core.score.raw' => '100'])->assertStatus(409)->assertJsonPath('code', 'ATTEMPT_OVER');

    ($this->as)('docente');
    expect($this->school->call('GET', "/courses/{$this->course['id']}/items/{$item['id']}/scorm/results")->assertOk()->json('data.0'))->toMatchArray(['id' => $this->ana, 'attempts' => 1, 'status' => 'PASSED', 'percent' => 80, 'seconds' => 930]);
    // Con alumnos adentro ya no se puede quitar
    $this->school->call('DELETE', "/items/{$item['id']}")->assertStatus(422);
});

it('al reemplazar el paquete, quien iba a medias termina con el suyo y los demás empiezan con el nuevo', function (): void {
    $first = ($this->upload)(package(['imsmanifest.xml' => manifest(), 'index.html' => 'viejo']));
    $item = $this->school->call('POST', "/courses/{$this->course['id']}/items", ($this->item)($first['id'], ['attempts' => null, 'policy' => 'LAST']))->json('data.sections.0.items.0');
    ($this->enroll)();
    ($this->as)('ana');
    $body = fn (array $open): string => (string) file_get_contents(($this->content)("{$open['src']}p/{$open['entry']}")->assertOk()->baseResponse->getFile()->getPathname());
    $open = $this->school->call('POST', ($this->at)($item['id'], '/open'))->json('data');
    expect($body($open))->toBe('viejo');

    ($this->as)('docente');
    $second = ($this->upload)(package(['imsmanifest.xml' => manifest('2004 3rd Edition'), 'index.html' => 'nuevo']));
    $this->school->call('PUT', "/items/{$item['id']}", ($this->item)($second['id'], ['attempts' => null, 'policy' => 'LAST']))->assertOk();
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    ($this->as)('ana');
    $resumed = $this->school->call('POST', ($this->at)($item['id'], '/open'))->json('data');
    expect($body($resumed))->toBe('viejo')->and($resumed['attempt'])->toBe($open['attempt']);
    $this->school->call('PUT', ($this->at)($item['id'], "/{$open['attempt']}"), ['data' => ['cmi.core.lesson_status' => 'passed', 'cmi.core.score.raw' => '90']])->assertOk();
    $new = $this->school->call('POST', ($this->at)($item['id'], '/open'), ['again' => true])->assertOk()->json('data');
    expect($body($new))->toBe('nuevo')->and($new['data'])->toHaveKey('cmi.completion_status');
    $this->school->call('PUT', ($this->at)($item['id'], "/{$new['attempt']}"), ['data' => ['cmi.success_status' => 'failed', 'cmi.score.scaled' => '0.35']])->assertOk();
    // Cuenta el último, como pidió el docente
    expect($this->school->call('GET', ($this->at)($item['id']))->json('data.percent'))->toBe(35);
    expect($this->school->call('GET', "/learn/courses/{$this->course['id']}/grades")->json('data.items.0.percent'))->toBe(35);
});

it('sin nota no aparece en el libro; el alumno ajeno no entra y nadie guarda en el intento de otro', function (): void {
    $package = ($this->upload)(package(['imsmanifest.xml' => manifest(), 'index.html' => 'x']));
    $item = $this->school->call('POST', "/courses/{$this->course['id']}/items", ($this->item)($package['id'], ['policy' => 'NONE']))->json('data.sections.0.items.0');
    $this->school->call('GET', "/courses/{$this->course['id']}/weights")->assertJsonPath('data.items', []);
    $beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->school->person(email: 'eva@ejemplo.test');
    $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$beto]])->assertOk();
    ($this->enroll)();
    ($this->as)('ana');
    $mine = $this->school->call('POST', ($this->at)($item['id'], '/open'))->json('data.attempt');
    $this->school->call('GET', "/learn/courses/{$this->course['id']}/grades")->assertJsonPath('data.items', []);
    $this->school->call('PUT', ($this->at)($item['id'], "/$mine"), ['data' => ['cmi.suspend_data' => str_repeat('x', 300_000)]])->assertStatus(409)->assertJsonPath('code', 'TOO_BIG');
    $this->school->call('POST', "/courses/{$this->course['id']}/scorm/{$package['id']}/open")->assertForbidden();
    ($this->as)('beto');
    $this->school->call('PUT', ($this->at)($item['id'], "/$mine"), ['data' => ['cmi.core.lesson_status' => 'passed']])->assertNotFound();
    ($this->as)('eva');
    $this->school->call('POST', ($this->at)($item['id'], '/open'))->assertNotFound();
});

it('al copiar el curso va el mismo paquete, y el que nadie usa se borra a los 7 días', function (): void {
    $used = ($this->upload)(package(['imsmanifest.xml' => manifest(), 'index.html' => 'x']));
    $loose = ($this->upload)(package(['imsmanifest.xml' => manifest(), 'index.html' => 'y']));
    $this->school->call('POST', "/courses/{$this->course['id']}/items", ($this->item)($used['id']))->assertCreated();
    $copy = $this->school->call('POST', "/courses/{$this->course['id']}/copy", ['title' => 'Otro'])->assertCreated()->json('data.id');
    $scorm = $this->school->call('GET', "/courses/$copy")->json('data.sections.0.items.0.scorm');
    expect($scorm['package'])->toMatchArray(['status' => 'READY', 'name' => 'altura.zip'])->and($scorm['package_id'])->not->toBe($used['id']);
    // Otro docente no puede tomar el paquete de un curso que no dicta
    $this->school->person('TEACHER', 'ajeno@ejemplo.test');
    ($this->as)('ajeno');
    $own = $this->school->call('POST', '/courses', ['title' => 'Mío'])->json('data');
    expect($this->school->call('POST', "/courses/{$own['id']}/items", [...($this->item)($used['id']), 'section_id' => $own['sections'][0]['id']])->status())->toBeIn([403, 404]);

    School::db()->table('scorm_packages')->update(['created_at' => DB::raw("now() - interval '30 days'")]);
    $this->app->call([new DeleteUnusedPackages, 'handle']);
    expect(School::db()->table('scorm_packages')->where('tenant_id', $this->school->tenant)->pluck('id')->all())->not->toContain($loose['id'])->toHaveCount(2);
    expect(Storage::disk('files')->allFiles())->toHaveCount(2);
});

it('lee el manifiesto y el estado como dice cada versión', function (): void {
    $m = Manifest::read(manifest('2004 4th Edition', '<imsss:sequencing><imsss:objectives><imsss:primaryObjective satisfiedByMeasure="true"><imsss:minNormalizedMeasure>0.8</imsss:minNormalizedMeasure></imsss:primaryObjective></imsss:objectives></imsss:sequencing>', 'a%20b/i.html?x=1'));
    expect([$m->version, $m->mastery, $m->entry, $m->file()])->toBe(['2004', 80.0, 'a%20b/i.html?x=1', 'a b/i.html']);

    $of = fn (array $cmi, string $v = '1.2', ?float $min = null, bool $ended = false): array => array_values(Tracking::outcome($cmi, $v, $min, $ended));
    expect($of([]))->toBe(['STARTED', null])->and($of([], ended: true))->toBe(['COMPLETED', null])
        ->and($of(['cmi.core.score.raw' => '15', 'cmi.core.score.max' => '20', 'cmi.core.lesson_status' => 'passed']))->toBe(['PASSED', 75.0])
        ->and($of(['cmi.completion_status' => 'completed', 'cmi.success_status' => 'unknown'], '2004'))->toBe(['COMPLETED', null])
        ->and($of(['cmi.completion_status' => 'completed', 'cmi.success_status' => 'failed', 'cmi.score.scaled' => '0.5'], '2004'))->toBe(['FAILED', 50.0])
        ->and($of(['cmi.completion_status' => 'completed', 'cmi.score.scaled' => '-1'], '2004', 80.0))->toBe(['FAILED', 0.0]);
    expect(Tracking::seconds(['cmi.session_time' => 'PT1H2M3.5S'], '2004'))->toBe(3723)->and(Tracking::time(3723, '1.2'))->toBe('0001:02:03');
    expect(Tracking::grade('COMPLETED', null))->toBe(100.0)->and(Tracking::grade('INCOMPLETE', 50.0))->toBeNull();
});

it('pide el certificado HTTPS del dominio de contenido', function (): void {
    $this->get('/internal/address?domain=contenido.test')->assertOk();
    $this->get('/internal/address?domain=otro.test')->assertNotFound();
});
