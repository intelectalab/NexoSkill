<?php

declare(strict_types=1);

use App\Modules\Platform\Application\CheckServices;
use App\Modules\Platform\Application\ServiceProbe;
use App\Modules\Platform\Infrastructure\HttpProbe;
use App\Modules\Platform\Infrastructure\QueueHeartbeat;
use App\Modules\Platform\Infrastructure\QueueProbe;
use Illuminate\Support\Facades\Http;

function probe(string $code, Closure $check): ServiceProbe
{
    return new class($code, $check) implements ServiceProbe
    {
        public function __construct(private string $code, private Closure $check) {}

        public function code(): string
        {
            return $this->code;
        }

        public function check(): bool
        {
            return ($this->check)();
        }
    };
}

it('responde 200 cuando todo funciona', function (): void {
    app()->bind(CheckServices::class, fn () => new CheckServices([probe('database', fn () => true)]));

    $this->getJson('/api/v1/status')->assertOk()->assertExactJson([
        'data' => ['ok' => true, 'services' => [['code' => 'database', 'ok' => true]]],
    ]);
});

it('responde 503 y sigue con los demás cuando uno falla, sin contar el motivo', function (): void {
    app()->bind(CheckServices::class, fn () => new CheckServices([
        probe('database', fn () => throw new RuntimeException('clave secreta de la base')),
        probe('redis', fn () => true),
    ]));

    $this->getJson('/api/v1/status')->assertStatus(503)
        ->assertJsonPath('data.services', [['code' => 'database', 'ok' => false], ['code' => 'redis', 'ok' => true]])
        ->assertDontSee('secreta');
});

it('la cola solo está bien mientras el latido es reciente', function (): void {
    expect((new QueueProbe)->check())->toBeFalse();

    QueueHeartbeat::dispatch();
    expect((new QueueProbe)->check())->toBeTrue();

    $this->travel(QueueHeartbeat::ALIVE_SECONDS + 1)->seconds();
    expect((new QueueProbe)->check())->toBeFalse();
});

it('un servicio interno que responde con error cuenta como caído', function (): void {
    Http::fake(['bien/*' => Http::response('', 200), 'mal/*' => Http::response('', 500)]);

    expect((new HttpProbe('math', 'http://bien/health'))->check())->toBeTrue()
        ->and((new HttpProbe('math', 'http://mal/health'))->check())->toBeFalse();
});

it('una ruta desconocida de la API responde en JSON', function (): void {
    $this->get('/api/v1/no-existe')->assertNotFound()->assertJsonStructure(['message']);
});
