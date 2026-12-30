<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\OptionOrder;
use Illuminate\Support\Str;

/** Lee GIFT, el formato de texto de Moodle: «¿Capital del Perú? {=Lima ~Cusco}». */
final class Gift
{
    /** «\~» es el signo tal cual: se guarda aparte para no confundirlo con el que separa opciones. */
    private const array SIGNS = ['~' => "\u{E020}", '=' => "\u{E021}", '#' => "\u{E022}", '{' => "\u{E023}", '}' => "\u{E024}", ':' => "\u{E025}", '%' => "\u{E026}"];

    /** ¿Tiene al menos una pregunta con sus llaves? */
    public static function looksLike(string $text): bool
    {
        $text = (string) preg_replace(['/\\\\\(.+?\\\\\)|\\\\\[.+?\\\\\]|\$\$.+?\$\$/s', '/\\\\./'], '', $text);

        return preg_match('/(?:^|[^\\\\\w])\{\s*(?:[=~#}]|T(?:RUE)?\s*[#}]|F(?:ALSE)?\s*[#}])/i', $text) === 1 && preg_match('/^\s*(?:ANSWER|RESPUESTA)\s*:/mi', $text) !== 1;
    }

    /** @return list<Found> */
    public static function read(string $text): array
    {
        $found = [];
        [$path, $unit, $topic] = [[], '', ''];
        foreach (self::blocks($text) as [$line, $block]) {
            if (preg_match('/^\s*\$CATEGORY:\s*(.+)$/i', $block, $m) === 1) {
                $path = MoodleXml::path($m[1]);
                [$unit, $topic] = MoodleXml::category($path);

                continue;
            }
            $found[] = self::one(count($found) + 1, $block, $topic, $unit, $line)->with(['path' => $path]);
            if (count($found) > ImportQuestions::MAX) {
                break;
            }
        }

        return $found;
    }

    /** @return list<array{int, string}> cada pregunta o categoría, con su línea */
    private static function blocks(string $text): array
    {
        $blocks = [];
        [$block, $from, $open] = [[], 0, 0];
        foreach ([...explode("\n", $text), ''] as $i => $line) {
            if (preg_match('/^\s*\/\//', $line) === 1) {
                continue;
            }
            $category = preg_match('/^\s*\$CATEGORY:/i', $line) === 1;
            // Dentro de las llaves puede haber líneas vacías
            if ($category || (trim($line) === '' && $open <= 0)) {
                if ($block !== []) {
                    $blocks[] = [$from, implode("\n", $block)];
                }
                [$block, $open] = [[], 0];
                if ($category) {
                    $blocks[] = [$i + 1, $line];
                }

                continue;
            }
            $from = $block === [] ? $i + 1 : $from;
            $block[] = $line;
            $bare = (string) preg_replace('/\\\\./', '', $line);
            $open += substr_count($bare, '{') - substr_count($bare, '}');
        }

        return $block === [] ? $blocks : [...$blocks, [$from, implode("\n", $block)]];
    }

    private static function one(int $number, string $raw, string $topic, string $unit, int $line): Found
    {
        $reader = new MoodleText;
        $text = (string) preg_replace_callback('/\\\\([~=#{}:%])/', fn (array $m): string => self::SIGNS[$m[1]], $raw);
        $text = (string) preg_replace('/\\\\n(?![A-Za-z])/', "\n", $text);
        $text = trim((string) preg_replace('/^\s*::.*?::/s', '', $text));
        $html = false;
        $text = trim((string) preg_replace_callback('/^\[(html|markdown|plain|moodle)\]/i', function (array $m) use (&$html): string {
            $html = strtolower($m[1]) === 'html';

            return '';
        }, $text));
        $say = function (string $part, bool $rich = false) use ($reader, $html): string {
            $part = strtr(trim((string) preg_replace('/^\s*\[(?:html|markdown|plain|moodle)\]/i', '', $part)), array_flip(self::SIGNS));

            return $html ? $reader->read($part, $rich) : trim(FormulaText::normal($part));
        };

        $stem = '';
        try {
            // Las llaves de una fórmula van escapadas: las que quedan son las de la respuesta
            if (preg_match('/^(.*?)\{([^{}]*)\}(.*)$/s', $text, $m) !== 1) {
                $stem = $say($text, true);
                throw new NotConverted('Le falta la respuesta entre llaves. Si no es una pregunta, no hace falta traerla.');
            }
            $after = trim($m[3]);
            $stem = trim($say($m[1], true).($after === '' ? '' : ' _____ '.$say($after, true)));
            if ($stem === '') {
                throw new NotConverted('Falta la pregunta antes de las llaves.');
            }
            [$inside, $why] = [...explode('####', $m[2], 2), ''];
            $notes = [];
            [$kind, $content] = self::answers(trim($inside), $say, $notes);
            $why = $say($why, true);
            if ($why === '' && $kind !== 'essay') {
                $notes[] = QuestionText::NO_REASON;
            }
            if ($kind === 'tf') {
                $content['statements'][0]['text'] = $stem;
            }

            return new Found($number, Found::nameOf($stem), $topic, $unit, data: ['kind' => $kind, 'stem' => $kind === 'tf' ? '¿Verdadero o falso?' : $stem, 'hint' => '', 'explanation' => $why, 'content' => $content],
                notes: array_values(array_unique([...$reader->notes, ...$notes])), before: trim($raw), kept: str_contains(json_encode([$stem, $content, $why], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), '\\\\(') ? ['FORMULA'] : [], line: $line);
        } catch (NotConverted $e) {
            return new Found($number, Found::nameOf($stem === '' ? $raw : $stem), $topic, $unit, error: $e->getMessage(), before: trim($raw), line: $line);
        }
    }

    /**
     * @param  \Closure(string, bool=): string  $say
     * @param  list<string>  $notes
     * @return array{string, array<string, mixed>}
     */
    private static function answers(string $inside, \Closure $say, array &$notes): array
    {
        if ($inside === '') {
            $notes[] = 'Escribe con qué criterios la vas a calificar.';

            return ['essay', ['criteria' => [['text' => 'Responde lo que se pide', 'points' => 5]], 'model_answer' => '']];
        }
        if (preg_match('/^(T|TRUE|F|FALSE)\s*(?:#(.*))?$/is', $inside, $m) === 1) {
            return ['tf', ['statements' => [['text' => '', 'value' => strtoupper($m[1][0]) === 'T', 'feedback' => $say(explode('#', $m[2] ?? '')[0])]]]];
        }
        if ($inside[0] === '#') {
            return self::number(substr($inside, 1), $notes);
        }

        $parts = preg_split('/(?=[=~])/', $inside, flags: PREG_SPLIT_NO_EMPTY) ?: [];
        $rows = [];
        foreach ($parts as $part) {
            if (! in_array($part[0], ['=', '~'], true)) {
                if (trim($part) !== '') {
                    throw new NotConverted('No se entiende lo que va entre llaves. Cada opción empieza con «=» o «~».');
                }

                continue;
            }
            [$answer, $feedback] = [...explode('#', substr($part, 1), 2), ''];
            $weight = $part[0] === '=' ? 100.0 : 0.0;
            $answer = (string) preg_replace_callback('/^\s*%(-?\d+(?:\.\d+)?)%/', function (array $m) use (&$weight): string {
                $weight = (float) $m[1];

                return '';
            }, $answer);
            $rows[] = ['right' => $part[0] === '=', 'weight' => $weight, 'text' => $say($answer), 'feedback' => $say($feedback)];
        }
        if (array_any($rows, fn (array $r): bool => ! $r['right'])) {
            $one = array_any($rows, fn (array $r): bool => $r['weight'] >= 100);
            if ($one && array_any($rows, fn (array $r): bool => $r['weight'] > 0 && $r['weight'] < 100)) {
                $notes[] = 'Una opción daba parte del puntaje. Aquí cuenta solo la correcta.';
            }
            $options = array_map(fn (array $r): array => ['text' => $r['text'], 'correct' => $one ? $r['weight'] >= 100 : $r['weight'] > 0, 'feedback' => $r['feedback']], $rows);
            if (! array_any($options, fn (array $o): bool => $o['correct'])) {
                throw new NotConverted('No dice cuál es la correcta: escribe «=» en lugar de «~» delante de ella.');
            }

            return [count(array_filter($options, fn (array $o): bool => $o['correct'])) > 1 ? 'multi' : 'single', OptionOrder::content($options)];
        }
        if (array_all($rows, fn (array $r): bool => str_contains($r['text'], '->'))) {
            $pairs = $extras = [];
            foreach ($rows as $row) {
                [$left, $right] = array_map(trim(...), explode('->', $row['text'], 2));
                if ($left === '') {
                    $extras[] = $right;
                } else {
                    $pairs[] = ['left' => $left, 'right' => $right];
                }
            }

            return ['match', ['pairs' => $pairs, 'extras' => $extras]];
        }
        if (array_any($rows, fn (array $r): bool => $r['weight'] < 100)) {
            $notes[] = 'Una respuesta daba parte del puntaje y no se trajo.';
        }
        $accepted = array_values(array_unique(array_map(fn (array $r): string => Str::squish($r['text']), array_filter($rows, fn (array $r): bool => $r['weight'] >= 100))));

        return ['short_text', ['accepted' => $accepted]];
    }

    /**
     * «#3:0.1», «#1..5» o varios con «=».
     *
     * @param  list<string>  $notes
     * @return array{string, array<string, mixed>}
     */
    private static function number(string $inside, array &$notes): array
    {
        $rows = array_values(array_filter(array_map(trim(...), explode('=', $inside)), fn (string $r): bool => $r !== ''));
        if (count($rows) > 1) {
            $notes[] = 'Tenía más de un número con puntaje. Se trajo el primero.';
        }
        $row = trim((string) preg_replace('/^%[\d.]+%/', '', explode('#', $rows[0] ?? '')[0]));
        $number = '-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?';
        if (preg_match("/^($number)\.\.($number)$/", $row, $m) === 1) {
            return ['numeric', ['value' => (string) (((float) $m[1] + (float) $m[2]) / 2), 'tolerance' => (string) (abs((float) $m[2] - (float) $m[1]) / 2)]];
        }
        if (preg_match("/^($number)(?::($number))?$/", $row, $m) !== 1) {
            throw new NotConverted("No se entiende el número «{$row}».");
        }

        return ['numeric', ['value' => $m[1], 'tolerance' => $m[2] ?? '']];
    }
}
