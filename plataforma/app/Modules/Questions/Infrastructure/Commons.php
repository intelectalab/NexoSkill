<?php

declare(strict_types=1);

namespace App\Modules\Questions\Infrastructure;

use App\Modules\Questions\Application\FreeBank;
use App\Modules\Questions\Application\FreeBankFailed;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Sleep;
use Illuminate\Support\Str;

/**
 * Wikimedia Commons. No pide llave.
 *
 * @phpstan-import-type FreeImage from FreeBank
 */
final readonly class Commons implements FreeBank
{
    use Fetches;

    private const array HOSTS = ['upload.wikimedia.org', 'thumb.wikimedia.org'];

    private const string API = 'https://commons.wikimedia.org/w/api.php';

    private const int PAGE = 24;

    /** Commons no separa lo que es para adultos: se deja fuera por sus categorías y su título. */
    private const string ADULT = '/\b(nude|nudity|naked|topless|erotic\w*|porn\w*|sex(?:ual)?(?: \w+)?|genital\w*|penis\w*|vulva\w*|vagina\w*|breasts?|nipples?|buttocks|masturbat\w*|bdsm|fetish\w*|lingerie|corpses?|decapitat\w*|executions?|mutilat\w*|desnud\w*|er[oó]tic\w*|cad[aá]ver\w*)\b/iu';

    public function isOpen(): bool
    {
        return config()->string('services.free_images.agent') !== '';
    }

    public function search(string $words, int $page): array
    {
        // Los dos puntos y las barras son órdenes del buscador
        $words = Str::squish((string) preg_replace('/[^\p{L}\p{N}\s\'-]+/u', ' ', $words));
        if ($words === '') {
            return ['images' => [], 'more' => false];
        }
        $answer = $this->query(['generator' => 'search', 'gsrnamespace' => 6, 'gsrsearch' => "filetype:bitmap|drawing $words", 'gsrlimit' => self::PAGE, 'gsroffset' => ($page - 1) * self::PAGE, 'iiurlwidth' => 330]);
        $pages = $answer['query']['pages'] ?? [];
        usort($pages, fn (array $a, array $b): int => ($a['index'] ?? 0) <=> ($b['index'] ?? 0));

        return ['images' => array_values(array_filter(array_map(self::image(...), $pages))), 'more' => isset($answer['continue']['gsroffset'])];
    }

    public function take(string $ref): ?array
    {
        $page = $this->query(['titles' => $ref, 'iiurlwidth' => 1280])['query']['pages'][0] ?? [];
        $image = self::image($page);

        return $image === null ? null : ['image' => $image, 'bytes' => self::bytes($image['preview'])];
    }

    public function preview(string $address): string
    {
        return self::bytes($address);
    }

    /**
     * @param  array<string, int|string>  $about
     * @return array<string, mixed>
     */
    private function query(array $about): array
    {
        $ask = fn (): mixed => self::ask(fn (): Response => self::http()->acceptJson()->get(self::API, ['action' => 'query', 'format' => 'json', 'formatversion' => 2, 'prop' => 'imageinfo', 'iiprop' => 'url|size|mime|extmetadata', ...$about]))->json();
        $answer = $ask();
        // Su buscador se ocupa por momentos
        for ($try = 0; $try < 2 && is_array($answer) && str_contains((string) ($answer['error']['code'] ?? ''), 'too-busy'); $try++) {
            Sleep::for(700)->milliseconds();
            $answer = $ask();
        }
        // Sus errores llegan como una respuesta buena
        if (! is_array($answer) || isset($answer['error'])) {
            throw new FreeBankFailed((string) ($answer['error']['code'] ?? 'Sin respuesta.'));
        }

        return $answer;
    }

    /**
     * @param  array<string, mixed>  $page
     * @return FreeImage|null
     */
    private static function image(array $page): ?array
    {
        $info = $page['imageinfo'][0] ?? null;
        if (! is_array($info) || ! in_array($info['mime'] ?? '', ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'], true) || ($info['width'] ?? 0) < 200 || ($info['height'] ?? 0) < 1) {
            return null;
        }
        $data = fn (string $name): string => (string) ($info['extmetadata'][$name]['value'] ?? '');
        $license = self::license(strtolower($data('License')));
        $title = trim((string) preg_replace(['/^[^:]+:/u', '/\.\w{3,4}$/', '/_/'], ['', '', ' '], (string) ($page['title'] ?? '')));
        // «Restrictions»: marcas, insignias o personas que piden además otro permiso
        if ($license === null || $data('Restrictions') !== '' || $data('NonFree') !== '' || preg_match(self::ADULT, $title.' '.str_replace('|', ' ', $data('Categories'))) === 1) {
            return null;
        }
        $source = (string) ($info['descriptionurl'] ?? '');
        if (! str_starts_with($source, 'https://commons.wikimedia.org/') || strlen($source) > 500) {
            return null;
        }
        $link = str_replace('http://', 'https://', $data('LicenseUrl'));

        return [
            'origin' => 'COMMONS', 'ref' => (string) $page['title'], 'title' => self::text($title, 200), 'author' => self::text($data('Artist'), 200) ?: 'Autor no indicado',
            'license' => $license, 'license_url' => str_starts_with($link, 'https://') && strlen($link) <= 200 ? $link : '', 'source' => $source,
            'ratio' => round($info['width'] / $info['height'], 3), 'preview' => (string) ($info['thumburl'] ?? ''),
        ];
    }

    private static function license(string $code): ?string
    {
        return match (true) {
            preg_match('/\b(nc|nd)\b/', $code) === 1 => null,
            str_starts_with($code, 'cc-by-sa') => 'CC_BY_SA',
            str_starts_with($code, 'cc-by') => 'CC_BY',
            str_starts_with($code, 'cc0') || $code === 'cc-zero' => 'CC0',
            $code === 'pd' || str_starts_with($code, 'pd-') => 'PUBLIC',
            default => null,
        };
    }
}
