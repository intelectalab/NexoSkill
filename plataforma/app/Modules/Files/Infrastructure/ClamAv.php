<?php

declare(strict_types=1);

namespace App\Modules\Files\Infrastructure;

use RuntimeException;

/** Habla con clamd por la red interna (protocolo INSTREAM). */
final readonly class ClamAv implements VirusScanner
{
    public function __construct(private string $host, private int $port) {}

    public function isClean(string $path): bool
    {
        $socket = @fsockopen($this->host, $this->port, $code, $error, 5)
            ?: throw new RuntimeException("Antivirus sin respuesta: $error");
        stream_set_timeout($socket, 60);
        $file = fopen($path, 'rb') ?: throw new RuntimeException('No se pudo abrir el archivo');

        try {
            fwrite($socket, "zINSTREAM\0");
            while (! feof($file)) {
                $chunk = (string) fread($file, 64 * 1024);
                fwrite($socket, pack('N', strlen($chunk)).$chunk);
            }
            fwrite($socket, pack('N', 0));
            $reply = trim((string) stream_get_contents($socket), "\0\n ");
        } finally {
            fclose($file);
            fclose($socket);
        }

        return match (true) {
            str_ends_with($reply, ': OK') => true,
            str_ends_with($reply, ' FOUND') => false,
            default => throw new RuntimeException("Respuesta inesperada del antivirus: $reply"),
        };
    }
}
