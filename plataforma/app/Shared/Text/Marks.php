<?php

declare(strict_types=1);

namespace App\Shared\Text;

/** El texto con formato se guarda con marcas simples, nunca como HTML. Las reglas completas están en frontend/src/ui/text/read.ts. */
final class Marks
{
    private const string UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

    /** Sin marcas, para un correo, un aviso o un resumen. */
    public static function plain(string $text): string
    {
        // Una fórmula de LaTeX no se entiende escrita, y una figura no se ve
        $text = (string) preg_replace(['/\\\\\(.+?\\\\\)/su', '/\[\[figura \d\]\]/'], ['fórmula', ''], $text);
        $text = (string) preg_replace([
            // Imágenes, archivos y videos, en su propio renglón
            '/^!\[((?:\\\\.|[^\\\\\]])*)\]\((?:imagen|dibujo):[^)]*\)$/mu', '/^\[\[(?:archivo|audio):[^|\]]*\|([^\]]*)\]\]$/mu', '/^\[\[(?:video|sitio):(https:[^\]\s]+)\]\]$/mu',
            // Lo que abre y cierra un aviso, unas columnas o un código, y la línea que separa los títulos de una tabla
            '/^(?::::(?: aviso(?: (?:informacion|correcto|atencion))?| columnas)?|\+\+\+|```|\|(?:-{3,}\|)+)[ \t]*$\n?/mu',
            '/^\| (.*) \|$/mu', '/^(?:#{1,2}|>)[ \t]+/mu', '/^>$/mu',
            '/(?<!\\\\)\[((?:\\\\.|[^\\\\\]])+)\]\((https:\/\/[^\s)]+)\)/u', '/(?<!\\\\)\[((?:\\\\.|[^\\\\\]])+)\]\(curso:'.self::UUID.'\)/u',
            '/\{([*_])(.+?)\1\}/u', '/(?<!\\\\)\*\*(?=\S)(.+?)(?<=\S)\*\*/u', '/(?<![\\\\\p{L}\p{N}_*])\*(?=[^\s*])(.+?)(?<=\S)\*(?![\p{L}\p{N}_*])/u', '/(?<!\\\\)`([^`\n]+)`/u', '/\{br\}/u',
            '/\\\\([\\\\`*_{}\[\]#>|:!+\-0-9])/u', '/\n{3,}/u',
        ], ['$1', '$1', '$1', '', '$1', '', '', '$1 ($2)', '$1', '$2', '$1', '$1', '$1', "\n", '$1', "\n\n"], str_replace(["\r\n", "\r"], "\n", $text));

        return trim($text);
    }

    /** Cuántas imágenes, archivos y audios lleva el texto. */
    public static function attachments(string $text): int
    {
        return (int) preg_match_all('/(?:\]\(imagen|\[\[(?:archivo|audio)):/', $text);
    }

    /** ¿El texto muestra este archivo? */
    public static function shows(string $text, string $fileId): bool
    {
        return preg_match('/(?:\]\(imagen|\[\[(?:archivo|audio)):'.preg_quote($fileId, '/').'\b/', $text) === 1;
    }
}
