<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

/**
 * El permiso para leer los archivos de un paquete en el dominio de contenido. Va en la dirección, porque ese dominio no usa cookies:
 * dice qué carpeta, desde qué aula y hasta cuándo, y va firmado.
 */
final readonly class Permit
{
    private const int HOURS = 6;

    /** @param string $origin la dirección del aula, la única que puede mostrarlo */
    private function __construct(public string $tenant, public string $directory, public string $origin) {}

    public static function give(string $tenant, string $directory, string $origin): string
    {
        $body = self::encode((string) json_encode([$tenant, $directory, $origin, now()->addHours(self::HOURS)->getTimestamp()], JSON_UNESCAPED_SLASHES));

        return $body.'.'.self::sign($body);
    }

    public static function check(string $token): ?self
    {
        [$body, $signature] = [...explode('.', $token, 2), ''];
        if (! hash_equals(self::sign($body), $signature)) {
            return null;
        }
        /** @var array{string, string, string, int} $data lo firmó este servidor */
        $data = json_decode((string) base64_decode(strtr($body, '-_', '+/'), true), true);

        return $data[3] < now()->getTimestamp() ? null : new self($data[0], $data[1], $data[2]);
    }

    private static function sign(string $body): string
    {
        return self::encode(hash_hmac('sha256', "scorm|$body", config()->string('app.key'), true));
    }

    private static function encode(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
