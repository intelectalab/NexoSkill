<?php

declare(strict_types=1);

namespace App\Shared\Text;

use Closure;

/**
 * El cuerpo de un correo: del texto con marcas, solo lo que se ve igual en cualquier programa. Negrita, cursiva, listas, enlaces e
 * imágenes. Lo demás queda como texto. Nada de lo escrito llega como HTML.
 */
final class MailText
{
    /** Con «s-», la subió el equipo de NexoSkill. */
    private const string IMAGE = '/^!\[((?:\\\\.|[^\\\\\]])*)\]\(imagen:(?:s-)?([0-9a-f-]{36})[^)]*\)$/u';

    /** Un dato que entra en el texto, como el nombre de un curso: sus signos no son marcas. */
    public static function literal(string $value): string
    {
        return (string) preg_replace('/[\\\\`*_{}\[\]]/', '\\\\$0', $value);
    }

    /** @return list<string> las imágenes que lleva */
    public static function images(string $text): array
    {
        preg_match_all('/\]\(imagen:(?:s-)?([0-9a-f-]{36})/', $text, $found);

        return array_values(array_unique($found[1]));
    }

    /** @param Closure(string): string $image la dirección completa de una imagen */
    public static function html(string $text, string $color, Closure $image): string
    {
        $out = '';
        foreach (preg_split('/\n{2,}/', trim(str_replace(["\r\n", "\r"], "\n", $text))) ?: [] as $block) {
            $lines = explode("\n", $block);
            if (preg_match(self::IMAGE, trim($block), $m) === 1) {
                $out .= '<p style="margin:0 0 16px"><img src="'.e($image($m[2])).'" alt="'.e(self::plain($m[1])).'" width="424" style="display:block;width:100%;max-width:424px;height:auto;border:0;border-radius:8px"></p>';
            } elseif (self::all('/^\s*[-*]\s+/', $lines)) {
                $out .= self::items('ul', $lines, '/^\s*[-*]\s+/', $color);
            } elseif (self::all('/^\s*\d+[.)]\s+/', $lines)) {
                $out .= self::items('ol', $lines, '/^\s*\d+[.)]\s+/', $color);
            } else {
                $out .= '<p style="margin:0 0 16px">'.implode('<br>', array_map(fn (string $l): string => self::line($l, $color), $lines)).'</p>';
            }
        }

        return $out;
    }

    /** @param list<string> $lines */
    private static function all(string $mark, array $lines): bool
    {
        return array_filter($lines, fn (string $l): bool => preg_match($mark, $l) !== 1) === [];
    }

    /** @param list<string> $lines */
    private static function items(string $tag, array $lines, string $mark, string $color): string
    {
        $items = array_map(fn (string $l): string => '<li style="margin:0 0 6px">'.self::line((string) preg_replace($mark, '', $l), $color).'</li>', $lines);

        return "<$tag style=\"margin:0 0 16px;padding:0 0 0 24px\">".implode('', $items)."</$tag>";
    }

    private static function line(string $text, string $color): string
    {
        // Lo escrito tal cual se aparta primero: «\*» no abre una negrita
        $kept = [];
        $text = (string) preg_replace_callback('/\\\\([\\\\`*_{}\[\]#>|:!+\-0-9])/u', function (array $m) use (&$kept): string {
            $kept[] = $m[1];

            return "\u{E000}".(count($kept) - 1)."\u{E001}";
        }, str_replace(["\u{E000}", "\u{E001}"], '', $text));
        $link = '<a href="$2" style="color:'.$color.'">$1</a>';
        $html = (string) preg_replace([
            '/\[([^\]]+)\]\((https:\/\/[^\s)&"]*(?:&amp;[^\s)&"]*)*)\)/u', '/\*\*(?=\S)(.+?)(?<=\S)\*\*/u', '/\{\*(.+?)\*\}/u', '/\{_(.+?)_\}/u',
            '/(?<![\p{L}\p{N}_*])\*(?=[^\s*])(.+?)(?<=\S)\*(?![\p{L}\p{N}_*])/u', '/\{br\}/',
        ], [$link, '<strong>$1</strong>', '<em>$1</em>', '<u>$1</u>', '<em>$1</em>', '<br>'], e($text));

        return (string) preg_replace_callback('/\x{E000}(\d+)\x{E001}/u', fn (array $m): string => e($kept[(int) $m[1]]), $html);
    }

    private static function plain(string $text): string
    {
        return (string) preg_replace('/\\\\(.)/u', '$1', $text);
    }
}
