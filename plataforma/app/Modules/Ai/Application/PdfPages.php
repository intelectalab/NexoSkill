<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Cuántas páginas trae un PDF, sin abrirlo del todo: cada página cuesta. */
final class PdfPages
{
    private const string PAGE = '#/Type\s*/Page(?![A-Za-z])#';

    /** Lo más que se descomprime de cada parte: una pequeña podría ocupar mucho al abrirse. */
    private const int OPENED = 4_000_000;

    private const int PARTS = 2000;

    /** Cero si no se pudo saber: tiene clave, o no es un PDF. */
    public static function count(string $pdf): int
    {
        if (! str_contains(substr($pdf, 0, 1024), '%PDF-') || preg_match('#/Encrypt\s+\d+\s+\d+\s+R#', $pdf) === 1) {
            return 0;
        }
        $pages = (int) preg_match_all(self::PAGE, $pdf);
        // Los PDF de ahora guardan sus páginas en partes comprimidas
        $next = 0;
        for ($i = 0; $i < self::PARTS; $i++) {
            $at = strpos($pdf, '/ObjStm', $next);
            if ($at === false) {
                break;
            }
            $from = strpos($pdf, 'stream', $at);
            $to = $from === false ? false : strpos($pdf, 'endstream', $from);
            if ($from === false || $to === false) {
                break;
            }
            $opened = @gzuncompress(ltrim(substr($pdf, $from + 6, $to - $from - 6), "\r\n"), self::OPENED);
            $pages += $opened === false ? 0 : (int) preg_match_all(self::PAGE, $opened);
            $next = $to;
        }

        return $pages;
    }
}
