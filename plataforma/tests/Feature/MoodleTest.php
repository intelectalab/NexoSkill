<?php

declare(strict_types=1);

use App\Modules\Lti\Application\RetryScores;
use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as Sent;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\Support\School;

const LTI = 'https://purl.imsglobal.org/spec/lti/claim/';
const MOODLE = 'https://aula.test';

/** Un Moodle de mentira que firma de verdad. */
function moodleKey(): array
{
    static $key = null;
    if ($key === null) {
        $pair = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($pair, $private);
        $rsa = openssl_pkey_get_details($pair)['rsa'];
        $key = ['private' => $private, 'jwk' => ['kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => 'm1', 'n' => JWT::urlsafeB64Encode($rsa['n']), 'e' => JWT::urlsafeB64Encode($rsa['e'])]];
    }

    return $key;
}

beforeEach(function (): void {
    Cache::flush();
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->admin = $this->school->person('COORDINATOR', 'direccion@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->home = str_replace('{slug}', $this->school->slug, config('tenancy.institution_url'));
    $this->scoreStatus = 200;
    $this->sent = [];
    $this->moodle = function (): void {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake([
            MOODLE.'/openid-configuration*' => Http::response(['issuer' => MOODLE, 'authorization_endpoint' => MOODLE.'/mod/lti/auth.php', 'token_endpoint' => MOODLE.'/mod/lti/token.php', 'jwks_uri' => MOODLE.'/mod/lti/certs.php', 'registration_endpoint' => MOODLE.'/mod/lti/openid-registration.php']),
            MOODLE.'/mod/lti/openid-registration.php' => function (Sent $r) {
                $this->registered = $r;

                return Http::response(['client_id' => 'cliente', 'https://purl.imsglobal.org/spec/lti-tool-configuration' => ['deployment_id' => '7']]);
            },
            MOODLE.'/mod/lti/certs.php' => Http::response(['keys' => [moodleKey()['jwk']]]),
            MOODLE.'/mod/lti/token.php' => function (Sent $r) {
                $this->asked = $r;

                return Http::response(['access_token' => 'permiso', 'expires_in' => 3600]);
            },
            MOODLE.'/mod/lti/services.php/*' => function (Sent $r) {
                $this->sent[] = [$r->url(), json_decode($r->body(), true), $r->header('Authorization')[0] ?? ''];

                return Http::response('', $this->scoreStatus);
            },
        ]);
    };
    ($this->moodle)();
    $this->open = fn (string $method, string $path, array $data = [], array $cookies = [], array $server = []) => $this->call($method, "{$this->home}/api/v1/lti/$path", $data, $cookies, [], $server);
    $this->connect = function (): void {
        ($this->as)('direccion');
        $link = $this->school->call('POST', '/moodle/link')->assertCreated()->json('data.url');
        $this->answer = $this->call('GET', "$link&openid_configuration=".rawurlencode(MOODLE.'/openid-configuration').'&registration_token=ficha');
        $this->link = $link;
    };
    /** Todo el saludo, como lo hace el navegador: empieza, Moodle firma y vuelve. */
    $this->arrive = function (array $claims = [], bool $cookie = true, ?callable $spoil = null, array $server = []) {
        $begin = ($this->open)('POST', 'login', ['iss' => MOODLE, 'client_id' => 'cliente', 'login_hint' => '12', 'target_link_uri' => 'x', 'lti_message_hint' => '{"cmid":5}'])->assertRedirect();
        parse_str((string) parse_url($begin->headers->get('Location'), PHP_URL_QUERY), $asked);
        $this->asking = $asked;
        $token = array_filter(['iss' => MOODLE, 'aud' => 'cliente', 'sub' => '12', 'iat' => time(), 'exp' => time() + 60, 'nonce' => $asked['nonce'], LTI.'version' => '1.3.0', LTI.'deployment_id' => '7',
            LTI.'message_type' => 'LtiResourceLinkRequest', LTI.'roles' => ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'], LTI.'resource_link' => ['id' => '31'], ...$claims], fn ($v) => $v !== null);
        $jwt = JWT::encode($token, moodleKey()['private'], 'RS256', 'm1');
        $mark = collect($begin->headers->getCookies())->first(fn ($c) => $c->getName() === 'nexo_lti')->getValue();
        $this->last = ['id_token' => $spoil ? $spoil($jwt) : $jwt, 'state' => $asked['state']];

        return ($this->open)('POST', 'launch', $this->last, $cookie ? ['nexo_lti' => $mark] : [], $server);
    };
    /** Un curso con una práctica de una pregunta y el enlace que quedó en Moodle. */
    $this->ready = function (string $kind = 'single'): void {
        ($this->connect)();
        ($this->as)('docente');
        School::$image = $this->school->picture($this->teacher);
        $bank = $this->school->call('GET', '/bank')->json('data.id');
        $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
        $question = $this->school->call('POST', "/banks/$bank/questions", question($topic, $kind))->assertCreated()->json('data.id');
        $course = $this->school->call('POST', '/courses', ['title' => 'Geografía'])->json('data');
        $data = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Práctica 1', 'graded' => [
            'questions' => [['id' => $question, 'points' => 2]], 'minutes' => 30, 'attempts' => 2, 'policy' => 'LAST', 'shuffle' => false, 'answers' => 'END']])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        $this->course = $course['id'];
        $this->item = $data['sections'][0]['items'][0]['id'];

        $page = ($this->arrive)(($this->choosing)())->assertOk()->getContent();
        preg_match('/elegir-para-moodle#(\w+)/', $page, $pick);
        preg_match('#choice\\\\?/(\w{48})#', $page, $wait);
        $this->pick = $pick[1];
        $this->wait = $wait[1];
    };
    $this->choosing = fn (array $over = []): array => [LTI.'message_type' => 'LtiDeepLinkingRequest', LTI.'resource_link' => null, LTI.'roles' => ['http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor'],
        'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings' => ['deep_link_return_url' => MOODLE.'/mod/lti/contentitem_return.php?course=2', 'accept_types' => ['ltiResourceLink'], 'data' => 'eco', ...$over]];
    $this->choose = function (): array {
        $this->school->call('POST', '/moodle-choice', ['code' => $this->pick, 'course_id' => $this->course, 'item_id' => $this->item])->assertNoContent();
        $answer = ($this->open)('GET', "choice/{$this->wait}")->assertOk()->json('data');
        $keys = ($this->open)('GET', 'keys')->assertOk()->json();

        return [$answer['url'], json_decode(json_encode(JWT::decode($answer['jwt'], JWK::parseKeySet($keys))), true)];
    };
    $this->learner = fn (array $over = []): array => [LTI.'custom' => ['actividad' => DB::connection('pgsql_platform')->table('lti_links')->where('tenant_id', $this->school->tenant)->value('id')],
        'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint' => ['scope' => ['https://purl.imsglobal.org/spec/lti-ags/scope/score'], 'lineitem' => MOODLE.'/mod/lti/services.php/2/lineitems/9/lineitem?type_id=7'], ...$over];
    $this->enter = function (array $claims = []): string {
        $to = ($this->arrive)([...($this->learner)(), ...$claims])->assertRedirect()->headers->get('Location');
        $this->school->call('DELETE', '/session');

        return $this->school->call('POST', '/session/moodle', ['code' => explode('#', $to)[1]])->assertOk()->json('data.path');
    };
    $this->solve = function (bool $well): void {
        $attempt = $this->school->call('POST', "/learn/courses/{$this->course}/quizzes/{$this->item}/attempts")->assertOk()->json('data');
        $option = collect($attempt['questions'][0]['prompt']['options'] ?? [])->first(fn ($o) => ($o['text'] === 'Lima') === $well);
        $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$attempt['questions'][0]['id']}", ['response' => $option ? ['selected' => $option['id']] : ['text' => 'Porque sí']])->assertOk();
        $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    };
    $this->seat = fn () => School::db()->table('lti_seats')->where('tenant_id', $this->school->tenant)->first();
});

it('se conecta pegando un enlace que sirve una vez, sin pedir nombres ni correos', function (): void {
    ($this->connect)();
    $this->answer->assertOk()->assertSee('Listo, ya están conectados');
    expect($this->answer->headers->get('Content-Security-Policy'))->toContain('frame-ancestors '.MOODLE)
        ->and($this->registered->header('Authorization'))->toBe(['Bearer ficha'])
        ->and($this->registered['scope'])->toBe('https://purl.imsglobal.org/spec/lti-ags/scope/score')
        ->and($this->registered['https://purl.imsglobal.org/spec/lti-tool-configuration']['claims'])->toBe(['iss', 'sub']);
    $this->school->call('GET', '/moodle')->assertJsonPath('data.0.address', MOODLE)->assertJsonPath('data.0.open', true);

    $this->call('GET', "{$this->link}&openid_configuration=".rawurlencode(MOODLE.'/openid-configuration'))->assertStatus(422)->assertSee('ya se usó');
    ($this->as)('docente');
    $this->school->call('POST', '/moodle/link')->assertForbidden();
    // Lo que se publica es solo la parte pública
    expect(array_keys(($this->open)('GET', 'keys')->json('keys.0')))->toEqualCanonicalizing(['kty', 'alg', 'use', 'kid', 'n', 'e']);
});

it('si el otro lado falla o miente, no se conecta y el enlace sigue sirviendo', function (): void {
    ($this->as)('direccion');
    $link = $this->school->call('POST', '/moodle/link')->json('data.url');
    $try = fn (string $url) => $this->call('GET', "$link&openid_configuration=".rawurlencode($url));
    Http::swap(new Factory);
    Http::fake(['mentira.test/*' => Http::response(['issuer' => MOODLE, 'authorization_endpoint' => MOODLE.'/a', 'token_endpoint' => MOODLE.'/t', 'jwks_uri' => 'https://mentira.test/k', 'registration_endpoint' => 'https://mentira.test/r']), '*' => Http::response('', 500)]);
    $try('https://mentira.test/c')->assertStatus(422)->assertSee('no esperábamos');
    $try(MOODLE.'/openid-configuration')->assertStatus(422)->assertSee('No pudimos hablar');
    // Ni a la red interna ni sin cifrar
    foreach (['http://aula.test/c', 'https://127.0.0.1/c', 'https://169.254.169.254/c', 'https://[::1]/c', 'https://10.0.0.8/c', 'file:///etc/passwd', 'https://a:b@aula.test/c'] as $bad) {
        $try($bad)->assertStatus(422);
    }
    Http::assertSentCount(2);
    ($this->moodle)();
    $try(MOODLE.'/openid-configuration')->assertOk();
});

it('el docente elige desde Moodle una actividad de sus cursos, y vuelve firmada', function (): void {
    ($this->ready)();
    // Todavía no eligió
    ($this->open)('GET', "choice/{$this->wait}")->assertOk()->assertExactJson(['data' => null]);
    $this->school->call('POST', '/moodle-choice/look', ['code' => $this->pick])->assertOk()
        ->assertJsonPath('data.courses.0.title', 'Geografía')->assertJsonPath('data.courses.0.items', [['id' => $this->item, 'type' => 'QUIZ', 'title' => 'Práctica 1']]);
    [$url, $said] = ($this->choose)();
    $item = $said['https://purl.imsglobal.org/spec/lti-dl/claim/content_items'][0];
    expect($url)->toBe(MOODLE.'/mod/lti/contentitem_return.php?course=2')
        ->and($said)->toMatchArray(['iss' => 'cliente', 'aud' => MOODLE, 'https://purl.imsglobal.org/spec/lti-dl/claim/data' => 'eco', LTI.'deployment_id' => '7'])
        ->and($item)->toMatchArray(['type' => 'ltiResourceLink', 'title' => 'Práctica 1', 'window' => ['targetName' => '_blank']])->and($item['lineItem']['scoreMaximum'])->toBe(20);
    // Se entrega una vez
    ($this->open)('GET', "choice/{$this->wait}")->assertStatus(410);
    $this->school->call('POST', '/moodle-choice/look', ['code' => $this->pick])->assertStatus(410);
});

it('no se elige un curso ajeno, ni lo pide un alumno, ni se devuelve a otro sitio', function (): void {
    ($this->ready)();
    $this->school->person('TEACHER', 'otra@ejemplo.test');
    ($this->as)('otra');
    $this->school->call('POST', '/moodle-choice/look', ['code' => $this->pick])->assertOk()->assertJsonPath('data.courses', []);
    $this->school->call('POST', '/moodle-choice', ['code' => $this->pick, 'course_id' => $this->course, 'item_id' => $this->item])->assertForbidden();
    ($this->arrive)([...($this->choosing)(), LTI.'roles' => ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner']])->assertStatus(422);
    ($this->arrive)(($this->choosing)(['deep_link_return_url' => 'https://mentira.test/x']))->assertStatus(422);
});

it('el alumno entra sin contraseña, su nota vuelve sola y de su nombre no se guarda nada', function (): void {
    ($this->ready)();
    ($this->choose)();
    // Aunque ese Moodle mande de más, no se guarda
    $path = ($this->enter)(['name' => 'Ana Torres Quispe', 'email' => 'ana@ejemplo.test', 'given_name' => 'Ana']);
    expect($path)->toBe("/cursos/{$this->course}/{$this->item}")->and($this->asking)->toMatchArray(['response_mode' => 'form_post', 'prompt' => 'none', 'login_hint' => '12']);
    $me = $this->school->call('GET', '/session')->assertJsonPath('data.moodle', true)->assertJsonPath('data.email', null)->json('data');
    expect(json_encode([$me, School::db()->table('users')->where('tenant_id', $this->school->tenant)->get(), School::db()->table('lti_people')->get()]))->not->toContain('Torres')->not->toContain('ana@');
    foreach (['/catalog', '/purchases', '/support', '/learn/certificates'] as $closed) {
        $this->school->call('GET', $closed)->assertForbidden();
    }

    ($this->solve)(true);
    // Mientras se corrige avisa que ya entregó, y después llega la nota
    expect(array_column(array_column($this->sent, 1), 'gradingProgress'))->toBe(['PendingManual', 'FullyGraded'])->and($this->sent[0][1])->not->toHaveKey('scoreGiven');
    [$url, $score, $with] = $this->sent[1];
    expect($url)->toBe(MOODLE.'/mod/lti/services.php/2/lineitems/9/lineitem/scores?type_id=7')->and($with)->toBe('Bearer permiso')
        ->and($score)->toMatchArray(['userId' => '12', 'scoreGiven' => 20, 'scoreMaximum' => 20, 'activityProgress' => 'Completed', 'gradingProgress' => 'FullyGraded'])
        ->and($this->asked['scope'])->toBe('https://purl.imsglobal.org/spec/lti-ags/scope/score');
    $claim = json_decode(JWT::urlsafeB64Decode(explode('.', $this->asked['client_assertion'])[1]), true);
    expect($claim)->toMatchArray(['iss' => 'cliente', 'sub' => 'cliente', 'aud' => MOODLE.'/mod/lti/token.php']);

    // Volver a entrar es la misma persona, y otro intento cambia la nota
    ($this->enter)();
    ($this->solve)(false);
    // Lo ya puesto no se borra mientras se corrige el nuevo intento
    expect($this->sent)->toHaveCount(3)->and($this->sent[2][1]['scoreGiven'])->toBe(0)
        ->and(School::db()->table('lti_people')->where('tenant_id', $this->school->tenant)->count())->toBe(1);
    ($this->as)('direccion');
    $id = $this->school->call('GET', '/moodle')->json('data.0.id');
    $this->school->call('GET', "/moodle/$id/scores")->assertJsonPath('data.0.activity', 'Práctica 1')->assertJsonPath('data.0.state', 'DONE')->assertJsonPath('data.0.grade', 0);
});

it('si Moodle no responde se intenta otra vez, y nunca se manda un cero por eso', function (): void {
    ($this->ready)();
    ($this->choose)();
    ($this->enter)();
    $this->scoreStatus = 503;
    ($this->solve)(true);
    expect(($this->seat)())->sent_state->toBeNull()->tries->toBe(1)->problem->toContain('503');
    // Todavía no le toca
    $before = count($this->sent);
    RetryScores::dispatchSync();
    expect($this->sent)->toHaveCount($before);
    School::asSystem(fn ($db) => $db->table('lti_seats')->where('tenant_id', $this->school->tenant)->update(['next_try_at' => now()->subMinute()]));
    $this->scoreStatus = 200;
    RetryScores::dispatchSync();
    expect($this->sent)->toHaveCount($before + 1)->and($this->sent[$before][1]['scoreGiven'])->toBe(20)->and(($this->seat)())->sent_state->toBe('DONE')->next_try_at->toBeNull()->problem->toBeNull();
});

it('lo que revisa el docente llega como pendiente, sin nota', function (): void {
    ($this->ready)('essay');
    ($this->choose)();
    ($this->enter)();
    ($this->solve)(true);
    expect($this->sent)->toHaveCount(1)->and($this->sent[0][1])->toMatchArray(['gradingProgress' => 'PendingManual'])->not->toHaveKey('scoreGiven');
});

it('no entra quien trae un permiso falso, viejo, de otro o ya usado', function (): void {
    ($this->ready)();
    ($this->choose)();
    $ok = ($this->learner)();
    $people = fn (): int => School::db()->table('lti_people')->where('tenant_id', $this->school->tenant)->count();
    foreach ([['aud' => 'otro'], ['iss' => 'https://otro.test'], ['nonce' => 'x'], ['exp' => time() - 600], ['exp' => null], [LTI.'deployment_id' => '8'], [LTI.'version' => '1.1'], ['sub' => null], [LTI.'message_type' => 'Otra'], [LTI.'custom' => ['actividad' => $this->course]], [LTI.'custom' => null]] as $bad) {
        ($this->arrive)([...$ok, ...$bad])->assertStatus(422);
    }
    // Sin firma, con otra firma y cambiando lo firmado
    $none = JWT::urlsafeB64Encode('{"alg":"none","kid":"m1"}');
    ($this->arrive)($ok, spoil: fn (string $j) => $none.'.'.explode('.', $j)[1].'.')->assertStatus(422);
    ($this->arrive)($ok, spoil: fn (string $j) => JWT::encode(json_decode(JWT::urlsafeB64Decode(explode('.', $j)[1]), true), moodleKey()['jwk']['n'], 'HS256', 'm1'))->assertStatus(422);
    ($this->arrive)($ok, spoil: fn (string $j) => substr($j, 0, -8).'AAAAAAAA')->assertStatus(422);
    expect($people())->toBe(0);

    $to = ($this->arrive)($ok)->assertRedirect()->headers->get('Location');
    ($this->open)('POST', 'launch', $this->last)->assertStatus(422);
    $code = explode('#', $to)[1];
    $this->school->call('DELETE', '/session');
    $this->school->call('POST', '/session/moodle', ['code' => $code])->assertOk();
    $this->school->call('POST', '/session/moodle', ['code' => $code])->assertStatus(410);
});

it('dentro de un marco, o si el navegador no recuerda, se abre con un toque en otra ventana', function (): void {
    ($this->ready)();
    ($this->choose)();
    ($this->arrive)(($this->learner)(), cookie: false)->assertOk()->assertSee('Empezar')->assertSee('/moodle#', false);
    ($this->arrive)(($this->learner)(), server: ['HTTP_SEC_FETCH_DEST' => 'iframe'])->assertOk()->assertSee('Empezar');
    // Quien enseña no entra como alumno
    ($this->arrive)([...($this->learner)(), LTI.'roles' => ['http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor']])->assertOk()->assertSee('Tus alumnos entran por aquí')->assertDontSee('/moodle#', false);
});

it('al cortar la conexión sale quien estaba dentro y sus notas esperan', function (): void {
    ($this->ready)();
    ($this->choose)();
    ($this->enter)();
    $id = School::db()->table('lti_platforms')->where('tenant_id', $this->school->tenant)->value('id');
    School::asSystem(fn ($db) => $db->table('lti_platforms')->where('id', $id)->update(['status' => 'DISABLED']));
    $this->school->call('GET', '/learn/courses')->assertUnauthorized();
    ($this->open)('POST', 'login', ['iss' => MOODLE, 'client_id' => 'cliente', 'login_hint' => '12'])->assertStatus(422);
    ($this->as)('direccion');
    $this->school->call('PUT', "/moodle/$id", ['open' => true, 'name' => 'Aula de la facultad'])->assertJsonPath('data.0.open', true)->assertJsonPath('data.0.name', 'Aula de la facultad');
    ($this->enter)();
});
