<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Files\UnreadableFile;
use DOMDocument;
use DOMElement;
use Illuminate\Support\Str;

/**
 * Lee un banco exportado desde Moodle con «Formato Moodle XML». Lo que no tiene equivalente aquí sale en el
 * informe con su motivo: nada se omite en silencio.
 */
final class MoodleXml
{
    /** Los que existen en Moodle y no se traen, con su nombre en Moodle. */
    private const array UNSUPPORTED = [
        'calculated' => 'Calculada', 'calculatedsimple' => 'Calculada simple', 'calculatedmulti' => 'Calculada de opción múltiple',
        'randomsamatch' => 'Emparejamiento aleatorio', 'ddimageortext' => 'Arrastrar sobre una imagen', 'ddmarker' => 'Arrastrar marcadores',
        'description' => 'Descripción, que es solo un texto', 'random' => 'Aleatoria',
    ];

    private const string FORMULA_NOTE = 'Trae una fórmula escrita para Moodle. Escríbela de nuevo entre comillas invertidas, como `x^2 + 1`.';

    /** @var list<string> */
    private array $notes = [];

    /**
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function read(string $path): array
    {
        $document = new DOMDocument;
        $before = libxml_use_internal_errors(true);
        // Sin red y sin reemplazar entidades: un archivo no puede traer otro
        $loaded = $document->load($path, LIBXML_NONET | LIBXML_COMPACT);
        libxml_clear_errors();
        libxml_use_internal_errors($before);

        if (! $loaded || $document->documentElement?->nodeName !== 'quiz') {
            throw new UnreadableFile('No es un banco de Moodle. Expórtalo desde Moodle con «Formato Moodle XML» y súbelo sin cambiarlo.');
        }
        if ($document->doctype !== null) {
            throw new UnreadableFile('Este archivo trae instrucciones que Moodle no pone, y por seguridad no se abre. Expórtalo de nuevo desde Moodle.');
        }

        $found = [];
        [$unit, $topic, $number] = ['', '', 0];
        foreach ($document->documentElement->childNodes as $node) {
            if (! $node instanceof DOMElement || $node->nodeName !== 'question') {
                continue;
            }
            if ($node->getAttribute('type') === 'category') {
                [$unit, $topic] = self::category(self::inner($node, 'category'));

                continue;
            }
            $found[] = (new self)->found(++$number, $node, $topic, $unit);
            if ($number > ImportQuestions::MAX) {
                break;
            }
        }

        return $found;
    }

    /**
     * «$course$/top/Matemática/Geometría» → la materia y el tema.
     *
     * @return array{string, string}
     */
    private static function category(string $path): array
    {
        // Una barra dentro de un nombre viene doble
        $parts = array_map(fn (string $p): string => Str::squish(str_replace("\0", '/', $p)), explode('/', str_replace('//', "\0", $path)));
        $parts = array_values(array_filter($parts, fn (string $p): bool => $p !== '' && $p !== 'top' && preg_match('/^\$.*\$$/', $p) !== 1));

        return [Str::limit($parts[count($parts) - 2] ?? '', 150, ''), Str::limit($parts[count($parts) - 1] ?? '', 150, '')];
    }

    private function found(int $number, DOMElement $q, string $topic, string $unit): Found
    {
        $name = Str::limit(Str::squish($this->plain(self::inner($q, 'name'))), 80);
        $this->notes = [];
        try {
            $data = $this->data($q);

            return new Found($number, $name, $topic, $unit, null, $data, array_values(array_unique($this->notes)));
        } catch (NotConverted $e) {
            return new Found($number, $name, $topic, $unit, error: $e->getMessage());
        }
    }

    /** @return array{kind: string, stem: string, hint: string, explanation: string, content: array<string, mixed>} */
    private function data(DOMElement $q): array
    {
        $type = $q->getAttribute('type');
        $stem = $this->text($q, 'questiontext', rich: true);
        [$kind, $stem, $content, $correct] = match ($type) {
            'multichoice' => $this->choice($q, $stem),
            'truefalse' => $this->trueFalse($q, $this->text($q, 'questiontext')),
            'numerical' => $this->number($q, $stem),
            'shortanswer' => $this->shortAnswer($q, $stem),
            'matching', 'ddmatch' => $this->matching($q, $stem),
            'essay' => $this->essay($q, $stem),
            'ddwtos' => $this->gaps($q, 'dragbox'),
            'gapselect' => $this->gaps($q, 'selectoption'),
            'multianswer', 'cloze' => $this->cloze($q),
            default => throw new NotConverted('No se trae este tipo: '.(self::UNSUPPORTED[$type] ?? "«{$type}»").'.'),
        };
        // Los archivos de cada texto van dentro de él, con «file»
        if ($q->getElementsByTagName('file')->length > 0) {
            $this->notes[] = 'Lleva una imagen o un archivo, que no se trae. Agrégalo o cambia la pregunta.';
        }

        $explanation = $this->text($q, 'generalfeedback', rich: true);
        if ($explanation === '') {
            $explanation = $correct;
            $this->notes[] = 'No traía explicación. Escribe por qué es esa la respuesta.';
        }

        return ['kind' => $kind, 'stem' => $stem, 'hint' => $this->text($q, 'hint', rich: true), 'explanation' => $explanation, 'content' => $content];
    }

    /** @return array{string, string, array<string, mixed>, string} */
    private function choice(DOMElement $q, string $stem): array
    {
        $one = self::inner($q, 'single') !== 'false';
        $options = [];
        foreach (self::children($q, 'answer') as $answer) {
            $fraction = (float) $answer->getAttribute('fraction');
            if ($one && $fraction > 0 && $fraction < 100) {
                $this->notes[] = 'Una opción daba parte del puntaje. Aquí cuenta solo la correcta.';
            }
            $options[] = ['text' => $this->text($answer), 'correct' => $one ? $fraction >= 100 : $fraction > 0, 'feedback' => $this->text($answer, 'feedback')];
        }
        $correct = array_column(array_filter($options, fn (array $o): bool => $o['correct']), 'text');

        return [$one ? 'single' : 'multi', $stem, ['options' => $options], 'La respuesta correcta es: '.implode('; ', $correct).'.'];
    }

    /** @return array{string, string, array<string, mixed>, string} */
    private function trueFalse(DOMElement $q, string $stem): array
    {
        $value = null;
        $feedback = '';
        foreach (self::children($q, 'answer') as $answer) {
            if ((float) $answer->getAttribute('fraction') > 0) {
                $value = mb_strtolower($this->text($answer)) === 'true';
            } else {
                $feedback = $this->text($answer, 'feedback');
            }
        }
        if ($value === null) {
            throw new NotConverted('No dice cuál es la respuesta correcta.');
        }

        return ['tf', '¿Verdadero o falso?', ['statements' => [['text' => $stem, 'value' => $value, 'feedback' => $feedback]]], $value ? 'Es verdadero.' : 'Es falso.'];
    }

    /** @return array{string, string, array<string, mixed>, string} */
    private function number(DOMElement $q, string $stem): array
    {
        $right = array_values(array_filter(self::children($q, 'answer'), fn (DOMElement $a): bool => (float) $a->getAttribute('fraction') >= 100));
        if (count($right) > 1 || count(self::children($q, 'answer')) > count($right)) {
            $this->notes[] = 'Tenía más de un número con puntaje. Se trajo el primero correcto.';
        }
        if ($q->getElementsByTagName('unit')->length > 0) {
            $this->notes[] = 'Pedía la unidad, que no se trae. Dila en la pregunta.';
        }
        $value = $right === [] ? '' : $this->text($right[0]);

        return ['numeric', $stem, ['value' => $value, 'tolerance' => $right === [] ? '' : self::inner($right[0], 'tolerance')], "La respuesta correcta es: $value."];
    }

    /** @return array{string, string, array<string, mixed>, string} */
    private function shortAnswer(DOMElement $q, string $stem): array
    {
        $accepted = [];
        foreach (self::children($q, 'answer') as $answer) {
            $text = $this->text($answer, plainText: true);
            if ((float) $answer->getAttribute('fraction') < 100) {
                if ((float) $answer->getAttribute('fraction') > 0) {
                    $this->notes[] = 'Una respuesta daba parte del puntaje y no se trajo.';
                }

                continue;
            }
            // En Moodle, * vale por cualquier texto
            if (preg_match('/(?<!\\\\)\*/', $text) === 1) {
                $this->notes[] = 'Una respuesta usaba «*» para aceptar cualquier texto. Escribe todas las que valen.';
                $text = Str::squish((string) preg_replace('/(?<!\\\\)\*/', '', $text));
            }
            $text = str_replace('\*', '*', $text);
            if ($text !== '') {
                $accepted[] = $text;
            }
        }

        return ['short_text', $stem, ['accepted' => array_values(array_unique($accepted)), 'case_sensitive' => self::inner($q, 'usecase') === '1'], 'La respuesta correcta es: '.($accepted[0] ?? '').'.'];
    }

    /** @return array{string, string, array<string, mixed>, string} */
    private function matching(DOMElement $q, string $stem): array
    {
        $pairs = $extras = [];
        foreach (self::children($q, 'subquestion') as $row) {
            $left = $this->text($row);
            $right = $this->text($row, 'answer');
            if ($left !== '') {
                $pairs[] = ['left' => $left, 'right' => $right];
            } elseif ($right !== '') {
                $extras[] = $right;
            }
        }
        $extras = array_values(array_diff(array_unique($extras), array_column($pairs, 'right')));

        return ['match', $stem, ['pairs' => $pairs, 'extras' => $extras], implode('; ', array_map(fn (array $p): string => "{$p['left']}: {$p['right']}", $pairs)).'.'];
    }

    /** @return array{string, string, array<string, mixed>, string} */
    private function essay(DOMElement $q, string $stem): array
    {
        $this->notes[] = 'Escribe con qué criterios la vas a calificar.';
        $words = fn (string $tag): ?int => ($n = (int) self::inner($q, $tag)) > 0 ? $n : null;

        return ['essay', $stem, [
            'min_words' => $words('minwordlimit'), 'max_words' => $words('maxwordlimit'),
            'criteria' => [['text' => 'Responde lo que se pide', 'points' => max(1, min(20, (int) round((float) self::inner($q, 'defaultgrade'))))]],
            'model_answer' => $this->text($q, 'graderinfo', rich: true),
        ], 'La califica tu docente.'];
    }

    /**
     * «El [[1]] tiene [[2]]», con las palabras aparte.
     *
     * @return array{string, string, array<string, mixed>, string}
     */
    private function gaps(DOMElement $q, string $tag): array
    {
        $words = array_map(fn (DOMElement $box): string => $this->text($box), self::children($q, $tag));
        $used = [];
        $text = $this->text($q, 'questiontext', swap: function (string $text) use ($words, &$used): string {
            return (string) preg_replace_callback('/\[\[(\d+)\]\]/', function (array $m) use ($words, &$used): string {
                $word = $words[(int) $m[1] - 1] ?? throw new NotConverted('A un espacio le falta su palabra.');
                $used[] = $word;

                return "\1$word\2";
            }, $text);
        });

        return $this->filled($text, $used, $words);
    }

    /**
     * «La capital es {1:SHORTANSWER:=Lima~Cusco}».
     *
     * @return array{string, string, array<string, mixed>, string}
     */
    private function cloze(DOMElement $q): array
    {
        $used = $words = [];
        $text = $this->text($q, 'questiontext', swap: function (string $text) use (&$used, &$words): string {
            return (string) preg_replace_callback('/\{\d*:([A-Z_]+):((?:\\\\.|[^}\\\\])*)\}/s', function (array $m) use (&$used, &$words): string {
                $right = null;
                foreach (preg_split('/(?<!\\\\)~/', $m[2]) ?: [] as $choice) {
                    $isRight = preg_match('/^(=|%100%)/', $choice) === 1;
                    $choice = (string) preg_replace(['/^(=|%-?[\d.]+%)/', '/(?<!\\\\)#.*$/s'], '', $choice);
                    if (str_starts_with($m[1], 'N')) {
                        $choice = explode(':', $choice)[0];
                    }
                    $choice = Str::squish((string) preg_replace('/\\\\(.)/s', '$1', $choice));
                    if ($choice === '' || $choice === '*') {
                        continue;
                    }
                    $words[] = $choice;
                    $right ??= $isRight ? $choice : null;
                }
                $used[] = $right ?? throw new NotConverted('A un espacio le falta su respuesta correcta.');

                return "\1$right\2";
            }, $text);
        });

        return $this->filled($text, $used, $words);
    }

    /**
     * @param  list<string>  $used
     * @param  list<string>  $words
     * @return array{string, string, array<string, mixed>, string}
     */
    private function filled(string $text, array $used, array $words): array
    {
        if ($used === []) {
            throw new NotConverted('No tiene espacios para completar.');
        }
        $extras = array_values(array_unique(array_filter(array_diff($words, $used), fn (string $w): bool => $w !== '')));
        if (count($extras) > 6) {
            $this->notes[] = 'Tenía más de 6 palabras que sobran. Se trajeron las primeras.';
        }
        $this->notes[] = 'Aquí los espacios se completan con palabras de una sola lista. Revisa que cada una tenga un solo lugar.';
        $text = strtr($text, ['[' => '(', ']' => ')', "\1" => '[', "\2" => ']']);

        return ['drag_words', 'Completa el texto.', ['text' => $text, 'distractors' => array_slice($extras, 0, 6)], strtr($text, ['[' => '', ']' => ''])];
    }

    /**
     * El texto de un elemento, como se escribe aquí.
     *
     * @param  bool  $rich  si ese lugar muestra negritas
     * @param  bool  $plainText  si es una respuesta que se compara letra por letra
     * @param  (\Closure(string): string)|null  $swap  un cambio sobre el texto original
     */
    private function text(DOMElement $parent, ?string $child = null, bool $rich = false, bool $plainText = false, ?\Closure $swap = null): string
    {
        $holder = $child === null ? $parent : (self::children($parent, $child)[0] ?? null);
        if ($holder === null) {
            return '';
        }
        $inside = self::children($holder, 'text')[0] ?? null;
        $text = $inside === null ? '' : $inside->textContent;
        if ($swap !== null) {
            $text = $swap($text);
        }
        if ($plainText) {
            return Str::squish(html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        }

        return $this->plain($text, $rich);
    }

    /** De HTML a texto, sin perder párrafos, listas ni potencias. */
    private function plain(string $html, bool $rich = false): string
    {
        $checks = [
            '/<img\b|@@PLUGINFILE@@/i' => 'Lleva una imagen o un archivo, que no se trae. Agrégalo o cambia la pregunta.',
            '/<(audio|video|iframe|object|embed)\b/i' => 'Lleva un audio o un video, que no se trae.',
            '/<table\b/i' => 'Lleva una tabla, que llega como texto corrido.',
            '/<math\b|\\\\\(|\\\\\[|\$\$/i' => self::FORMULA_NOTE,
        ];
        foreach ($checks as $pattern => $note) {
            if (preg_match($pattern, $html) === 1) {
                $this->notes[] = $note;
            }
        }
        $html = (string) preg_replace('/<(script|style)\b.*?<\/\1>|<!--.*?-->/is', '', $html);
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
        $text = (string) preg_replace(['/[ \t\x{00A0}]+/u', '/ *\n */', '/\n{3,}/'], [' ', "\n", "\n\n"], $text);

        return trim($text);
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

    private static function inner(DOMElement $parent, string $child): string
    {
        $holder = self::children($parent, $child)[0] ?? null;

        return $holder === null ? '' : trim($holder->textContent);
    }

    /** @return list<DOMElement> los hijos directos con ese nombre */
    private static function children(DOMElement $parent, string $tag): array
    {
        $out = [];
        foreach ($parent->childNodes as $node) {
            if ($node instanceof DOMElement && $node->nodeName === $tag) {
                $out[] = $node;
            }
        }

        return $out;
    }
}
