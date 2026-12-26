<?php

declare(strict_types=1);

namespace App\Modules\Questions\Infrastructure;

use App\Modules\Questions\Application\FreeBank;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;

/**
 * Openverse. Sin llave solo deja diez búsquedas al día para todo el servidor: por eso no se ofrece hasta tenerla.
 *
 * @phpstan-import-type FreeImage from FreeBank
 */
final readonly class Openverse implements FreeBank
{
    use Fetches;

    private const array HOSTS = ['api.openverse.org'];

    private const string API = 'https://api.openverse.org/v1/';

    private const int PAGE = 20;

    private const array LICENSES = ['cc0' => 'CC0', 'pdm' => 'PUBLIC', 'by' => 'CC_BY', 'by-sa' => 'CC_BY_SA'];

    public function isOpen(): bool
    {
        return config()->string('services.free_images.agent') !== '' && config()->string('services.free_images.openverse_id') !== '' && config()->string('services.free_images.openverse_secret') !== '';
    }

    public function search(string $words, int $page): array
    {
        $answer = $this->json('images/', ['q' => $words, 'license' => implode(',', array_keys(self::LICENSES)), 'mature' => 'false', 'page' => $page, 'page_size' => self::PAGE]);

        return ['images' => array_values(array_filter(array_map(self::image(...), $answer['results'] ?? []))), 'more' => $page < ($answer['page_count'] ?? 0)];
    }

    public function take(string $ref): ?array
    {
        $image = self::image($this->json("images/$ref/", []));

        // Se copia la que guarda Openverse, no la del sitio de origen, que podría ser cualquiera
        return $image === null ? null : ['image' => $image, 'bytes' => self::bytes(self::API."images/$ref/thumb/?full_size=true")];
    }

    public function preview(string $address): string
    {
        return self::bytes($address);
    }

    /**
     * @param  array<string, int|string>  $about
     * @return array<string, mixed>
     */
    private function json(string $path, array $about): array
    {
        return (array) self::ask(fn (): Response => self::http()->acceptJson()->withToken($this->token())->get(self::API.$path, $about))->json();
    }

    private function token(): string
    {
        $known = Cache::get('openverse-token');
        if (is_string($known)) {
            return $known;
        }
        $answer = self::ask(fn (): Response => self::http()->asForm()->post(self::API.'auth_tokens/token/', [
            'grant_type' => 'client_credentials', 'client_id' => config()->string('services.free_images.openverse_id'), 'client_secret' => config()->string('services.free_images.openverse_secret'),
        ]));
        $token = (string) $answer->json('access_token');
        Cache::put('openverse-token', $token, max(60, (int) $answer->json('expires_in') - 300));

        return $token;
    }

    /**
     * @return FreeImage|null
     */
    private static function image(mixed $one): ?array
    {
        $license = is_array($one) ? self::LICENSES[$one['license'] ?? ''] ?? null : null;
        $id = (string) ($one['id'] ?? '');
        $source = (string) ($one['foreign_landing_url'] ?? '');
        if ($license === null || ($one['mature'] ?? true) !== false || ($one['unstable__sensitivity'] ?? []) !== [] || preg_match('/^[0-9a-f-]{36}$/', $id) !== 1
            || ! str_starts_with($source, 'https://') || strlen($source) > 500 || (int) ($one['width'] ?? 0) < 200 || (int) ($one['height'] ?? 0) < 1) {
            return null;
        }
        $link = (string) ($one['license_url'] ?? '');

        return [
            'origin' => 'OPENVERSE', 'ref' => $id, 'title' => self::text($one['title'] ?? '', 200), 'author' => self::text($one['creator'] ?? '', 200) ?: 'Autor no indicado',
            'license' => $license, 'license_url' => str_starts_with($link, 'https://') && strlen($link) <= 200 ? $link : '', 'source' => $source,
            'ratio' => round($one['width'] / $one['height'], 3), 'preview' => self::API."images/$id/thumb/",
        ];
    }
}
