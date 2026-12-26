<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Infrastructure\Commons;
use App\Modules\Questions\Infrastructure\Openverse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Busca en los bancos libres y copia la que se elige a la biblioteca, con su autor, su licencia y su fuente.
 * Al banco solo le llegan las palabras buscadas: nada de quien busca.
 *
 * @phpstan-import-type FreeImage from FreeBank
 */
final readonly class FreeImages
{
    private const string DOWN = 'El banco libre no responde. Prueba en unos minutos.';

    public function __construct(private Commons $commons, private Openverse $openverse, private QuestionImages $images) {}

    /** Si hay algún banco donde buscar. */
    public function isOpen(): bool
    {
        return $this->open() !== [];
    }

    /** @return array{data: list<array<string, mixed>>, meta: array{page: int, more: bool}} */
    public function search(string $words, int $page): array
    {
        $words = Str::lower(Str::squish($words));
        $found = ['images' => [], 'more' => false];
        $answered = false;
        foreach ($this->open() as $name => $bank) {
            try {
                $part = Cache::remember('free-images:'.hash('sha256', "$name|$page|$words"), now()->addDay(), fn (): array => $bank->search($words, $page));
            } catch (FreeBankFailed $e) {
                // Si falla uno, sirve el otro
                logger()->warning('Banco libre sin respuesta', ['bank' => $name, 'why' => $e->getMessage()]);

                continue;
            }
            $answered = true;
            $found = ['images' => [...$found['images'], ...$part['images']], 'more' => $found['more'] || $part['more']];
        }
        if (! $answered) {
            throw ValidationException::withMessages(['q' => self::DOWN]);
        }

        return ['data' => array_map(function (array $image): array {
            $key = substr(hash('sha256', "{$image['origin']}|{$image['ref']}"), 0, 32);
            // Un poco más que la búsqueda: su vista previa se pide después
            Cache::put("free-image:$key", $image, now()->addHours(26));

            return ['key' => $key, 'url' => "/api/v1/images/free/$key", ...array_intersect_key($image, array_flip(['title', 'author', 'license', 'license_url', 'source', 'ratio']))];
        }, $found['images']), 'meta' => ['page' => $page, 'more' => $found['more']]];
    }

    /** La ve quien busca, desde aquí: su navegador no le habla al banco. */
    public function preview(string $key): string
    {
        $image = $this->known($key);
        try {
            return $this->bank($image)->preview($image['preview']);
        } catch (FreeBankFailed) {
            abort(502, self::DOWN);
        }
    }

    /** @return array<string, mixed> la de la biblioteca: la que ya estaba, si alguien la trajo antes */
    public function take(string $key, string $alt): array
    {
        $image = $this->known($key);
        $before = $this->images->fromSource($image['source']);
        if ($before !== null) {
            return $before;
        }
        try {
            $taken = $this->bank($image)->take($image['ref']);
        } catch (FreeBankFailed) {
            throw ValidationException::withMessages(['image' => self::DOWN]);
        }
        if ($taken === null) {
            throw ValidationException::withMessages(['image' => 'Esa imagen ya no está disponible con una licencia que permita usarla. Elige otra.']);
        }

        return $this->images->addFree($taken['bytes'], $taken['image'], $alt);
    }

    /** @return FreeImage */
    private function known(string $key): array
    {
        return Cache::get("free-image:$key") ?? abort(404, 'Vuelve a buscarla.');
    }

    /** @param FreeImage $image */
    private function bank(array $image): FreeBank
    {
        return $image['origin'] === 'OPENVERSE' ? $this->openverse : $this->commons;
    }

    /** @return array<string, FreeBank> */
    private function open(): array
    {
        return array_filter(['openverse' => $this->openverse, 'commons' => $this->commons], fn (FreeBank $b): bool => $b->isOpen());
    }
}
