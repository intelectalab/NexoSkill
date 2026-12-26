<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Http;

use App\Modules\Scorm\Application\PackageDisk;
use App\Modules\Scorm\Application\Permit;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** El dominio de contenido: el puente y los archivos del paquete. No sabe quién es nadie: solo mira el permiso. */
final readonly class ContentController
{
    private const array TYPES = [
        'html' => 'text/html', 'htm' => 'text/html', 'xhtml' => 'application/xhtml+xml', 'js' => 'text/javascript', 'mjs' => 'text/javascript', 'css' => 'text/css', 'json' => 'application/json', 'xml' => 'text/xml', 'xsd' => 'text/xml', 'txt' => 'text/plain', 'vtt' => 'text/vtt',
        'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp', 'svg' => 'image/svg+xml', 'ico' => 'image/x-icon', 'bmp' => 'image/bmp', 'avif' => 'image/avif',
        'mp4' => 'video/mp4', 'm4v' => 'video/mp4', 'webm' => 'video/webm', 'ogv' => 'video/ogg', 'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'ogg' => 'audio/ogg', 'wav' => 'audio/wav',
        'woff' => 'font/woff', 'woff2' => 'font/woff2', 'ttf' => 'font/ttf', 'otf' => 'font/otf', 'eot' => 'application/vnd.ms-fontobject', 'pdf' => 'application/pdf', 'wasm' => 'application/wasm',
    ];

    public function bridge(string $token): Response
    {
        $permit = Permit::check($token) ?? abort(403, 'El permiso venció. Vuelve a abrirlo desde tu curso.');
        $app = e($permit->origin);

        return new Response("<!doctype html>\n<html lang=\"es\" data-app=\"$app\"><meta charset=\"utf-8\"><title>Contenido</title>\n"
            ."<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}</style>\n<body><script src=\"../puente.js\"></script></body></html>\n", 200, [
                'Content-Type' => 'text/html; charset=utf-8',
                'Content-Security-Policy' => "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors {$permit->origin}",
                'Cache-Control' => 'no-store', ...self::common(),
            ]);
    }

    public function script(): BinaryFileResponse
    {
        return new BinaryFileResponse(resource_path('scorm/puente.js'), 200, ['Content-Type' => 'text/javascript; charset=utf-8', 'Cache-Control' => 'public, max-age=300', ...self::common()]);
    }

    public function file(string $token, string $path): PackageFileResponse
    {
        $permit = Permit::check($token) ?? abort(403, 'El permiso venció. Vuelve a abrirlo desde tu curso.');
        $folder = realpath(PackageDisk::path(PackageDisk::folder($permit->tenant, $permit->directory)));
        $file = $folder === false || str_contains($path, "\0") ? false : realpath("$folder/$path");
        abort_if($file === false || ! str_starts_with($file, $folder.DIRECTORY_SEPARATOR) || ! is_file($file), 404);
        // PHP agregaría «charset=UTF-8» a los que no dicen cuál usan, y los paquetes antiguos traen otro
        ini_set('default_charset', '');

        return new PackageFileResponse($file, 200, [
            'Content-Type' => self::TYPES[strtolower(pathinfo($file, PATHINFO_EXTENSION))] ?? 'application/octet-stream',
            // Es código ajeno: puede hacer lo suyo, pero solo dentro de esta aula y sin salir del marco
            'Content-Security-Policy' => "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self' {$permit->origin}",
            'Cache-Control' => 'private, max-age=3600', ...self::common(),
        ], public: false);
    }

    /** @return array<string, string> */
    private static function common(): array
    {
        // El permiso va en la dirección: no se le cuenta a ningún otro sitio
        return ['X-Content-Type-Options' => 'nosniff', 'Referrer-Policy' => 'same-origin', 'X-Robots-Tag' => 'noindex'];
    }
}
