<?php

declare(strict_types=1);

namespace App\Shared\Files;

use DOMDocument;
use DOMElement;
use DOMNode;
use DOMXPath;
use ZipArchive;

/**
 * Lee un Word (.docx) y lo separa en capítulos por sus títulos principales, con las marcas de texto de la plataforma.
 * Conserva títulos, negrita, cursiva, listas y tablas. Las imágenes no se traen: se cuentan para avisar.
 */
final class WordReader
{
    private const int MAX_OPENED_BYTES = 20 * 1024 * 1024;

    private const string W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

    private const string UNREADABLE = 'No se pudo leer el archivo. Ábrelo en Word y guárdalo de nuevo como .docx.';

    /**
     * @return array{chapters: list<array{title: string, body: string}>, images: int}
     *
     * @throws UnreadableFile
     */
    public static function chapters(string $path, string $first): array
    {
        $zip = new ZipArchive;
        if ($zip->open($path) !== true) {
            throw new UnreadableFile(self::UNREADABLE);
        }
        try {
            $document = self::part($zip, 'word/document.xml') ?? throw new UnreadableFile(self::UNREADABLE);
            $levels = self::headings(self::part($zip, 'word/styles.xml'));
            $ordered = self::orderedLists(self::part($zip, 'word/numbering.xml'));
        } finally {
            $zip->close();
        }
        $body = self::elements($document, '/w:document/w:body')[0] ?? throw new UnreadableFile(self::UNREADABLE);

        /** @var list<array{level: int, text: string, list: bool}> $blocks */
        $blocks = [];
        foreach ($body->childNodes as $node) {
            if (! $node instanceof DOMElement) {
                continue;
            }
            if ($node->localName === 'p') {
                $style = $document->evaluate('string(w:pPr/w:pStyle/@w:val)', $node);
                $list = $document->evaluate('string(w:pPr/w:numPr/w:numId/@w:val)', $node);
                $level = $levels[$style] ?? 0;
                $text = $level > 0 ? trim($node->textContent) : self::inline($document, $node);
                if (trim($text) !== '') {
                    $blocks[] = ['level' => $level, 'text' => $level > 0 ? self::escape($text) : ($list === '' || $list === '0' ? $text : (isset($ordered[$list]) ? '1. ' : '- ').$text), 'list' => $level === 0 && $list !== '' && $list !== '0'];
                }
            } elseif ($node->localName === 'tbl') {
                $table = self::table($document, $node);
                $table === '' || $blocks[] = ['level' => 0, 'text' => $table, 'list' => false];
            }
        }
        if ($blocks === []) {
            throw new UnreadableFile('Ese Word no tiene texto.');
        }

        // Los capítulos empiezan en el título más importante que use el documento
        $used = array_filter(array_column($blocks, 'level'));
        $top = $used === [] ? 0 : min($used);
        $chapters = [];
        $listing = false;
        foreach ($blocks as ['level' => $level, 'text' => $text, 'list' => $list]) {
            if ($level === $top && $top > 0) {
                $chapters[] = ['title' => mb_substr(stripslashes($text), 0, 160), 'body' => ''];
                $listing = false;

                continue;
            }
            if ($chapters === []) {
                $chapters[] = ['title' => $first, 'body' => ''];
            }
            $at = count($chapters) - 1;
            $mark = $level === 0 ? '' : ($level === $top + 1 ? '# ' : '## ');
            // Las filas de una lista van seguidas; lo demás, separado por una línea en blanco
            $chapters[$at]['body'] .= ($chapters[$at]['body'] === '' ? '' : ($list && $listing ? "\n" : "\n\n")).$mark.$text;
            $listing = $list;
        }

        return ['chapters' => $chapters, 'images' => count(self::elements($document, '//w:drawing | //w:pict'))];
    }

    /** Un .docx es un ZIP: se mira cuánto ocupa abierto, contando, antes de leerlo. */
    private static function part(ZipArchive $zip, string $name): ?DOMXPath
    {
        $stream = $zip->getStream($name);
        if ($stream === false) {
            return null;
        }
        $xml = '';
        while (! feof($stream)) {
            $xml .= (string) fread($stream, 65536);
            if (strlen($xml) > self::MAX_OPENED_BYTES) {
                throw new UnreadableFile('Ese Word es demasiado grande. Divídelo en partes.');
            }
        }
        fclose($stream);
        $dom = new DOMDocument;
        // Un Word no lleva DOCTYPE: con uno se podrían pedir archivos del servidor
        if (stripos($xml, '<!DOCTYPE') !== false || ! @$dom->loadXML($xml, LIBXML_NONET | LIBXML_COMPACT)) {
            throw new UnreadableFile(self::UNREADABLE);
        }
        $path = new DOMXPath($dom);
        $path->registerNamespace('w', self::W);

        return $path;
    }

    /** @return array<string, int> el nivel de cada estilo de título. Su nombre cambia con el idioma de Word */
    private static function headings(?DOMXPath $styles): array
    {
        $levels = [];
        if ($styles === null) {
            return $levels;
        }
        foreach (self::elements($styles, '//w:style[@w:type="paragraph"]') as $style) {
            $id = $style->getAttributeNS(self::W, 'styleId');
            $name = $styles->evaluate('string(w:name/@w:val)', $style);
            $outline = $styles->evaluate('string(w:pPr/w:outlineLvl/@w:val)', $style);
            if (preg_match('/^heading ([1-6])$/i', (string) $name, $m) === 1) {
                $levels[$id] = (int) $m[1];
            } elseif (is_string($outline) && $outline !== '' && $outline < '6') {
                $levels[$id] = (int) $outline + 1;
            }
        }

        return $levels;
    }

    /** @return array<string, true> las listas con números */
    private static function orderedLists(?DOMXPath $numbering): array
    {
        $ordered = [];
        if ($numbering === null) {
            return $ordered;
        }
        foreach (self::elements($numbering, '//w:num') as $num) {
            $abstract = $numbering->evaluate('string(w:abstractNumId/@w:val)', $num);
            $format = $numbering->evaluate("string(//w:abstractNum[@w:abstractNumId='".preg_replace('/\D/', '', (string) $abstract)."']/w:lvl[1]/w:numFmt/@w:val)");
            if ($format !== '' && $format !== 'bullet' && $format !== 'none') {
                $ordered[$num->getAttributeNS(self::W, 'numId')] = true;
            }
        }

        return $ordered;
    }

    private static function inline(DOMXPath $document, DOMNode $paragraph): string
    {
        $runs = [];
        foreach (self::elements($document, './/w:r[not(ancestor::w:del)]', $paragraph) as $run) {
            $on = fn (string $mark): bool => (bool) $document->evaluate("boolean(w:rPr/w:{$mark}[not(@w:val) or (@w:val!='0' and @w:val!='false')])", $run);
            $text = '';
            foreach ($run->childNodes as $part) {
                $text .= match ($part->localName) {
                    't' => $part->textContent,
                    'tab' => ' ',
                    'br' => ' ',
                    default => '',
                };
            }
            $style = ($on('b') ? 'b' : '').($on('i') ? 'i' : '');
            $last = array_key_last($runs);
            if ($last !== null && $runs[$last][0] === $style) {
                $runs[$last][1] .= $text;
            } elseif ($text !== '') {
                $runs[] = [$style, $text];
            }
        }
        $line = '';
        foreach ($runs as [$style, $text]) {
            $mark = ['b' => '**', 'i' => '*', 'bi' => '***'][$style] ?? '';
            // La marca va pegada a la palabra: los espacios quedan fuera
            preg_match('/^(\s*)(.*?)(\s*)$/su', $text, $m);
            $line .= ($m[2] ?? '') === '' ? $text : $m[1].$mark.self::escape($m[2]).$mark.$m[3];
        }

        return trim((string) preg_replace('/[ \t\r\n]+/u', ' ', $line));
    }

    private static function table(DOMXPath $document, DOMNode $table): string
    {
        $rows = [];
        foreach (self::elements($document, 'w:tr', $table) as $tr) {
            $cells = [];
            foreach (self::elements($document, 'w:tc', $tr) as $td) {
                $parts = [];
                foreach (self::elements($document, './/w:p', $td) as $p) {
                    $parts[] = self::inline($document, $p);
                }
                $cells[] = trim(implode(' ', $parts));
            }
            $rows[] = $cells;
        }
        $wide = max([0, ...array_map(count(...), $rows)]);
        if ($wide === 0) {
            return '';
        }
        $lines = array_map(fn (array $r): string => '| '.implode(' | ', array_pad($r, $wide, '')).' |', $rows);
        array_splice($lines, 1, 0, ['|'.str_repeat('---|', $wide)]);

        return implode("\n", $lines);
    }

    /** @return list<DOMElement> */
    private static function elements(DOMXPath $path, string $query, ?DOMNode $from = null): array
    {
        $found = [];
        foreach ($path->query($query, $from) ?: [] as $node) {
            if ($node instanceof DOMElement) {
                $found[] = $node;
            }
        }

        return $found;
    }

    /** Los signos que serían marcas se escriben tal cual. */
    private static function escape(string $text): string
    {
        return (string) preg_replace(['/([\\\\`*_{}\[\]|])/u', '/^([#>+\-]|\d+(?=\.\s))/u'], ['\\\\$1', '\\\\$1'], $text);
    }
}
