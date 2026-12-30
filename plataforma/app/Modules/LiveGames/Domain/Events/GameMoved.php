<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Domain\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/**
 * La partida cambió. Solo lleva un número: cada quien pide después lo que le toca ver. Así por el canal
 * nunca viaja una respuesta, y con cien alumnos cada aviso pesa unos pocos bytes.
 */
final readonly class GameMoved implements ShouldBroadcastNow
{
    public function __construct(public string $tenantId, public string $gameId, public int $version) {}

    public static function channel(string $tenantId, string $gameId): string
    {
        return "partida.$tenantId.$gameId";
    }

    public function broadcastOn(): PrivateChannel
    {
        return new PrivateChannel(self::channel($this->tenantId, $this->gameId));
    }

    public function broadcastAs(): string
    {
        return 'moved';
    }

    /** @return array{v: int} */
    public function broadcastWith(): array
    {
        return ['v' => $this->version];
    }
}
