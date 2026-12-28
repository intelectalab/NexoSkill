<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Cómo se presenta cada página del sitio de ventas antes de que cargue la interfaz: a un buscador y a quien recibe el enlace.
 *
 * @phpstan-type Page array{title: string, description: string, image: string, text: list<string>}
 */
final readonly class SitePages
{
    /** Los títulos y descripciones se comparten con la interfaz. */
    private const string FILE = 'frontend/src/landing/pages.json';

    public const string SHARED = '/compartir.jpg';

    public function __construct(private PostStore $posts) {}

    /**
     * @param  array<string, mixed>  $landing
     * @return Page|null null si no existe o todavía no se ofrece
     */
    public function find(string $path, array $landing): ?array
    {
        $share = self::image($landing, 'share');
        if (preg_match('~^/blog/([a-z0-9-]{1,80})$~D', $path, $found) === 1) {
            try {
                $post = $this->posts->read($found[1]);
            } catch (NotFoundHttpException) {
                return null;
            }

            return ['title' => self::text($post, 'title'), 'description' => self::text($post, 'summary'), 'image' => self::text($post, 'image') ?: $share,
                'text' => array_values(array_filter(array_map(trim(...), explode("\n", self::text($post, 'body')))))];
        }

        /** @var array<string, array{title: string, description: string, box?: string}> $all */
        $all = json_decode((string) file_get_contents(base_path(self::FILE)), true, 8, JSON_THROW_ON_ERROR);
        if (! isset($all[$path]) || ! self::isOpen($path, $landing)) {
            return null;
        }
        $page = $all[$path];
        $share = self::image($landing, 'share-'.ltrim($path, '/'), $share);
        $kinds = is_int($landing['kinds']) ? (string) $landing['kinds'] : '';
        $fill = fn (string $text): string => str_replace('{tipos}', $kinds, $text);

        return $path === '/'
            ? ['title' => self::text($landing, 'title'), 'description' => $fill(self::text($landing, 'subtitle') ?: $page['description']), 'image' => $share, 'text' => []]
            : ['title' => $fill($page['title']), 'description' => $fill($page['description']), 'image' => isset($page['box']) ? self::image($landing, $page['box'], $share) : $share, 'text' => []];
    }

    /**
     * No se ofrece una página que no tiene qué mostrar. La interfaz usa la misma regla en `opens`, de pages.ts.
     *
     * @param  array<string, mixed>  $landing
     */
    private static function isOpen(string $path, array $landing): bool
    {
        $ready = is_array($landing['ready']) ? $landing['ready'] : [];
        $hidden = is_array($landing['hidden']) ? $landing['hidden'] : [];

        return match ($path) {
            '/precios' => [...(array) $landing['plans'], ...(array) $landing['offered']] !== [] && ! in_array('plans', $hidden, true),
            '/solicitar-demo' => $landing['form'] === true,
            '/prueba' => $landing['form'] === true && in_array('trial', $ready, true),
            '/docentes' => $landing['form'] === true && in_array('teachers', $ready, true),
            '/contacto' => $landing['form'] === true || $landing['contact_email'] !== null || $landing['contact_phone'] !== null || $landing['whatsapp'] !== null,
            '/terminos' => $landing['terms'] !== null,
            '/privacidad' => $landing['privacy'] !== null,
            default => true,
        };
    }

    /** @param array<string, mixed> $landing */
    private static function image(array $landing, string $box, string $otherwise = self::SHARED): string
    {
        $images = (array) $landing['images'];
        $own = $images[$box] ?? null;

        return is_array($own) && is_string($own['url'] ?? null) ? $own['url'] : $otherwise;
    }

    /** @param array<string, mixed> $from */
    private static function text(array $from, string $key): string
    {
        return is_string($from[$key] ?? null) ? $from[$key] : '';
    }
}
