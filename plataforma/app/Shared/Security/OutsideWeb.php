<?php

declare(strict_types=1);

namespace App\Shared\Security;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Peticiones a una dirección que escribió otro: solo https, nunca a la red interna y sin seguir redirecciones.
 * La conexión va a la misma dirección IP que se comprobó: si no, el nombre podría cambiar entre una cosa y la otra.
 */
final class OutsideWeb
{
    /** Con qué nombre se presenta al leer una página o una imagen: no dice de quién es. */
    public const string READER = 'Mozilla/5.0 (compatible; LinkPreview/1.0)';

    private const int MAX_BYTES = 1024 * 1024;

    public static function to(string $url, int $most = self::MAX_BYTES): PendingRequest
    {
        $parts = parse_url($url);
        $host = is_array($parts) ? strtolower(trim($parts['host'] ?? '', '[]')) : '';
        // Solo para probar en el equipo propio, contra un servidor de prueba
        $open = config()->boolean('services.outside.private');
        if (! is_array($parts) || $host === '' || isset($parts['user']) || (($parts['scheme'] ?? '') !== 'https' && ! ($open && ($parts['scheme'] ?? '') === 'http'))) {
            throw new RuntimeException('Esa dirección no empieza con https.');
        }
        $options = ['allow_redirects' => false, 'progress' => function (int|float $size, int|float $got) use ($most): void {
            $got > $most && throw new RuntimeException('La respuesta es demasiado grande.');
        }];
        if (! $open) {
            $port = $parts['port'] ?? 443;
            $address = self::addressOf($host) ?? throw new RuntimeException('Esa dirección no está en internet.');
            $options['curl'] = [CURLOPT_RESOLVE => ["$host:$port:".(str_contains($address, ':') ? "[$address]" : $address)], CURLOPT_PROXY => ''];
        }

        return Http::withOptions($options)->connectTimeout(5)->timeout(10)->acceptJson();
    }

    /** La primera dirección, si todas son públicas. */
    private static function addressOf(string $host): ?string
    {
        if (app()->runningUnitTests() && str_ends_with($host, '.test')) {
            return '203.0.113.1';
        }
        $all = filter_var($host, FILTER_VALIDATE_IP) !== false ? [$host] : [...array_column(@dns_get_record($host, DNS_A) ?: [], 'ip'), ...array_column(@dns_get_record($host, DNS_AAAA) ?: [], 'ipv6')];
        foreach ($all as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_GLOBAL_RANGE) === false) {
                return null;
            }
        }

        return $all[0] ?? null;
    }
}
