<?php

declare(strict_types=1);

namespace App\Modules\Lti\Http;

use App\Modules\Lti\Application\Tools;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/** Las pantallas cortas que se ven dentro de Moodle. No usan sesión: casi ningún navegador la deja en un marco ajeno. */
final class Page
{
    /**
     * @param  string  $body  ya escapado
     * @param  string|null  $frame  qué Moodle puede mostrarla dentro de un marco
     * @param  string|null  $sendsTo  adónde envía su formulario, si no es al mismo
     */
    public static function show(string $title, string $body, ?string $frame = null, string $script = '', int $status = 200, ?string $sendsTo = null): Response
    {
        $nonce = Str::random(24);
        $place = $frame === null ? "'none'" : Tools::originOf($frame);
        $sends = $sendsTo === null ? $place : Tools::originOf($sendsTo);
        $html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'.e($title).'</title>'
            ."<style nonce=\"$nonce\">body{margin:0;background:#fff;color:#16302b;font:18px/1.5 system-ui,sans-serif}main{max-width:34rem;margin:0 auto;padding:2.5rem 1.25rem}h1{font-size:1.5rem;line-height:1.25;margin:0 0 .75rem}p{margin:0 0 1.25rem}a.b{display:inline-block;background:#0f766e;color:#fff;font-weight:700;text-decoration:none;border-radius:999px;padding:.75rem 1.5rem}a.b:focus-visible{outline:3px solid #16302b;outline-offset:3px}</style></head>"
            .'<body><main><h1>'.e($title)."</h1>$body</main>".($script === '' ? '' : "<script nonce=\"$nonce\">$script</script>").'</body></html>';

        return new Response($html, $status, [
            'Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer', 'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; style-src 'nonce-$nonce'; script-src 'nonce-$nonce'; connect-src 'self'; form-action $sends; base-uri 'none'; frame-ancestors $place",
        ]);
    }

    /** Texto para dentro de un guion, sin que pueda cerrarlo. */
    public static function js(string $text): string
    {
        return json_encode($text, JSON_THROW_ON_ERROR | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
    }
}
