<?php

declare(strict_types=1);

use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Attachment;
use App\Modules\Ai\Domain\AccountProblem;
use App\Modules\Ai\Domain\Vendor;
use App\Modules\Ai\Infrastructure\AnthropicProvider;
use App\Modules\Ai\Infrastructure\DeepSeekProvider;
use App\Modules\Ai\Infrastructure\OpenAiProvider;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Http::preventStrayRequests();
    config(['services.ai.key' => '']);
    // Inventadas: solo tienen la forma
    $this->keys = ['openai' => 'sk-proj-'.str_repeat('o', 24).'OPEN', 'deepseek' => 'sk-'.str_repeat('d', 28).'DEEP'];
    $this->school = new School($this);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $this->rows = fn (string $table, ?School $of = null) => School::db()->table($table)->where('tenant_id', ($of ?? $this->school)->tenant);
    $this->connect = fn (string $vendor, ?string $key = null, ?School $where = null): TestResponse => ($where ?? $this->school)->call('PUT', '/institution/ai-key', ['provider' => $vendor, 'secret_key' => $key ?? $this->keys[$vendor], 'teacher_limit' => 0]);
    $this->reply = fn (array $data, string $model, array $more = []): array => [
        'status' => 'completed', 'model' => $model,
        'output' => [['type' => 'reasoning'], ['type' => 'message', 'content' => [['type' => 'output_text', 'text' => json_encode($data)]]]],
        'usage' => ['input_tokens' => 1000, 'input_tokens_details' => ['cached_tokens' => 0], 'output_tokens' => 500], ...$more,
    ];
    /** Contesta bien como cualquiera de los dos: quien comprueba no llega a la misma respuesta en la segunda pregunta. */
    $this->answer = fn (Request $r) => Http::response(($this->reply)(match (true) {
        ! isset($r['text']) => [],
        isset($r['text']['format']['schema']['properties']['answers']) => ['answers' => [['number' => 1, 'answer' => 'verdadero', 'problem' => ''], ['number' => 2, 'answer' => 'falso', 'problem' => 'Está mal planteada.']]],
        default => ['questions' => [
            ['kind' => 'tf', 'statement' => '1/2 es mayor que 1/3.', 'value' => true, 'explanation' => 'Son menos partes.'],
            ['kind' => 'tf', 'statement' => 'Todo número es par.', 'value' => true, 'explanation' => 'No.'],
        ]],
    }, $r['model']));
    $this->write = function (?School $where = null): string {
        $school = $where ?? $this->school;

        return $school->call('POST', '/ai/questions', ['key' => (string) Str::uuid(), 'bank_id' => $school->call('GET', '/bank')->json('data.id'), 'topic' => 'Fracciones', 'level' => 2, 'count' => 3, 'kinds' => ['tf'], 'material' => ''])->assertCreated()->json('data.id');
    };
    $this->inside = fn (Closure $do, ?School $of = null): mixed => app(TenantContext::class)->runForTenant(($of ?? $this->school)->tenant, $do);
    $this->job = function (bool $isOwn = true): string {
        $id = (string) Str::uuid();
        School::db()->table('ai_jobs')->insert(['id' => $id, 'tenant_id' => $this->school->tenant, 'request_key' => $id, 'purpose' => 'QUESTIONS', 'description' => 'x', 'items_json' => '{"QUESTION":1}', 'tariff_json' => '{"QUESTION":1}', 'is_free' => false, 'own_key' => $isOwn, 'reserved' => 1]);

        return $id;
    };
});

it('la llave se valida con la forma de su proveedor, y nunca vuelve', function (): void {
    Http::fake($this->answer);
    $this->school->call('GET', '/institution/ai-key')->assertOk()->assertJsonPath('default', 'anthropic')
        ->assertJsonPath('providers.*.name', ['Anthropic', 'OpenAI', 'DeepSeek']);
    ($this->connect)('otro', $this->keys['openai'])->assertStatus(422)->assertJsonValidationErrors('provider');
    // La de uno no es la de otro: no se llega a mandar
    foreach ([['anthropic', $this->keys['openai']], ['openai', 'sk-ant-'.str_repeat('x', 30)], ['openai', 'sk-admin-'.str_repeat('x', 30)], ['deepseek', $this->keys['openai']], ['deepseek', 'sk-ant-'.str_repeat('x', 30)]] as [$vendor, $key]) {
        $said = ($this->connect)($vendor, $key)->assertStatus(422);
        expect($said->json('errors.secret_key.0'))->toContain(Vendor::from($vendor)->label())->and($said->getContent())->not->toContain($key);
    }
    Http::assertNothingSent();

    foreach ($this->keys as $vendor => $key) {
        $said = ($this->connect)($vendor)->assertOk()->assertJsonPath('data.provider', $vendor)->assertJsonPath('data.secret_last', substr($key, -4))->assertJsonPath('open', true);
        expect($said->getContent().json_encode(($this->rows)('ai_own_keys')->get()).json_encode(($this->rows)('audit_events')->get()))->not->toContain($key);
    }
    $hosts = Http::recorded()->map(fn (array $pair): string => $pair[0]->url())->all();
    expect($hosts)->toBe(['https://api.openai.com/v1/responses', 'https://api.deepseek.com/responses']);
});

it('lo que falla en esa cuenta se dice al guardar, y no queda guardada', function (int $status, array $error, AccountProblem $is): void {
    Http::fake(['*' => Http::response(['error' => $error], $status)]);
    ($this->connect)('openai')->assertStatus(422)->assertJsonPath('errors.secret_key.0', $is->onSave());
    expect(($this->rows)('ai_own_keys')->count())->toBe(0);
})->with([
    [401, ['message' => 'Incorrect API key provided'], AccountProblem::Rejected], [429, ['code' => 'credit_balance_exhausted'], AccountProblem::NoFunds],
    [429, ['type' => 'insufficient_quota'], AccountProblem::NoFunds], [429, ['code' => 'slow_down'], AccountProblem::Busy], [402, ['message' => 'Insufficient Balance'], AccountProblem::NoFunds],
    [404, ['code' => 'model_not_found'], AccountProblem::NoModel],
]);

it('dos instituciones con proveedores distintos crean a la vez: cada una con su llave, sus dos modelos, su precio y la segunda opinión', function (): void {
    Http::fake($this->answer);
    ($this->connect)('openai')->assertOk();
    $other = new School($this);
    $other->person('COORDINATOR', 'otra@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $other->signIn('otra@ejemplo.test')->assertOk();
    ($this->connect)('deepseek', null, $other)->assertOk();
    Http::fake($this->answer);

    $second = ($this->write)($other);
    $other->call('GET', "/ai/jobs/$second")->assertJsonPath('data.done', true)->assertJsonPath('data.checked', true)->assertJsonPath('data.questions.0.doubt', null)->assertJsonPath('data.questions.1.doubt', 'Está mal planteada.');
    $other->call('DELETE', '/session');
    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $first = ($this->write)();
    $this->school->call('GET', "/ai/jobs/$first")->assertJsonPath('data.checked', true)->assertJsonCount(2, 'data.questions')->assertJsonPath('data.questions.1.doubt', 'Está mal planteada.');

    $spent = fn (School $of): array => ($this->rows)('ai_usage', $of)->orderBy('task')->get(['model', 'cost_usd'])->map(fn (object $u): array => [$u->model, (float) $u->cost_usd])->all();
    // 1000 que entran y 500 que salen; quien comprueba es otro modelo
    expect($spent($this->school))->toBe([['gpt-6.3-astra', 0.028], ['gpt-6.2-sol', 0.007]])
        ->and($spent($other))->toBe([['deepseek-v4-pro', 0.0033], ['deepseek-flash', 0.0009]]);
    foreach (Http::recorded() as [$sent]) {
        $isOpenAi = str_contains($sent->url(), 'openai');
        expect($sent->header('Authorization')[0])->toBe('Bearer '.$this->keys[$isOpenAi ? 'openai' : 'deepseek']);
        if (isset($sent['text'])) {
            expect($sent['text']['format']['type'])->toBe('json_schema')->and($sent['text']['format']['strict'] ?? null)->toBe($isOpenAi ? true : null)->and($sent['store'] ?? null)->toBe($isOpenAi ? false : null);
        }
    }
});

it('el del servidor se cambia en la configuración', function (string $vendor, string $class): void {
    config(['services.ai.key' => 'la-del-servidor', 'services.ai.provider' => $vendor]);
    $job = ($this->job)(false);
    ($this->inside)(function () use ($job, $class): void {
        expect(app(AiProvider::class)->for($job))->toBeInstanceOf($class)->and(app(Accounts::class)->of($job)->key)->toBe('la-del-servidor');
    });
})->with([['anthropic', AnthropicProvider::class], ['openai', OpenAiProvider::class], ['deepseek', DeepSeekProvider::class]]);

it('las llaves que ya estaban son de Anthropic, y una no se manda a otro proveedor', function (): void {
    School::db()->table('ai_own_keys')->insert(['tenant_id' => $this->school->tenant, 'secret_enc' => encrypt("{$this->school->tenant}|sk-ant-vieja", false), 'secret_last' => 'ieja']);
    $job = ($this->job)();
    ($this->inside)(function () use ($job): void {
        expect(app(AiProvider::class)->for($job))->toBeInstanceOf(AnthropicProvider::class)
            ->and(fn () => app(OpenAiProvider::class)->for($job))->toThrow(AiFailed::class);
    });
});

it('una respuesta que no sirve falla con lo gastado, no con algo a medias', function (Closure $change, bool $isRefused): void {
    Http::fake(['*/responses' => Http::sequence()->push(($this->reply)([], 'x'))->push($change($this->reply))]);
    ($this->connect)('openai')->assertOk();
    $job = ($this->job)();
    try {
        ($this->inside)(fn () => app(AiProvider::class)->for($job)->ask(new Ask('WRITE', 's', 't', ['type' => 'object', 'required' => ['questions']])));
        $this->fail('Aceptó una respuesta que no sirve');
    } catch (AiFailed $e) {
        // De un modelo sin precio se supone el más caro de ese proveedor
        expect($e->refused)->toBe($isRefused)->and($e->spent?->usd)->toBe(0.028);
    }
})->with([
    'sin lo pedido' => [fn (Closure $r): array => $r(['otra' => 1], 'modelo-nuevo'), false],
    'en blanco' => [fn (Closure $r): array => $r([], 'modelo-nuevo', ['output' => [['type' => 'message', 'content' => [['type' => 'output_text', 'text' => '   ']]]]]), false],
    'cortada' => [fn (Closure $r): array => $r(['questions' => []], 'modelo-nuevo', ['status' => 'incomplete', 'incomplete_details' => ['reason' => 'max_output_tokens']]), false],
    'se negó' => [fn (Closure $r): array => $r([], 'modelo-nuevo', ['output' => [['type' => 'message', 'content' => [['type' => 'refusal', 'refusal' => 'No']]]]]), true],
]);

it('el precio reconoce la fecha de la versión y lo que entra repetido', function (): void {
    expect(Vendor::OpenAi->price('gpt-6.2-sol-2026-11-01'))->toBe([2.0, 10.0, 0.1])->and(Vendor::OpenAi->price('otro'))->toBe([8.0, 40.0, 8.0])->and(Vendor::DeepSeek->price('otro'))->toBe([1.32, 3.96, 1.32]);
});

it('OpenAI recibe el PDF y la foto; DeepSeek, solo la foto, y con un PDF lo dice sin apartar nada', function (): void {
    Http::fake(fn (Request $r) => Http::response(($this->reply)(['questions' => []], 'x')));
    $schema = ['type' => 'object', 'required' => ['questions']];
    $send = fn (string $mime) => ($this->inside)(fn () => app(AiProvider::class)->for(($this->job)())->ask(new Ask('READ', 's', 't', $schema, file: new Attachment($mime, 'abc'))));
    $last = fn (): array => Http::recorded()->last()[0]['input'][0]['content'];
    ($this->connect)('openai')->assertOk();
    $send('application/pdf');
    expect($last()[0])->toMatchArray(['type' => 'input_file', 'file_data' => 'data:application/pdf;base64,YWJj'])->and($last()[1])->toBe(['type' => 'input_text', 'text' => 't']);
    $send('image/webp');
    expect($last()[0])->toMatchArray(['type' => 'input_image', 'image_url' => 'data:image/webp;base64,YWJj']);

    ($this->connect)('deepseek')->assertOk();
    $send('image/webp');
    expect($last()[0]['type'])->toBe('input_image');
    foreach (['application/pdf' => 'deepseek-flash', 'image/webp' => 'deepseek-v4-pro'] as $mime => $model) {
        config(['services.ai.vendors.deepseek.model' => $model]);
        expect(fn () => $send($mime))->toThrow(function (AiFailed $e): void {
            expect($e->said())->toContain('DeepSeek')->toContain('Sube');
        });
    }
    $jobs = ($this->rows)('ai_jobs')->count();
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->school->call('POST', '/ai/read', ['key' => (string) Str::uuid(), 'bank_id' => $bank, 'most' => 10, 'file' => UploadedFile::fake()->createWithContent('examen.pdf', '%PDF-1.4')])
        ->assertStatus(422)->assertJsonPath('errors.file.0', DeepSeekProvider::NO_PDF);
    expect(($this->rows)('ai_jobs')->count())->toBe($jobs);
});
