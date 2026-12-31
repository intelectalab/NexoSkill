<?php

declare(strict_types=1);

use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\WriteQuestions;
use App\Modules\Ai\Domain\AccountProblem;
use App\Modules\Ai\Infrastructure\AnthropicProvider;
use App\Modules\Platform\Infrastructure\CreditStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\FakeAi;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    config(['services.ai.key' => 'la-de-la-plataforma']);
    app()->instance(AiProvider::class, $this->ai = new FakeAi);
    // La llave la prueba la clase de su proveedor
    app()->instance('ai.anthropic', $this->ai);
    // Inventada: solo tiene la forma
    $this->key = 'sk-ant-'.str_repeat('x', 20).'WXYZ';
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who, ?School $where = null) => ($where ?? $this->school)->call('DELETE', '/session') && ($where ?? $this->school)->signIn("$who@ejemplo.test")->assertOk();
    $this->rows = fn (string $table) => School::db()->table($table)->where('tenant_id', $this->school->tenant);
    $this->connect = fn (array $change = []): TestResponse => $this->school->call('PUT', '/institution/ai-key', ['secret_key' => $this->key, 'teacher_limit' => 100, ...$change]);
    $this->ai->answers['WRITE'] = fn (): array => ['questions' => [['kind' => 'tf', 'statement' => '1/2 es mayor que 1/3.', 'value' => true, 'explanation' => 'Son menos partes.']]];
    $this->ai->answers['CHECK'] = fn (): array => ['answers' => [['number' => 1, 'answer' => 'verdadero', 'problem' => '']]];
    $this->write = function (): TestResponse {
        $bank = $this->school->call('GET', '/bank')->assertOk()->json('data.id');

        return $this->school->call('POST', '/ai/questions', ['key' => (string) Str::uuid(), 'bank_id' => $bank, 'topic' => 'Fracciones', 'level' => 2, 'count' => 3, 'kinds' => ['tf'], 'material' => '']);
    };
    $this->inside = fn (Closure $do, ?string $tenant = null): mixed => app(TenantContext::class)->runForTenant($tenant ?? $this->school->tenant, $do);
});

it('la administración conecta su llave: queda cifrada y nunca vuelve', function (): void {
    ($this->as)('admin');
    $this->school->call('GET', '/institution/ai-key')->assertOk()->assertJsonPath('data', null)->assertJsonPath('open', true);
    ($this->connect)(['secret_key' => 'cualquier cosa'])->assertStatus(422);
    ($this->connect)(['teacher_limit' => null])->assertStatus(422);
    foreach ([AccountProblem::Rejected, AccountProblem::NoFunds] as $problem) {
        $this->ai->trouble = $problem;
        ($this->connect)()->assertStatus(422)->assertJsonPath('errors.secret_key.0', $problem->onSave());
    }
    expect(($this->rows)('ai_own_keys')->count())->toBe(0);

    $this->ai->trouble = null;
    $answer = ($this->connect)()->assertOk()->assertJsonPath('data.secret_last', 'WXYZ');
    expect($answer->getContent().$this->school->call('GET', '/institution/ai-key')->getContent().$this->school->call('GET', '/ai/credits')->getContent())->not->toContain($this->key);
    $row = ($this->rows)('ai_own_keys')->sole();
    expect($row->secret_enc)->not->toContain('sk-ant-')->and(Crypt::decryptString($row->secret_enc))->toBe("{$this->school->tenant}|{$this->key}")
        ->and(($this->rows)('audit_events')->where('action', 'institution.ai_connected')->count())->toBe(1)
        ->and(json_encode(($this->rows)('audit_events')->get()))->not->toContain('sk-ant-');

    $this->school->call('DELETE', '/institution/ai-key')->assertOk()->assertJsonPath('data', null);
    expect(($this->rows)('ai_own_keys')->count())->toBe(0);
    ($this->as)('docente');
    $this->school->call('GET', '/institution/ai-key')->assertForbidden();
    ($this->connect)()->assertForbidden();
});

it('con su cuenta no gasta créditos ni cuenta para lo que paga la plataforma, y cada docente tiene su máximo', function (): void {
    ($this->rows)('ai_credit_lots')->insert(['tenant_id' => $this->school->tenant, 'source' => 'GIFT', 'credits' => 9, 'remaining' => 9, 'reason' => 'Prueba', 'expires_at' => now()->addYear()]);
    ($this->as)('admin');
    ($this->connect)(['teacher_limit' => 4])->assertOk();
    ($this->as)('docente');
    $id = ($this->write)()->assertCreated()->json('data.id');
    $this->school->call('GET', "/ai/jobs/$id")->assertJsonPath('data.charged', 1);
    expect((int) ($this->rows)('ai_credit_lots')->sum('remaining'))->toBe(9)->and(($this->rows)('ai_credit_entries')->count())->toBe(0)
        ->and(($this->rows)('ai_jobs')->value('own_key'))->toBeTrue()->and($this->ai->paid)->toBe([$id, $id]);
    $this->school->call('GET', '/ai/credits')->assertJsonPath('data.own', true)->assertJsonPath('data.used', 1)->assertJsonPath('data.movements.0.own', true);
    ($this->write)()->assertCreated();
    ($this->write)()->assertForbidden()->assertJsonPath('code', 'AI_TEACHER_LIMIT');
    $mine = array_values(array_filter(app(CreditStore::class)->all()['clients'], fn (object $c): bool => $c->id === $this->school->tenant))[0];
    expect($mine->used)->toBe(0)->and((float) $mine->usd)->toBe(0.0);

    // Al quitarla, todo como antes: con los créditos del plan
    ($this->as)('admin');
    $this->school->call('DELETE', '/institution/ai-key')->assertOk();
    ($this->write)()->assertCreated();
    expect((int) ($this->rows)('ai_credit_lots')->sum('remaining'))->toBe(8);
});

it('se puede usar sin saldo y aunque la plataforma no tenga llave', function (): void {
    config(['services.ai.key' => '']);
    $this->school->call('GET', '/institution')->assertJsonPath('data.ai', false);
    ($this->as)('admin');
    ($this->connect)()->assertOk()->assertJsonPath('open', true);
    ($this->write)()->assertCreated();
    $this->school->call('GET', '/institution')->assertJsonPath('data.ai', true);
});

it('la llave de una institución nunca paga lo de otra, tampoco en la cola', function (): void {
    ($this->as)('admin');
    ($this->connect)()->assertOk();
    Queue::fake();
    $id = ($this->write)()->json('data.id');
    Queue::assertPushed(WriteQuestions::class, fn (WriteQuestions $job): bool => ! str_contains(serialize($job), 'sk-ant-'));
    $accounts = app(Accounts::class);
    expect(($this->inside)(fn () => $accounts->of($id)->key))->toBe($this->key);

    $other = new School($this);
    $other->person('COORDINATOR', 'otra@ejemplo.test');
    expect(($this->inside)(fn () => $accounts->isOwn(), $other->tenant))->toBeFalse()
        // Con el pedido de la primera, la segunda no llega a su llave
        ->and(($this->inside)(fn () => $accounts->of($id)->key, $other->tenant))->toBe('la-de-la-plataforma');
    // Una fila copiada de una a otra no abre
    School::db()->table('ai_own_keys')->insert(['tenant_id' => $other->tenant, 'secret_enc' => ($this->rows)('ai_own_keys')->value('secret_enc'), 'secret_last' => 'WXYZ']);
    $job = (string) Str::uuid();
    School::db()->table('ai_jobs')->insert(['id' => $job, 'tenant_id' => $other->tenant, 'request_key' => $job, 'purpose' => 'QUESTIONS', 'description' => 'x', 'items_json' => '{"QUESTION":1}', 'tariff_json' => '{"QUESTION":1}', 'is_free' => false, 'own_key' => true, 'reserved' => 1]);
    expect(fn () => ($this->inside)(fn () => $accounts->of($job), $other->tenant))->toThrow(RuntimeException::class, 'otra institución');

    // Si la quitó mientras esperaba, no paga la plataforma
    ($this->rows)('ai_own_keys')->delete();
    expect(fn () => ($this->inside)(fn () => $accounts->of($id)))->toThrow(AiFailed::class);
});

it('lo que falla en su cuenta se dice como suyo; lo demás, no', function (?int $status, string $body, ?AccountProblem $is): void {
    expect(AccountProblem::from($status, $body))->toBe($is);
    $is === null || expect($is->said())->toContain('La cuenta de IA de tu institución')->toContain('No es una falla de la plataforma')->and((new AiFailed('x', say: $is->said()))->said())->toBe($is->said());
})->with([
    [401, 'invalid x-api-key', AccountProblem::Rejected], [400, 'Your credit balance is too low to access the API', AccountProblem::NoFunds], [400, 'You have reached your specified API usage limits', AccountProblem::NoFunds],
    [402, '', AccountProblem::NoFunds], [429, 'rate limit', AccountProblem::Busy], [404, 'model not found', AccountProblem::NoModel], [400, 'messages: too long', null], [500, '', null], [529, 'overloaded', null], [null, '', null],
]);

it('el proveedor no llama sin saber con qué cuenta se paga', function (): void {
    expect(fn () => ($this->inside)(fn () => app(AnthropicProvider::class)->ask(new Ask('WRITE', 's', 't', []))))->toThrow(LogicException::class);
});
