<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Shared\Security\OutsideWeb;
use Illuminate\Http\Client\Response;
use Psr\Http\Message\ResponseInterface;
use RuntimeException;
use Throwable;

/** ¿Sigue ahí un audio o un video de otro sitio? No baja nada: solo mira si responde. */
final readonly class ProbeLink
{
    private const int JUMPS = 3;

    /** @return bool|null null: no se pudo saber, y se vuelve a mirar otro día */
    public function __invoke(string $url): ?bool
    {
        try {
            return self::judged($url, self::ask($url));
        } catch (Throwable) {
            return null;
        }
    }

    private static function judged(string $url, ?Response $answer): ?bool
    {
        return match (true) {
            // Pide ingresar: es privado
            $answer === null => false,
            $answer->successful() => true,
            // El dueño solo deja verlo en algunos sitios, y puede que este sea uno: el video está
            $answer->status() === 403 && self::isVimeo($url) => true,
            in_array($answer->status(), [404, 410], true) => false,
            // YouTube contesta así cuando el dueño lo hizo privado
            in_array($answer->status(), [400, 401, 403], true) && self::card($url) !== null && ! self::isVimeo($url) => false,
            default => null,
        };
    }

    /** Sigue las redirecciones una por una: cada dirección se comprueba igual que la primera, y ninguna es de la red interna. */
    private static function ask(string $url): ?Response
    {
        $url = self::card($url) ?? $url;
        for ($jump = 0; ; $jump++) {
            $answer = OutsideWeb::to($url)->accept('*/*')->withUserAgent(OutsideWeb::READER)->head($url);
            if (! $answer->successful() && ! $answer->redirect()) {
                // No todos contestan bien sin pedir el archivo
                $answer = self::glance($url);
            }
            $next = $answer->redirect() ? $answer->header('Location') : '';
            if ($next === '' || $jump === self::JUMPS) {
                return $answer;
            }
            if (preg_match('~^https://accounts\.google\.com/~', $next) === 1) {
                return null;
            }
            $url = str_starts_with($next, '/') && ! str_starts_with($next, '//') ? 'https://'.parse_url($url, PHP_URL_HOST).$next : $next;
        }
    }

    /** Pide el archivo y corta al llegar el código: uno grande no se baja. Sin «stream», que no respeta la dirección ya comprobada. */
    private static function glance(string $url): Response
    {
        $seen = null;
        try {
            return OutsideWeb::to($url)->accept('*/*')->withUserAgent(OutsideWeb::READER)->withOptions(['on_headers' => function (ResponseInterface $answer) use (&$seen): void {
                $seen = new Response($answer);
                throw new RuntimeException('Ya se sabe.');
            }])->get($url);
        } catch (Throwable $e) {
            return $seen ?? throw $e;
        }
    }

    private static function isVimeo(string $url): bool
    {
        return preg_match('/(^|\.)vimeo\.com$/', (string) parse_url($url, PHP_URL_HOST)) === 1;
    }

    /** La página de un video siempre responde: si existe lo dice su ficha. */
    private static function card(string $url): ?string
    {
        $host = (string) parse_url($url, PHP_URL_HOST);

        return match (true) {
            preg_match('/(^|\.)(youtube(-nocookie)?\.com|youtu\.be)$/', $host) === 1 => 'https://www.youtube.com/oembed?format=json&url='.rawurlencode('https://www.youtube.com/watch?v='.self::youtube($url)),
            self::isVimeo($url) => 'https://vimeo.com/api/oembed.json?url='.rawurlencode($url),
            default => null,
        };
    }

    private static function youtube(string $url): string
    {
        parse_str((string) parse_url($url, PHP_URL_QUERY), $query);

        return is_string($query['v'] ?? null) ? $query['v'] : basename((string) parse_url($url, PHP_URL_PATH));
    }
}
