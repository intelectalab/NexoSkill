<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\FormulaText;
use Illuminate\Support\Str;

/**
 * Pasa el HTML de una pregunta de Moodle a como se escribe aquí, y anota lo que se conservó y lo que no llega.
 * Se usa una por pregunta.
 */
final class MoodleText
{
    private const int MAX_PICTURES = 4;

    private const int MAX_ROWS = 20;

    private const int MAX_COLUMNS = 8;

    /** Lo que no debe tocar la limpieza se cambia por estas marcas y se devuelve al final. */
    private const string OPEN = "\u{E000}";

    private const string CLOSE = "\u{E001}";

    /** @var list<string> */
    public array $notes = [];

    /** @var list<string> */
    public array $kept = [];

    /** @var array<string, array{name: string, bytes: string, alt: string}> por su huella: la misma no entra dos veces */
    private array $pictures = [];

    /** @return list<array{name: string, bytes: string, alt: string}> */
    public function pictures(): array
    {
        return array_values($this->pictures);
    }

    /**
     * El enunciado, con el lugar de sus imágenes marcado: [[figura 1]].
     *
     * @param  array<string, string>  $files  los que venían con él, en base64
     */
    public function stem(string $html, array $files, bool $rich = true): string
    {
        $people = false;
        $text = PeopleList::without($this->clean($html, $rich, $files), $people);
        if ($people) {
            $this->notes[] = PeopleList::NOTE;
        }

        return trim((string) preg_replace('/\n{3,}/', "\n\n", $text));
    }

    /** Una opción, una explicación u otro texto. Aquí no van imágenes. */
    public function read(string $html, bool $rich = false): string
    {
        return $this->clean($html, $rich, null);
    }

    public static function unmarked(string $text): string
    {
        return trim((string) preg_replace('/\s*\[\[figura \d\]\]\s*/', "\n\n", $text));
    }

    /** Como venía, sin etiquetas. */
    public static function raw(string $html): string
    {
        $text = (string) preg_replace(['/\s+/u', '~<br\s*/?>~i', '~</(p|div|li|tr|h\d)>~i', '~</t[dh]>~i'], [' ', "\n", "\n", ' '], $html);

        return trim((string) preg_replace(['/[ \t\x{00A0}]+/u', '/ *\n\s*/u'], [' ', "\n"], html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
    }

    /** @param array<string, string>|null $files null: en este lugar no se admiten imágenes */
    private function clean(string $html, bool $rich, ?array $files): string
    {
        $html = str_replace([self::OPEN, self::CLOSE], '', $html);
        $saved = [];
        $keep = function (string $text) use (&$saved): string {
            $saved[] = $text;

            return self::OPEN.(count($saved) - 1).self::CLOSE;
        };

        $html = (string) preg_replace('/<(script|style)\b.*?<\/\1>|<!--.*?-->/is', '', $html);
        if ($rich) {
            $html = (string) preg_replace_callback('~<table\b[^>]*>((?:(?!<table\b).)*?)</table>~is', fn (array $m): string => ($table = $this->table($m[1])) === null ? $m[0] : $keep("\n\n$table\n\n"), $html);
        }
        $html = $this->formulas($html, $keep);
        if ($files !== null) {
            $html = (string) preg_replace_callback('~<img\b[^>]*>~i', function (array $m) use ($files, $keep): string {
                $mark = $this->picture($m[0], $files);

                return $mark === null ? '' : $keep("\n\n$mark\n\n");
            }, $html);
        }
        $this->warn($html);

        // Lo que aquí daría formato, y en Moodle era solo un signo
        $html = str_replace('`', '’', $html);
        $html = (string) preg_replace(['/(?<=[\w)])\s*\*\s*(?=[\w(])/u', '/\*/'], [' × ', '∗'], $html);
        $html = (string) preg_replace_callback('~<(sup|sub)\b[^>]*>(.*?)</\1>~is', fn (array $m): string => self::raised(strip_tags($m[2]), strtolower($m[1]) === 'sup'), $html);
        if ($rich) {
            $html = (string) preg_replace_callback('~<(b|strong|u)\b[^>]*>(.*?)</\1>~is', fn (array $m): string => trim(strip_tags($m[2])) === '' ? $m[2] : '**'.trim(strip_tags($m[2])).'**', $html);
        }
        if (preg_match('/<(p|br|div|li|span|td|h\d)\b/i', $html) === 1) {
            $html = (string) preg_replace('/\s+/u', ' ', $html);
        }
        $html = (string) preg_replace(['~<li\b[^>]*>~i', '~<br\s*/?>~i', '~</(p|div|h\d|ul|ol|table)>~i', '~</(li|tr)>~i', '~</t[dh]>~i'], ['- ', "\n", "\n\n", "\n", ' · '], $html);
        $text = html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = (string) preg_replace(['/[ \t\x{00A0}]+/u', '/ *\n */'], [' ', "\n"], $text);
        $text = (string) preg_replace_callback('/'.self::OPEN.'(\d+)'.self::CLOSE.'/u', fn (array $m): string => $saved[(int) $m[1]] ?? '', $text);

        return trim((string) preg_replace(['/ *\n */', '/\n{3,}/'], ["\n", "\n\n"], $text));
    }

    /** @param \Closure(string): string $keep */
    private function formulas(string $html, \Closure $keep): string
    {
        // Las de Wiris y MathML no se pueden leer: queda su lugar y se avisa
        $html = (string) preg_replace_callback('~<math\b.*?</math>|«math.*?«/math»~isu', function () use ($keep): string {
            $this->notes[] = 'Trae una fórmula de Wiris o MathML, que no se puede traer. Escríbela de nuevo donde dice (fórmula).';

            return $keep('(fórmula)');
        }, $html);

        return (string) preg_replace_callback('/\\\\\((.+?)\\\\\)|\\\\\[(.+?)\\\\\]|\$\$(.+?)\$\$/s', function (array $m) use ($keep): string {
            $latex = $m[count($m) - 1] ?? '';
            $latex = html_entity_decode(strip_tags((string) preg_replace('~<br\s*/?>|</p>~i', ' ', $latex)), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            if (str_contains($latex, "\1")) {
                throw new NotConverted('Tiene un espacio para completar dentro de una fórmula.');
            }
            $this->kept[] = 'FORMULA';

            return $keep(FormulaText::normal('\\('.str_replace("\u{00A0}", ' ', $latex).'\\)'));
        }, $html);
    }

    /** Una tabla simple, en filas «| a | b |». Null si no se puede. */
    private function table(string $inside): ?string
    {
        if (preg_match('/\b(?:col|row)span\s*=\s*["\']?\s*(?!1\b)\d/i', $inside) === 1) {
            return null;
        }
        preg_match_all('~<tr\b[^>]*>(.*?)(?=</tr>|<tr\b|$)~is', $inside, $rows);
        $lines = [];
        $header = false;
        foreach ($rows[1] as $i => $row) {
            preg_match_all('~<(t[dh])\b[^>]*>(.*?)(?=</t[dh]>|<t[dh]\b|$)~is', $row, $cells);
            if ($cells[2] === []) {
                continue;
            }
            if (count($cells[2]) > self::MAX_COLUMNS || count($lines) === self::MAX_ROWS) {
                return null;
            }
            $header = $header || ($i === 0 && array_all($cells[1], fn (string $tag): bool => strtolower($tag) === 'th'));
            $lines[] = array_map(fn (string $cell): string => FormulaText::outside(Str::squish($this->read($cell, true)), fn (string $t): string => str_replace('|', '\|', $t)), $cells[2]);
        }
        if ($lines === [] || (count($lines) === 1 && count($lines[0]) === 1)) {
            return null;
        }
        if (PeopleList::titles(...$lines[0])) {
            $this->notes[] = PeopleList::NOTE;
            throw new NotConverted('Trae una lista de alumnos con sus notas: no se guardó. Quítala en Moodle y expórtala otra vez.');
        }
        $this->kept[] = 'TABLE';
        $width = max(array_map(count(...), $lines));
        $out = array_map(fn (array $cells): string => '| '.implode(' | ', array_pad($cells, $width, '')).' |', $lines);
        if ($header) {
            array_splice($out, 1, 0, '|'.str_repeat('---|', $width));
        }
        $caption = preg_match('~<caption\b[^>]*>(.*?)</caption>~is', $inside, $m) === 1 ? $this->read($m[1], true) : '';

        return ($caption === '' ? '' : "$caption\n\n").implode("\n", $out);
    }

    /**
     * @param  array<string, string>  $files
     * @return string|null su marca en el texto, o null si no se puede traer
     */
    private function picture(string $tag, array $files): ?string
    {
        $attribute = fn (string $name): string => preg_match('/\b'.$name.'\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $tag, $m) === 1 ? html_entity_decode($m[count($m) - 1], ENT_QUOTES | ENT_HTML5, 'UTF-8') : '';
        $source = $attribute('src');
        if (preg_match('~^@@PLUGINFILE@@/([^?]+)~', $source, $m) !== 1) {
            $this->notes[] = 'Lleva una imagen que no venía dentro del archivo, y no se trae. Agrégala a la pregunta.';

            return null;
        }
        $name = basename(rawurldecode($m[1]));
        $bytes = base64_decode((string) preg_replace('/\s+/', '', $files[$name] ?? ''), true);
        $size = $bytes === false || $bytes === '' ? false : @getimagesizefromstring($bytes);
        if ($bytes === false || $size === false || ! in_array($size[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true) || $size[0] * $size[1] > 25_000_000) {
            $this->notes[] = "No se trajo la imagen «{$name}»: tiene que ser JPG, PNG o WebP y poder abrirse. Agrégala a la pregunta.";

            return null;
        }
        $print = hash('sha256', $bytes);
        if (! isset($this->pictures[$print])) {
            if (count($this->pictures) === self::MAX_PICTURES) {
                $this->notes[] = 'Tenía más de 4 imágenes. Se trajeron las primeras.';

                return null;
            }
            $this->pictures[$print] = ['name' => $name, 'bytes' => $bytes, 'alt' => Str::limit(Str::squish($attribute('alt')), 300, '')];
            $this->kept[] = 'IMAGE';
        }

        return '[[figura '.(1 + (int) array_search($print, array_keys($this->pictures), true)).']]';
    }

    private function warn(string $html): void
    {
        $checks = [
            '/<img\b/i' => 'Una opción, un mensaje o la retroalimentación lleva una imagen, que todavía no se trae ahí.',
            '/@@PLUGINFILE@@/i' => 'Enlazaba un archivo, que no se trae. Agrégalo o cambia la pregunta.',
            '/<(audio|video|iframe|object|embed)\b/i' => 'Lleva un audio o un video, que no se trae.',
            '/<table\b/i' => 'Lleva una tabla con celdas unidas o muy grande, que llega como texto corrido.',
        ];
        foreach ($checks as $pattern => $note) {
            if (preg_match($pattern, $html) === 1) {
                $this->notes[] = $note;
            }
        }
    }

    /** x<sup>2</sup> → x². Lo que no tiene su signo queda como x^(n+1). */
    private static function raised(string $text, bool $up): string
    {
        $signs = $up
            ? ['0' => '⁰', '1' => '¹', '2' => '²', '3' => '³', '4' => '⁴', '5' => '⁵', '6' => '⁶', '7' => '⁷', '8' => '⁸', '9' => '⁹', '+' => '⁺', '-' => '⁻', '−' => '⁻', 'n' => 'ⁿ']
            : ['0' => '₀', '1' => '₁', '2' => '₂', '3' => '₃', '4' => '₄', '5' => '₅', '6' => '₆', '7' => '₇', '8' => '₈', '9' => '₉', '+' => '₊', '-' => '₋', '−' => '₋'];
        $text = trim(html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $letters = mb_str_split($text);

        return array_all($letters, fn (string $l): bool => isset($signs[$l])) ? strtr($text, $signs) : ($up ? '^' : '_').(count($letters) > 1 ? "($text)" : $text);
    }
}
