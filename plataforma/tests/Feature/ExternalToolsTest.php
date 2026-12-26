<?php

declare(strict_types=1);

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

const TOOL_CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
const TOOL_AGS = 'https://purl.imsglobal.org/spec/lti-ags/';

/** Una herramienta de mentira que firma de verdad. */
function toolKey(): array
{
    static $key = null;
    if ($key === null) {
        $pair = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($pair, $private);
        $rsa = openssl_pkey_get_details($pair)['rsa'];
        $key = ['private' => $private, 'jwk' => ['kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => 't1', 'n' => JWT::urlsafeB64Encode($rsa['n']), 'e' => JWT::urlsafeB64Encode($rsa['e'])]];
    }

    return $key;
}

beforeEach(function (): void {
    Cache::flush();
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake(['https://lab.test/keys' => Http::response(['keys' => [toolKey()['jwk']]])]);
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('COORDINATOR', 'direccion@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->home = str_replace('{slug}', $this->school->slug, config('tenancy.institution_url'));
    $this->tool = ['name' => 'Laboratorio virtual', 'login_url' => 'https://lab.test/login?x=1', 'launch_url' => 'https://lab.test/launch', 'keys_url' => 'https://lab.test/keys', 'sends_names' => false];
    ($this->as)('direccion');
    $this->id = $this->school->call('POST', '/tools', $this->tool)->assertCreated()->json('data.id');
    ($this->as)('docente');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Química'])->json('data');
    $this->add = fn (array $external = []): TestResponse => $this->school->call('POST', "/courses/{$this->course['id']}/items", ['section_id' => $this->course['sections'][0]['id'], 'type' => 'EXTERNAL', 'title' => 'Titulación',
        'external' => ['tool_id' => $this->id, 'url' => '', 'text' => 'Usa bata.', 'policy' => 'LAST', ...$external], 'rule' => []]);
    $this->publish = function (array $external = []): void {
        $this->item = ($this->add)($external)->assertCreated()->json('data.sections.0.items.0.id');
        $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
        $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    };
    $this->mine = fn (): string => "/learn/courses/{$this->course['id']}/items/{$this->item}/tool";
    /** Lo que la herramienta pide al volver, a partir del enlace que se abrió. */
    $this->asks = function (string $url, array $over = []): TestResponse {
        parse_str((string) parse_url($url, PHP_URL_QUERY), $begun);
        $this->begun = $begun;

        return $this->call('GET', "{$this->home}/api/v1/lti/authorize", ['scope' => 'openid', 'response_type' => 'id_token', 'client_id' => $begun['client_id'], 'redirect_uri' => 'https://lab.test/launch', 'login_hint' => $begun['login_hint'], 'state' => 'e"1', 'nonce' => 'n1', 'prompt' => 'none', 'response_mode' => 'form_post', ...$over]);
    };
    $this->claims = function (TestResponse $page): array {
        preg_match('/name="id_token" value="([^"]+)"/', (string) $page->assertOk()->getContent(), $m);
        $keys = $this->call('GET', "{$this->home}/api/v1/lti/keys")->json();

        return json_decode(json_encode(JWT::decode($m[1], JWK::parseKeySet($keys))), true);
    };
    $this->permit = fn (array $claims = [], ?string $key = null) => $this->call('POST', "{$this->home}/api/v1/lti/token", ['grant_type' => 'client_credentials', 'client_assertion_type' => 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', 'scope' => TOOL_AGS.'scope/score '.TOOL_AGS.'scope/lineitem.readonly otra',
        'client_assertion' => JWT::encode(['iss' => $this->id, 'sub' => $this->id, 'aud' => "{$this->home}/api/v1/lti/token", 'iat' => time(), 'exp' => time() + 60, 'jti' => uniqid(), ...$claims], $key ?? toolKey()['private'], 'RS256', 't1')]);
    $this->score = fn (string $token, array $score, ?string $item = null) => $this->call('POST', "{$this->home}/api/v1/lti/items/".($item ?? $this->item).'/lineitem/scores', [], [], [], ['HTTP_AUTHORIZATION' => "Bearer $token", 'CONTENT_TYPE' => 'application/vnd.ims.lis.v1.score+json'],
        json_encode(['userId' => $this->subject ?? 'x', 'timestamp' => now()->toIso8601String(), 'activityProgress' => 'Completed', 'gradingProgress' => 'FullyGraded', 'scoreGiven' => 8, 'scoreMaximum' => 10, ...$score]));
});

it('la administración la registra y el docente la pone en su curso', function (): void {
    $this->school->call('GET', '/tools')->assertForbidden();
    $this->school->call('GET', '/tool-choices')->assertOk()->assertExactJson(['data' => [['id' => $this->id, 'name' => 'Laboratorio virtual', 'scores' => true, 'names' => false]]]);
    ($this->add)(['tool_id' => $this->course['id']])->assertJsonValidationErrorFor('external.tool_id');
    ($this->add)(['url' => 'https://otro.test/x'])->assertJsonValidationErrorFor('external.url');
    ($this->publish)(['url' => 'https://lab.test/practica/3']);
    $this->school->call('GET', "/courses/{$this->course['id']}")->assertJsonPath('data.offers_external', true)->assertJsonPath('data.sections.0.items.0.external.tool.name', 'Laboratorio virtual')->assertJsonPath('data.sections.0.items.0.external.weight', 10);

    ($this->as)('direccion');
    $this->school->call('GET', '/tools')->assertJsonPath('data.ours.issuer', $this->home)->assertJsonPath('data.tools.0.uses', 1);
    foreach (['http://lab.test/a', 'javascript:alert(1)', 'https://a:b@lab.test/', 'lab'] as $bad) {
        $this->school->call('POST', '/tools', [...$this->tool, 'login_url' => $bad])->assertJsonValidationErrorFor('login_url');
    }
    // Sin dirección de claves no puede mandar notas
    $quiet = $this->school->call('POST', '/tools', [...$this->tool, 'keys_url' => ''])->json('data.id');
    ($this->as)('docente');
    ($this->add)(['tool_id' => $quiet])->assertJsonValidationErrorFor('external.policy');
    ($this->add)(['tool_id' => $quiet, 'policy' => 'NONE'])->assertCreated();
});

it('el alumno entra con un número que no dice quién es, y su nota llega al libro', function (): void {
    ($this->publish)(['url' => 'https://lab.test/practica/3']);
    ($this->as)('ana');
    $this->school->call('GET', ($this->mine)())->assertJsonPath('data.state', 'NEW')->assertJsonPath('data.text', 'Usa bata.');
    $url = $this->school->call('POST', ($this->mine)())->assertOk()->json('data.url');
    expect($url)->toStartWith('https://lab.test/login?x=1&iss=')->not->toContain($this->ana);
    $page = ($this->asks)($url);
    expect($page->headers->get('Content-Security-Policy'))->toContain('form-action https://lab.test;')->toContain("frame-ancestors 'none'");
    $page->assertSee('name="state" value="e&quot;1"', false);
    $said = ($this->claims)($page);
    $this->subject = $said['sub'];
    expect($said)->toMatchArray(['iss' => $this->home, 'aud' => $this->id, 'nonce' => 'n1', TOOL_CLAIM.'target_link_uri' => 'https://lab.test/practica/3', TOOL_CLAIM.'roles' => ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner']])
        ->not->toHaveKeys(['name', 'given_name', 'email'])->and($said['sub'])->not->toBe($this->ana)
        ->and($said[TOOL_AGS.'claim/endpoint']['lineitem'])->toBe("{$this->home}/api/v1/lti/items/{$this->item}/lineitem");

    $token = ($this->permit)()->assertOk()->json('access_token');
    $this->call('GET', "{$this->home}/api/v1/lti/items/{$this->item}/lineitem", [], [], [], ['HTTP_AUTHORIZATION' => "Bearer $token"])->assertOk()->assertJsonPath('label', 'Titulación');
    ($this->score)($token, ['gradingProgress' => 'PendingManual', 'scoreGiven' => null, 'timestamp' => now()->subMinutes(2)->toIso8601String()])->assertOk();
    $this->school->call('GET', ($this->mine)())->assertJsonPath('data.state', 'REVIEW')->assertJsonPath('data.percent', null);
    ($this->score)($token, [])->assertOk();
    $this->school->call('GET', ($this->mine)())->assertJsonPath('data.percent', 80);
    // Una más vieja no la pisa, y volver a revisar no la borra
    ($this->score)($token, ['scoreGiven' => 1, 'timestamp' => now()->subHour()->toIso8601String()])->assertStatus(409);
    ($this->score)($token, ['gradingProgress' => 'Pending', 'timestamp' => now()->addSecond()->toIso8601String()])->assertOk();
    $this->school->call('GET', "/learn/courses/{$this->course['id']}/grades")->assertJsonPath('data.items.0.type', 'EXTERNAL')->assertJsonPath('data.items.0.percent', 80);
    $this->school->call('GET', "/learn/courses/{$this->course['id']}")->assertJsonPath('data.progress', 100);

    ($this->as)('docente');
    $rows = $this->school->call('GET', "/courses/{$this->course['id']}/items/{$this->item}/tool/results")->assertOk()->json('data');
    expect(array_column($rows, 'percent', 'id'))->toEqual([$this->ana => 80, $this->beto => null]);
    // Con trabajo de alumnos ya no se quita ni cambia de herramienta
    $this->school->call('DELETE', "/items/{$this->item}")->assertStatus(422);
});

it('su nombre viaja solo si la institución lo permite, y queda anotado', function (): void {
    ($this->publish)();
    ($this->as)('direccion');
    $this->school->call('PUT', "/tools/{$this->id}", [...$this->tool, 'sends_names' => true])->assertOk();
    $this->school->call('GET', '/audit')->assertJsonPath('data.0.what', 'permitió enviar el nombre de los alumnos a Laboratorio virtual');
    ($this->as)('ana');
    $said = ($this->claims)(($this->asks)($this->school->call('POST', ($this->mine)())->json('data.url')));
    expect($said['name'])->toBe('Ana Prueba')->and($said)->not->toHaveKey('email');
});

it('no confirma a nadie dos veces, ni a otra dirección, ni a otra herramienta', function (): void {
    ($this->publish)();
    ($this->as)('ana');
    $url = fn (): string => $this->school->call('POST', ($this->mine)())->json('data.url');
    $first = $url();
    ($this->asks)($first)->assertOk();
    ($this->asks)($first)->assertStatus(422);
    foreach ([['redirect_uri' => 'https://mentira.test/launch'], ['redirect_uri' => 'https://lab.test/otra'], ['client_id' => $this->course['id']], ['nonce' => ''], ['response_type' => 'code'], ['login_hint' => $this->ana]] as $bad) {
        ($this->asks)($url(), $bad)->assertStatus(422)->assertDontSee('id_token');
    }
    // El docente entra como docente, sin dónde poner notas
    ($this->as)('docente');
    $said = ($this->claims)(($this->asks)($this->school->call('POST', "/courses/{$this->course['id']}/items/{$this->item}/tool")->assertOk()->json('data.url')));
    expect($said[TOOL_CLAIM.'roles'][0])->toEndWith('#Instructor')->and($said)->not->toHaveKey(TOOL_AGS.'claim/endpoint');
});

it('solo la herramienta que firma puede calificar, y solo a quien entró', function (): void {
    ($this->publish)();
    ($this->as)('ana');
    $this->subject = ($this->claims)(($this->asks)($this->school->call('POST', ($this->mine)())->json('data.url')))['sub'];
    openssl_pkey_export(openssl_pkey_new(['private_key_bits' => 2048]), $other);
    foreach ([[['aud' => 'https://otro.test'], null], [['sub' => 'x'], null], [['exp' => time() - 600], null], [['jti' => null], null], [[], $other]] as [$claims, $key]) {
        ($this->permit)($claims, $key)->assertStatus(400)->assertExactJson(['error' => 'invalid_client']);
    }
    ($this->permit)(['jti' => 'uno'])->assertOk();
    ($this->permit)(['jti' => 'uno'])->assertStatus(400);

    $token = ($this->permit)()->json('access_token');
    ($this->score)('inventado', [])->assertUnauthorized();
    ($this->score)($token, ['userId' => $this->beto])->assertNotFound();
    ($this->score)($token, ['scoreMaximum' => 0])->assertStatus(400);
    ($this->score)($token, ['timestamp' => 'ayer no'])->assertStatus(400);
    // Más del máximo vale el máximo
    ($this->score)($token, ['scoreGiven' => 15])->assertOk();
    $this->school->call('GET', ($this->mine)())->assertJsonPath('data.percent', 100);

    ($this->as)('direccion');
    $second = $this->school->call('POST', '/tools', [...$this->tool, 'name' => 'Otra'])->json('data.id');
    $theirs = ($this->permit)(['iss' => $second, 'sub' => $second])->json('access_token');
    ($this->score)($theirs, ['scoreGiven' => 0])->assertUnauthorized();
    $this->school->call('PUT', "/tools/{$this->id}", ['open' => false])->assertJsonPath('data.tools.0.open', false);
    ($this->score)($token, ['scoreGiven' => 0])->assertUnauthorized();
    ($this->as)('ana');
    $this->school->call('POST', ($this->mine)())->assertStatus(409)->assertJsonPath('code', 'TOOL_OFF');
});

it('sin nota, abrirla la da por hecha y no pesa', function (): void {
    ($this->publish)(['policy' => 'NONE']);
    ($this->as)('beto');
    $said = ($this->claims)(($this->asks)($this->school->call('POST', ($this->mine)())->json('data.url')));
    expect($said)->not->toHaveKey(TOOL_AGS.'claim/endpoint');
    $this->school->call('GET', "/learn/courses/{$this->course['id']}")->assertJsonPath('data.progress', 100);
    $this->school->call('GET', "/learn/courses/{$this->course['id']}/grades")->assertJsonPath('data.items', []);
});
