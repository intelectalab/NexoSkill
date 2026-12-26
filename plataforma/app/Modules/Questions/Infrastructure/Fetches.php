<?php

declare(strict_types=1);

namespace App\Modules\Questions\Infrastructure;

use App\Modules\Questions\Application\FreeBankFailed;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Throwable;

/** Pide a un banco libre, y solo a sus propias direcciones: nunca a una que venga en la respuesta de otro. */
trait Fetches
{
    private const int MAX_BYTES = 12 * 1024 * 1024;

    private static function http(): PendingRequest
    {
        // Sin seguir redirecciones: podrían llevar a otro servidor
        return Http::withUserAgent(config()->string('services.free_images.agent'))->withoutRedirecting()->connectTimeout(5)->timeout(20);
    }

    /** @param \Closure(): Response $ask */
    private static function ask(\Closure $ask): Response
    {
        try {
            $answer = $ask();
        } catch (Throwable $e) {
            throw new FreeBankFailed($e->getMessage(), previous: $e);
        }

        return $answer->successful() ? $answer : throw new FreeBankFailed("Respondió {$answer->status()}.");
    }

    private static function bytes(string $address): string
    {
        if (parse_url($address, PHP_URL_SCHEME) !== 'https' || ! in_array(parse_url($address, PHP_URL_HOST), self::HOSTS, true)) {
            throw new FreeBankFailed('Esa dirección no es del banco.');
        }
        $body = self::ask(fn (): Response => self::http()->withOptions(['stream' => true])->get($address))->toPsrResponse()->getBody();
        $bytes = '';
        while (! $body->eof()) {
            $bytes .= $body->read(65536);
            if (strlen($bytes) > self::MAX_BYTES) {
                throw new FreeBankFailed('La imagen pesa demasiado.');
            }
        }

        return $bytes;
    }

    private static function text(mixed $html, int $max): string
    {
        $text = is_string($html) ? html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8') : '';

        return Str::limit(Str::squish($text), $max - 1, '…');
    }
}
