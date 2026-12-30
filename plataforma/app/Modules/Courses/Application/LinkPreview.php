<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Shared\Security\OutsideWeb;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Str;
use Throwable;

/** El título y la imagen con que un sitio se presenta. La imagen se copia: al alumno no lo ve el otro sitio hasta que entra. */
final readonly class LinkPreview
{
    private const int MAX_BYTES = 4 * 1024 * 1024;

    private const int JUMPS = 3;

    public function __construct(private TextFiles $files) {}

    /** @return array{title: string, image: string|null, frames: bool}|null null si el sitio no responde o no se presenta */
    public function of(string $url): ?array
    {
        try {
            [$page, $at] = self::open($url);
        } catch (Throwable) {
            return null;
        }
        if (! $page->successful() || ! str_contains(strtolower($page->header('Content-Type')), 'html')) {
            return null;
        }
        $said = self::read($page->body(), $page->header('Content-Type'));
        $title = Str::limit(Str::squish($said['title']), 199, '…');
        if ($title === '') {
            return null;
        }
        $image = $said['image'] === '' ? null : self::address($said['image'], $at);

        return ['title' => $title, 'image' => $image === null ? null : $this->files->bring($image), 'frames' => self::frames($page)];
    }

    /** Si el sitio se deja ver dentro de otra página. Muchos lo prohíben en sus cabeceras. */
    private static function frames(Response $page): bool
    {
        $ancestors = preg_match('/frame-ancestors\s+([^;]+)/i', $page->header('Content-Security-Policy'), $m) === 1 ? preg_split('/\s+/', trim($m[1])) : null;

        return $ancestors ? array_intersect($ancestors, ['*', 'https:']) !== [] : trim($page->header('X-Frame-Options')) === '';
    }

    /**
     * Sigue las redirecciones una por una: cada dirección se comprueba igual que la primera.
     *
     * @return array{Response, string}
     */
    private static function open(string $url): array
    {
        for ($jump = 0; ; $jump++) {
            $answer = OutsideWeb::to($url, self::MAX_BYTES)->accept('text/html')->withUserAgent(OutsideWeb::READER)->get($url);
            $next = $answer->redirect() ? self::address($answer->header('Location'), $url) : null;
            if ($next === null || $jump === self::JUMPS) {
                return [$answer, $url];
            }
            $url = $next;
        }
    }

    /** @return array{title: string, image: string} */
    private static function read(string $html, string $type): array
    {
        $charset = preg_match('/charset=["\']?([\w-]+)/i', $type.' '.substr($html, 0, 2048), $m) === 1 ? $m[1] : 'UTF-8';
        $text = @mb_convert_encoding($html, 'UTF-8', in_array(strtoupper($charset), array_map(strtoupper(...), mb_list_encodings()), true) ? $charset : 'UTF-8');
        $dom = new DOMDocument;
        if (! is_string($text) || $text === '' || ! @$dom->loadHTML('<?xml encoding="UTF-8">'.$text, LIBXML_NONET | LIBXML_COMPACT | LIBXML_NOERROR | LIBXML_NOWARNING)) {
            return ['title' => '', 'image' => ''];
        }
        $path = new DOMXPath($dom);
        $meta = function (string ...$names) use ($path): string {
            foreach ($names as $name) {
                $found = $path->query("//meta[@property='$name' or @name='$name']");
                $node = $found === false ? null : $found->item(0);
                $value = $node instanceof DOMElement ? trim($node->getAttribute('content')) : '';
                if ($value !== '') {
                    return $value;
                }
            }

            return '';
        };

        return ['title' => $meta('og:title', 'twitter:title') ?: trim((string) $path->evaluate('string(//title)')), 'image' => $meta('og:image', 'og:image:url', 'twitter:image')];
    }

    /** La dirección completa de algo que una página nombra a su manera. */
    private static function address(string $to, string $from): ?string
    {
        $base = parse_url($from);
        $host = is_array($base) && isset($base['host']) ? 'https://'.$base['host'].(isset($base['port']) ? ":{$base['port']}" : '') : null;

        return match (true) {
            $to === '' || $host === null => null,
            str_starts_with($to, 'https://') => $to,
            // Lo que todavía se anuncia sin cifrar suele abrir también cifrado
            str_starts_with($to, 'http://') => 'https://'.substr($to, 7),
            str_starts_with($to, '//') => "https:$to",
            str_starts_with($to, '/') => $host.$to,
            str_contains($to, ':') => null,
            default => $host.rtrim(Str::beforeLast($base['path'] ?? '/', '/'), '/').'/'.$to,
        };
    }
}
