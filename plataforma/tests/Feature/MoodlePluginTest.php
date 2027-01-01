<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

const AULA = 'https://aula.test';

beforeEach(function (): void {
    Cache::flush();
    config(['services.moodle_plugin' => true]);
    $this->school = new School($this);
    $teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    Storage::fake(config('files.disk') ?? 'files');
    School::$audio = $this->school->file($teacher);
    School::$image = $this->school->picture($teacher);
    $this->school->person('COORDINATOR', 'direccion@ejemplo.test');
    $this->home = str_replace('{slug}', $this->school->slug, config('tenancy.institution_url'));
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/$this->bank/topics", ['unit' => 'U', 'title' => 'T'])->assertCreated()->json('topic_id');
    $this->write = fn (string $kind = 'single', array $over = []): string => $this->school->call('POST', "/banks/$this->bank/questions", question($this->topic, $kind, ['publish' => true, ...$over]))->assertCreated()->json('data.id');
    $this->question = ($this->write)();
    ($this->as)('direccion');
    [$this->key, $this->secret] = explode('.', $this->school->call('POST', '/moodle/plugins', ['address' => AULA.'/moodle'])->assertCreated()->json('data.key'));
    $this->school->call('DELETE', '/session');
    /** Un pedido como lo firma el plugin. */
    $this->ask = function (string $what, array $body, array $over = []): TestResponse {
        $json = json_encode($body);
        $time = (string) ($over['time'] ?? time());
        $nonce = $over['nonce'] ?? bin2hex(random_bytes(16));
        $sign = hash_hmac('sha256', implode("\n", ['POST', "qtype/v1/$what", $time, $nonce, hash('sha256', $json)]), $over['secret'] ?? $this->secret);

        return $this->call('POST', "$this->home/api/v1/qtype/v1/$what", server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json', 'HTTP_X_NEXO_KEY' => $this->key, 'HTTP_X_NEXO_TIME' => $time, 'HTTP_X_NEXO_NONCE' => $nonce, 'HTTP_X_NEXO_SIGNATURE' => $sign], content: $over['body'] ?? $json);
    };
    $this->ref = str_repeat('a', 40);
    $this->pass = function (array $over = [], ?string $secret = null): string {
        $data = rtrim(strtr(base64_encode(json_encode(['k' => $this->key, 'q' => $this->question, 'r' => $this->ref, 'm' => 'answer', 's' => 0, 'e' => time() + 300, ...$over])), '+/', '-_'), '=');

        return $data.'.'.hash_hmac('sha256', $data, $secret ?? $this->secret);
    };
    $this->frame = fn (string $token, string $what = 'frame', array $more = []): TestResponse => $this->postJson("$this->home/api/v1/qtype/$what", ['token' => $token, ...$more]);
    $this->rows = fn () => School::db()->table('qtype_instances')->where('tenant_id', $this->school->tenant);
    /** La opción correcta, como la recibió este intento. */
    $this->right = function (): array {
        $version = School::db()->table('question_version_secrets as s')->join('question_versions as v', 'v.id', '=', 's.question_version_id')->where('v.question_id', $this->question)->value('answer_key_json');

        return ['selected' => json_decode($version, true)['correct']];
    };
});

it('muestra siempre la misma pregunta en un intento, la califica y no sabe de quién es', function (): void {
    ($this->ask)('ping', ['moodle' => '5.2', 'plugin' => '1.0'])->assertOk()->assertJsonPath('data.institution', School::db()->table('tenants')->where('id', $this->school->tenant)->value('name'));
    ($this->ask)('question', ['question' => $this->question])->assertOk()->assertJsonPath('data.kind', 'single');

    $shown = ($this->frame)(($this->pass)())->assertOk()->assertJsonPath('data.site', AULA)->json('data');
    expect($shown['kind'])->toBe('single')->and(json_encode($shown))->not->toContain('correct')->not->toContain('explanation')
        ->and(($this->frame)(($this->pass)())->json('data.prompt'))->toBe($shown['prompt'])->and(($this->rows)()->count())->toBe(1);

    $answer = ['question' => $this->question, 'ref' => $this->ref, 'response' => ($this->right)()];
    ($this->ask)('grade', $answer)->assertOk()->assertJsonPath('data.fraction', 1);
    ($this->ask)('grade', $answer)->assertOk()->assertJsonPath('data.fraction', 1);
    expect(($this->rows)()->count())->toBe(1);
    $wrong = collect($shown['prompt']['options'])->firstWhere('id', '!=', ($this->right)()['selected'])['id'];
    ($this->ask)('grade', [...$answer, 'response' => ['selected' => $wrong]])->assertOk()->assertJsonPath('data.fraction', 0);
});

it('un pedido sin firma, cambiado, viejo o repetido no pasa', function (): void {
    $body = ['question' => $this->question];
    ($this->ask)('question', $body, ['secret' => 'otra'])->assertUnauthorized();
    ($this->ask)('question', $body, ['body' => json_encode(['question' => $this->ref])])->assertUnauthorized();
    ($this->ask)('question', $body, ['time' => time() - 400])->assertUnauthorized();
    $nonce = bin2hex(random_bytes(16));
    ($this->ask)('question', $body, ['nonce' => $nonce])->assertOk();
    ($this->ask)('question', $body, ['nonce' => $nonce])->assertUnauthorized();
    // Otra institución no reconoce esta clave
    $other = new School($this);
    $this->home = str_replace('{slug}', $other->slug, config('tenancy.institution_url'));
    ($this->ask)('question', $body)->assertUnauthorized();
    ($this->frame)(($this->pass)())->assertForbidden();
});

it('la solución solo sale si Moodle ya lo permite', function (): void {
    $response = ['response' => ($this->right)()];
    ($this->frame)(($this->pass)([], 'otra'))->assertForbidden();
    ($this->frame)(($this->pass)(['e' => time() - 1]))->assertGone();
    ($this->frame)(($this->pass)(['e' => time() + 86400]))->assertGone();
    ($this->frame)(($this->pass)(), 'frame/review', $response)->assertForbidden();
    ($this->frame)(($this->pass)(['m' => 'review']), 'frame/review', $response)->assertForbidden();
    ($this->frame)(($this->pass)(['m' => 'review', 's' => 1]), 'frame/review', $response)->assertOk()->assertJsonPath('data.state', 'CORRECT')->assertJsonStructure(['data' => ['solution', 'explanation']]);
    // Mirar la corrección no cambia lo que se calificó
    expect(($this->rows)()->value('graded_at'))->toBeNull();
});

it('cambiar la pregunta no cambia los intentos que ya empezaron', function (): void {
    ($this->frame)(($this->pass)())->assertOk();
    $before = ($this->rows)()->value('question_version_id');
    ($this->as)('docente');
    $this->school->call('PUT', "/questions/$this->question", question($this->topic, 'single', ['stem' => 'Otra', 'publish' => true]))->assertOk();
    expect(($this->frame)(($this->pass)())->json('data.prompt.stem'))->not->toBe('Otra')->and(($this->rows)()->value('question_version_id'))->toBe($before);
    $this->ref = str_repeat('b', 40);
    expect(($this->frame)(($this->pass)())->json('data.prompt.stem'))->toBe('Otra');
    // Una referencia es de una sola pregunta
    $this->question = ($this->write)();
    ($this->frame)(($this->pass)())->assertConflict();
});

it('si no se puede corregir ahora, responde que vuelva a intentar: nunca cero', function (): void {
    $this->question = School::db()->table('questions')->where('tenant_id', $this->school->tenant)->value('id');
    ($this->frame)(($this->pass)())->assertOk();
    for ($i = 0; $i < 5; $i++) {
        RateLimiter::hit("math:hard:{$this->school->tenant}");
    }
    ($this->ask)('grade', ['question' => $this->question, 'ref' => $this->ref, 'response' => ($this->right)()])->assertStatus(503);
    expect(($this->rows)()->value('score_fraction'))->toBeNull();
});

it('solo la administración crea la clave; cortarla o pedir otra la deja sin efecto', function (): void {
    ($this->as)('docente');
    $this->school->call('GET', '/moodle/plugins')->assertForbidden();
    $this->school->call('POST', '/moodle/plugins', ['address' => AULA])->assertForbidden();
    ($this->as)('direccion');
    $this->school->call('POST', '/moodle/plugins', ['address' => 'aula'])->assertUnprocessable()->assertJsonValidationErrors('address');
    $site = $this->school->call('GET', '/moodle/plugins')->assertOk()->assertJsonPath('data.sites.0.address', AULA)->json('data.sites.0');
    expect(json_encode($site))->not->toContain($this->secret);
    $this->school->call('PUT', "/moodle/plugins/{$site['id']}", ['open' => false])->assertOk()->assertJsonPath('data.sites.0.open', false);
    ($this->ask)('question', ['question' => $this->question])->assertUnauthorized();
    ($this->frame)(($this->pass)())->assertForbidden();
    $this->school->call('PUT', "/moodle/plugins/{$site['id']}", ['open' => true])->assertOk();
    ($this->ask)('question', ['question' => $this->question])->assertOk();
    $this->school->call('POST', '/moodle/plugins', ['address' => AULA])->assertCreated();
    ($this->ask)('question', ['question' => $this->question])->assertUnauthorized();
    expect($this->school->call('GET', '/moodle/plugins')->json('data.sites'))->toHaveCount(1);
    // Una que califica el docente no entra
    ($this->as)('docente');
    $open = ($this->write)('essay');
    ($this->as)('direccion');
    [$this->key, $this->secret] = explode('.', $this->school->call('POST', '/moodle/plugins', ['address' => AULA])->json('data.key'));
    ($this->ask)('question', ['question' => $open])->assertNotFound()->assertJsonPath('code', 'NOT_USABLE');
});

it('cada tipo que se corrige solo se ve sin sesión, con sus archivos y sin su respuesta', function (): void {
    ($this->as)('docente');
    $all = [];
    foreach (KindCatalog::practicable() as $kind) {
        $all[$kind] = ($this->write)($kind);
    }
    $this->school->call('DELETE', '/session');
    foreach (School::db()->table('files')->where('tenant_id', $this->school->tenant)->get(['disk', 'path']) as $file) {
        Storage::disk($file->disk)->put($file->path, 'x');
    }
    foreach ($all as $kind => $id) {
        [$this->question, $this->ref] = [$id, hash('sha1', $kind)];
        $shown = ($this->frame)(($this->pass)())->assertOk()->json('data');
        $text = json_encode($shown, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        expect($text)->not->toContain('RESERVADO')->not->toContain('/files/download')->not->toContain('/web/pictures/');
        preg_match_all('#/api/v1/qtype/files/[^"]+#', $text, $links);
        foreach (array_unique($links[0]) as $link) {
            $this->get($this->home.$link)->assertOk();
            $this->get($this->home.strtok($link, '?'))->assertForbidden();
        }
        $seen = ($seen ?? 0) + count($links[0]);
    }
    expect($seen)->toBeGreaterThan(3);
});

it('la página solo se deja poner en un marco de ese Moodle', function (): void {
    $file = resource_path('site/index.html');
    $made = ! is_file($file);
    if ($made) {
        @mkdir(dirname($file), recursive: true);
        file_put_contents($file, '<div id="root"></div>');
    }
    try {
        $csp = fn (string $key): string => (string) $this->get("$this->home/api/v1/qtype/page?site=$key")->assertOk()->headers->get('Content-Security-Policy');
        expect($csp($this->key))->toEndWith('frame-ancestors '.AULA)->and($csp('nadie'))->toEndWith("frame-ancestors 'none'");
    } finally {
        $made && unlink($file);
    }
});

it('en la retroalimentación, un audio subido queda como su nombre y los videos de YouTube y Vimeo se pueden ver', function (): void {
    ($this->as)('docente');
    $audio = $this->school->file(School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('email', 'docente@ejemplo.test')->value('id'), 'text');
    $this->question = ($this->write)('single', ['explanation' => "Oye.\n\n[[audio:$audio|voz.mp3]]\n\n[[video:https://youtu.be/abcdefghijk]]"]);
    $this->school->call('DELETE', '/session');
    $result = ($this->frame)(($this->pass)(['m' => 'review', 's' => 1]), 'frame/review', ['response' => ($this->right)()])->assertOk()->json('data');
    expect($result['explanation'])->toBe("Oye.\n\nvoz.mp3 (se ve en NexoSkill)\n\n[[video:https://youtu.be/abcdefghijk]]");
    $csp = (string) $this->get("$this->home/api/v1/qtype/page?site=$this->key")->headers->get('Content-Security-Policy');
    expect($csp === '' || (str_contains($csp, 'frame-src https://www.youtube.com') && str_contains($csp, 'https://player.vimeo.com')))->toBeTrue();
});
