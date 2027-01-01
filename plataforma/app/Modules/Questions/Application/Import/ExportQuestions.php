<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Judge;
use App\Modules\Questions\Application\QuestionList;
use App\Modules\Questions\Application\QuestionStore;
use App\Modules\Questions\Application\SaidMedia;
use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\NumberText;
use App\Shared\Text\Marks;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Las preguntas de un banco en el formato propio, en Moodle XML, en Aiken o en el Excel que se vuelve a traer igual, para que nadie quede encerrado aquí. Lo que no cabe en ese
 * formato se cuenta por tipo: nada se omite en silencio.
 *
 * @phpstan-import-type Version from Judge
 * @phpstan-import-type Filter from QuestionList
 */
final readonly class ExportQuestions
{
    public function __construct(private ImageStore $images, private QuestionList $list, private Banks $banks, private NativeExport $native, private SaidMedia $said) {}

    /**
     * @param  Filter  $filter
     * @param  int  $from  desde cuál, en el formato propio
     * @return array{name: string, text: string, count: int, left_out: array<string, int>, base64: bool, next?: int|null}
     */
    public function __invoke(string $bankId, string $format, array $filter, int $from = 0): array
    {
        $rows = DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')
            ->join('question_versions as v', fn ($j) => $j->on('v.question_id', '=', 'q.id')->whereRaw('v.version_number = (select max(x.version_number) from question_versions x where x.question_id = q.id)'))
            ->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
            ->whereIn('q.id', $this->list->matching($bankId, $filter)->select('q.id'))->orderBy('t.unit_title')->orderBy('t.order_index')->orderBy('q.created_at')->orderBy('q.id')
            ->get(['t.id as topic', 'q.complexity_level as level', 'q.exam_only', 'v.kind', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']);

        if ($format === 'json') {
            return ($this->native)($rows, $from);
        }
        [$out, $count, $left, $place, $paths, $sheet] = ['', 0, [], '', [], []];
        $names = [];
        foreach ($rows as $row) {
            $version = QuestionStore::decode($row);
            $content = KindCatalog::get($version['kind'])->form($version['prompt'], $version['secret'], $version['feedback']);
            // Una pista con imagen, audio o video solo cabe en el formato propio
            if (self::hasMedia($content)) {
                $left[$version['kind']] = ($left[$version['kind']] ?? 0) + 1;

                continue;
            }
            $lines = $format === 'xlsx' ? self::sheet($version, $content, $names[$row->topic] ??= $this->banks->pathOf($row->topic), $row->level) : [];
            $parts = match ($format) {
                'xml' => $this->xml($version, $content), 'aiken' => self::aiken($version, $content), default => [],
            };
            if ($parts === [] && $lines === []) {
                $left[$version['kind']] = ($left[$version['kind']] ?? 0) + 1;

                continue;
            }
            if ($format === 'xlsx') {
                array_push($sheet, ...$lines);
                $count += count($lines);

                continue;
            }
            $here = $paths[$row->topic] ??= '$course$/top/'.implode('/', array_map(fn (string $p): string => str_replace('/', '//', $p), $this->banks->pathOf($row->topic)));
            if ($format === 'xml' && $here !== $place) {
                $place = $here;
                $out .= '<question type="category"><category><text>'.self::escaped($here)."</text></category></question>\n";
            }
            $out .= implode('', $parts);
            $count++;
        }

        if ($format === 'xlsx') {
            $path = (string) tempnam(sys_get_temp_dir(), 'banco');
            QuestionSheet::write($path, $sheet);
            $bytes = (string) file_get_contents($path);
            unlink($path);

            return ['name' => 'preguntas.xlsx', 'count' => $count, 'left_out' => $left, 'text' => base64_encode($bytes), 'base64' => true];
        }

        return ['base64' => false, 'name' => $format === 'xml' ? 'preguntas-moodle.xml' : 'preguntas-aiken.txt', 'count' => $count, 'left_out' => $left,
            'text' => $format === 'xml' ? "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<quiz>\n$out</quiz>\n" : $out];
    }

    /** @param array<array-key, mixed> $content */
    private static function hasMedia(array $content): bool
    {
        return array_any($content, fn (mixed $value, int|string $key): bool => is_array($value) && ($key === 'media' || self::hasMedia($value)));
    }

    /**
     * @param  Version  $version
     * @param  array<string, mixed>  $content
     * @param  non-empty-list<string>  $path
     * @return list<array<string, string>> vacía si no cabe en una fila
     */
    private static function sheet(array $version, array $content, array $path, ?int $level): array
    {
        if (isset($version['prompt']['figures']) || isset($version['prompt']['case'])) {
            return [];
        }
        $common = ['kind' => $version['kind'], 'stem' => $version['prompt']['stem'], 'hint' => $version['hint'], 'explanation' => $version['explanation']];
        // Cada afirmación es una fila, como en los otros formatos
        $each = $version['kind'] === 'tf' ? array_map(fn (array $s): array => [...$content, 'statements' => [$s]], $content['statements']) : [$content];
        $rows = array_map(fn (array $one): ?array => QuestionSheet::row([...$common, 'content' => $one], $path, $level), $each);

        return in_array(null, $rows, true) ? [] : array_values(array_filter($rows));
    }

    /**
     * @param  Version  $version
     * @param  array<string, mixed>  $content
     * @return list<string> vacía si no cabe en Aiken
     */
    private static function aiken(array $version, array $content): array
    {
        $line = fn (string $text): string => Str::squish(strtr($text, ['**' => '', '`' => '']));
        $case = isset($version['prompt']['case']) ? $version['prompt']['case'].' ' : '';
        if (isset($version['prompt']['figures'])) {
            return [];
        }
        if ($version['kind'] === 'tf') {
            return array_values(array_map(fn (array $s): string => $line($case.$s['text'])."\nA. Verdadero\nB. Falso\nANSWER: ".($s['value'] ? 'A' : 'B')."\n\n", $content['statements']));
        }
        if ($version['kind'] !== 'single') {
            return [];
        }
        $text = $line($case.$version['prompt']['stem'])."\n";
        $right = 'A';
        foreach ($content['options'] as $i => $option) {
            $text .= chr(65 + $i).'. '.$line($option['text'])."\n";
            $right = $option['correct'] ? chr(65 + $i) : $right;
        }

        return ["{$text}ANSWER: $right\n\n"];
    }

    /**
     * @param  Version  $version
     * @param  array<string, mixed>  $content
     * @return list<string> vacía si Moodle no tiene ese tipo
     */
    private function xml(array $version, array $content): array
    {
        $answer = fn (int|float $points, string $text, string $feedback = '', string $more = ''): string => '<answer fraction="'.$points.'" format="html">'.self::text($text)."$more<feedback format=\"html\">".$this->said($feedback)."</feedback></answer>\n";
        $stem = $version['prompt']['stem'];
        // Moodle solo entiende el margen como cantidad
        $margin = fn (string $value, string $tolerance, string $usual): string => match (true) {
            $tolerance === '' => '0',
            ($content['tolerance_type'] ?? $usual) === 'absolute' => $tolerance,
            default => (string) (abs((float) NumberText::exact($value)) * (float) NumberText::exact($tolerance) / 100),
        };
        [$type, $inside] = match ($version['kind']) {
            'single' => ['multichoice', "<single>true</single><shuffleanswers>1</shuffleanswers>\n".implode('', array_map(fn (array $o): string => $answer($o['correct'] ? 100 : 0, $o['text'], $o['feedback']), $content['options']))],
            'multi' => ['multichoice', "<single>false</single><shuffleanswers>1</shuffleanswers>\n".implode('', array_map(fn (array $o): string => $answer(($o['correct'] ? 1 : -1) * round(100 / count(array_filter($content['options'], fn (array $x): bool => $x['correct'] === $o['correct'])), 5), $o['text'], $o['feedback']), $content['options']))],
            'short_text' => ['shortanswer', '<usecase>'.($content['case_sensitive'] ? 1 : 0)."</usecase>\n".implode('', array_map(fn (string $a): string => '<answer fraction="100" format="plain_text"><text>'.self::escaped(str_replace('*', '\*', $a))."</text></answer>\n", $content['accepted']))],
            'numeric' => ['numerical', '<answer fraction="100" format="plain_text"><text>'.self::escaped($content['value']).'</text><tolerance>'.self::escaped($margin($content['value'], $content['tolerance'], 'absolute'))."</tolerance></answer>\n"],
            'quantity' => $content['variables'] === [] && is_numeric($content['formula']) ? ['numerical', '<answer fraction="100" format="plain_text"><text>'.self::escaped((string) $content['formula']).'</text><tolerance>'.$margin((string) $content['formula'], (string) $content['tolerance'], 'percent')."</tolerance></answer>\n"
                .($content['unit'] === '' ? '' : '<units><unit><multiplier>1</multiplier><unit_name>'.self::escaped($content['unit'])."</unit_name></unit></units>\n")] : ['', ''],
            'match' => ['matching', "<shuffleanswers>true</shuffleanswers>\n".implode('', array_map(fn (array $p): string => '<subquestion format="html">'.self::text($p['left']).'<answer><text>'.self::escaped($p['right'])."</text></answer></subquestion>\n",
                [...$content['pairs'], ...array_map(fn (string $e): array => ['left' => '', 'right' => $e], $content['extras'])]))],
            'essay' => ['essay', '<responseformat>editor</responseformat><graderinfo format="html">'.self::text((string) ($content['model_answer'] ?? ''))."</graderinfo>\n"],
            'tf' => ['truefalse', ''],
            default => ['', ''],
        };
        if ($type === '') {
            return [];
        }
        // Allá cada afirmación es una pregunta
        $each = $type === 'truefalse' ? array_map(fn (array $s): array => [$s['text'], $answer($s['value'] ? 100 : 0, 'true', $s['value'] ? '' : $s['feedback']).$answer($s['value'] ? 0 : 100, 'false', $s['value'] ? $s['feedback'] : '')], $content['statements']) : [[$stem, $inside]];

        return array_values(array_map(fn (array $one): string => "<question type=\"$type\">\n<name>".self::text(Str::limit(Found::nameOf($one[0]), 80))."</name>\n"
            .$this->stem($version['prompt'], $one[0])."\n<generalfeedback format=\"html\">".$this->said($version['explanation'])."</generalfeedback>\n$one[1]"
            .($version['hint'] === '' ? '' : '<hint format="html">'.$this->said($version['hint'])."</hint>\n")."</question>\n", $each));
    }

    /** @param array<string, mixed> $prompt */
    private function stem(array $prompt, string $stem): string
    {
        $files = '';
        $html = self::html(isset($prompt['case']) ? "{$prompt['case']}\n\n$stem" : $stem);
        foreach ($prompt['figures'] ?? [] as $i => $figure) {
            $row = DB::table('file_annotations')->where('file_id', $figure['image']['id'])->first(['alt_text', 'author', 'license', 'source']);
            $webp = $this->images->pictureContent($figure['image']['id']);
            if ($row === null || $webp === null) {
                continue;
            }
            $name = 'figura-'.($i + 1).'.webp';
            $files .= "<file name=\"$name\" path=\"/\" encoding=\"base64\">".base64_encode($webp).'</file>';
            $tag = "<img src=\"@@PLUGINFILE@@/$name\" alt=\"".self::escaped($row->alt_text).'">';
            $mark = '[[figura '.($i + 1).']]';
            $html = str_contains($html, $mark) ? str_replace($mark, $tag, $html) : "$html<p>$tag</p>";
        }

        return '<questiontext format="html"><text><![CDATA['.str_replace(']]>', ']]]]><![CDATA[>', $html)."]]></text>$files</questiontext>";
    }

    /** Una retroalimentación con lo que lleva: lo subido va dentro del archivo, y lo de otro sitio, como un enlace. */
    private function said(string $text): string
    {
        $embeds = Marks::embeds($text);
        if ($embeds === []) {
            return self::text($text);
        }
        $files = '';
        $html = [];
        $plain = function (string $part) use (&$html): void {
            trim($part) === '' || $html[] = '<p>'.self::html(trim($part), inline: true).'</p>';
        };
        foreach ($embeds as $n => $line) {
            $plain(Str::before($text, $line));
            $text = Str::after($text, $line);
            $name = Marks::plain($line);
            $link = Marks::links($line)[0] ?? null;
            $file = isset(Marks::files($line)[0]) ? ($this->said->contents(['hint' => $line]) ?? []) : [];
            if ($link !== null) {
                $html[] = '<p><a href="'.self::escaped($link).'">'.self::escaped($name === '' ? $link : $name).'</a></p>';
            } elseif ($file !== []) {
                ['name' => $called, 'bytes' => $bytes] = array_values($file)[0];
                $as = 'archivo-'.($n + 1).'.'.(preg_replace('/[^a-z0-9]/', '', strtolower(pathinfo($called, PATHINFO_EXTENSION))) ?: 'webp');
                $files .= "<file name=\"$as\" path=\"/\" encoding=\"base64\">".base64_encode($bytes).'</file>';
                $at = "@@PLUGINFILE@@/$as";
                $html[] = '<p>'.match (true) {
                    str_starts_with($line, '[[audio') => "<audio controls src=\"$at\">".self::escaped($name).'</audio>',
                    str_starts_with($line, '[[video') => "<video controls src=\"$at\">".self::escaped($name).'</video>',
                    str_starts_with($line, '![') => "<img src=\"$at\" alt=\"".self::escaped($name).'">',
                    default => "<a href=\"$at\">".self::escaped($name).'</a>',
                }.'</p>';
            } elseif ($name !== '') {
                $html[] = '<p>'.self::escaped($name).'</p>';
            }
        }
        $plain($text);

        return '<text>'.self::escaped(implode('', $html))."</text>$files";
    }

    private static function text(string $text): string
    {
        return '<text>'.self::escaped(self::html($text, inline: true)).'</text>';
    }

    /** De las marcas de aquí a HTML. Las fórmulas van igual: Moodle también las lee entre \( y \). */
    private static function html(string $text, bool $inline = false): string
    {
        $marks = fn (string $line): string => FormulaText::inside(FormulaText::outside($line, fn (string $part): string => (string) preg_replace(['/\*\*(?=\S)(.+?)(?<=\S)\*\*/u', '/`([^`]+)`/u'], ['<strong>$1</strong>', '$1'], self::escaped($part))), self::escaped(...));
        if ($inline) {
            return str_replace("\n", '<br>', $marks($text));
        }
        $out = '';
        foreach (preg_split('/\n{2,}/', trim($text)) ?: [] as $block) {
            $lines = explode("\n", $block);
            if (! array_all($lines, fn (string $l): bool => str_starts_with($l, '|') && str_ends_with($l, '|'))) {
                $out .= '<p>'.str_replace("\n", '<br>', $marks($block)).'</p>';

                continue;
            }
            $header = preg_match('/^\|(-{3,}\|)+$/', $lines[1] ?? '') === 1;
            $rows = array_values(array_filter($lines, fn (string $l): bool => preg_match('/^\|(-{3,}\|)+$/', $l) !== 1));
            $out .= '<table>'.implode('', array_map(function (string $row, int $i) use ($header, $marks): string {
                $tag = $header && $i === 0 ? 'th' : 'td';
                // Dentro de una fórmula, la barra es parte de ella
                $cells = preg_split('/(?<!\\\\)\|/', substr(FormulaText::inside($row, fn (string $f): string => strtr($f, '|', "\x01")), 1, -1)) ?: [];

                return '<tr>'.implode('', array_map(fn (string $c): string => "<$tag>".$marks(strtr(trim($c), ['\|' => '|', "\x01" => '|']))."</$tag>", $cells)).'</tr>';
            }, $rows, array_keys($rows))).'</table>';
        }

        return $out;
    }

    private static function escaped(string $text): string
    {
        return htmlspecialchars((string) preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $text), ENT_QUOTES | ENT_XML1, 'UTF-8');
    }
}
