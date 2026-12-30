<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application;

use App\Modules\LiveGames\Domain\Events\GameMoved;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Throwable;

/** El canal en vivo de una partida. Es solo para que se sienta al instante: sin él, cada pantalla pregunta sola cada pocos segundos. */
final readonly class LiveChannel
{
    private const string DOWN = 'live-channel-down';

    public function __construct(private TenantContext $context) {}

    /** Quien llama ya terminó su transacción. Si el servicio no responde, la partida sigue igual. */
    public function moved(string $gameId, int $version): void
    {
        if (Cache::has(self::DOWN)) {
            return;
        }
        try {
            event(new GameMoved((string) $this->context->tenantId(), $gameId, $version));
        } catch (Throwable $e) {
            // Que el siguiente botón del docente no vuelva a esperar por lo mismo
            Cache::put(self::DOWN, true, 30);
            report($e);
        }
    }

    /** @return array{key: string, channel: string}|null con qué se conecta el navegador, o null si aquí no hay servicio */
    public function address(string $gameId): ?array
    {
        $key = config('broadcasting.connections.reverb.key');

        return config('broadcasting.default') !== 'reverb' || ! is_string($key) || $key === '' ? null : ['key' => $key, 'channel' => $this->name($gameId)];
    }

    /** El permiso para escuchar esta partida, y solo con esa conexión. Quien llama ya comprobó que la persona puede verla. */
    public function permit(string $gameId, string $socketId): string
    {
        return config()->string('broadcasting.connections.reverb.key').':'.hash_hmac('sha256', "$socketId:{$this->name($gameId)}", config()->string('broadcasting.connections.reverb.secret'));
    }

    private function name(string $gameId): string
    {
        return 'private-'.GameMoved::channel((string) $this->context->tenantId(), $gameId);
    }
}
