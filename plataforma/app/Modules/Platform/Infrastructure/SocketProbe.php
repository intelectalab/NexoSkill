<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\ServiceProbe;

/** Para un servicio interno que no habla HTTP: basta con que acepte la conexión. */
final readonly class SocketProbe implements ServiceProbe
{
    public function __construct(private string $code, private string $host, private int $port) {}

    public function code(): string
    {
        return $this->code;
    }

    public function check(): bool
    {
        $socket = @fsockopen($this->host, $this->port, timeout: 2);

        return $socket !== false && fclose($socket);
    }
}
