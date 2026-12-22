<?php

declare(strict_types=1);

namespace App\Modules\Participation\Domain;

use InvalidArgumentException;

/** De dónde sale un video. Se queda en su sitio: aquí solo se guarda cuál es. */
final readonly class VideoSource
{
    private const string OTHER = 'Ese sitio no dice en qué segundo va el video. Usa YouTube, Vimeo, Bunny o un archivo .mp4 o .webm, o agrégalo como Enlace.';

    private function __construct(public string $provider, public string $ref, public ?string $library = null, public ?string $hash = null) {}

    /** @throws InvalidArgumentException con el motivo, para mostrarlo */
    public static function read(string $text): self
    {
        $text = trim($text);
        // El código para insertar trae la dirección adentro
        if (preg_match('/<iframe[^>]*\ssrc=["\']([^"\']+)["\']/i', $text, $m) === 1) {
            $text = html_entity_decode($m[1]);
        }
        $url = str_starts_with($text, '//') ? "https:$text" : $text;
        $parts = parse_url($url);
        if (! is_array($parts) || ($parts['scheme'] ?? '') !== 'https' || ! isset($parts['host']) || preg_match('/\s/', $url) === 1) {
            throw new InvalidArgumentException('Escribe una dirección completa que empiece con https://');
        }
        $host = (string) preg_replace('/^(www|m)\./', '', strtolower($parts['host']));
        $path = $parts['path'] ?? '/';
        parse_str($parts['query'] ?? '', $query);

        return match ($host) {
            'youtube.com', 'youtube-nocookie.com', 'music.youtube.com', 'youtu.be' => self::youtube($host, $path, $query),
            'vimeo.com', 'player.vimeo.com' => self::vimeo($path, $query),
            'iframe.mediadelivery.net', 'player.mediadelivery.net' => self::bunny($path),
            default => preg_match('/\.(mp4|webm)$/i', $path) === 1 ? new self('FILE', $url) : throw new InvalidArgumentException(self::OTHER),
        };
    }

    /** @return array{provider: string, ref: string, library: string|null, hash: string|null} */
    public function toArray(): array
    {
        return ['provider' => $this->provider, 'ref' => $this->ref, 'library' => $this->library, 'hash' => $this->hash];
    }

    /** @param array<array-key, mixed> $query */
    private static function youtube(string $host, string $path, array $query): self
    {
        $id = $host === 'youtu.be' ? trim($path, '/')
            : (preg_match('#^/(?:embed|shorts|live|v)/([^/]+)#', $path, $m) === 1 ? $m[1] : ($query['v'] ?? ''));

        return is_string($id) && preg_match('/^[A-Za-z0-9_-]{11}$/', $id) === 1 ? new self('YOUTUBE', $id)
            : throw new InvalidArgumentException('Ese enlace no es de un video. Abre el video en YouTube y copia su dirección.');
    }

    /** @param array<array-key, mixed> $query */
    private static function vimeo(string $path, array $query): self
    {
        if (preg_match('#/(\d{6,15})(?:/([0-9a-f]{6,40}))?/?$#', $path, $m) !== 1) {
            throw new InvalidArgumentException('Ese enlace no es de un video. Abre el video en Vimeo y copia su dirección.');
        }
        $hash = $m[2] ?? $query['h'] ?? null;

        return new self('VIMEO', $m[1], hash: is_string($hash) && preg_match('/^[0-9a-f]{6,40}$/', $hash) === 1 ? $hash : null);
    }

    private static function bunny(string $path): self
    {
        return preg_match('#^/(?:embed|play)/(\d{1,12})/([0-9a-f-]{36})/?$#', $path, $m) === 1 ? new self('BUNNY', $m[2], library: $m[1])
            : throw new InvalidArgumentException('Ese enlace no es de un video. Copia la dirección que da Bunny Stream para insertarlo.');
    }
}
