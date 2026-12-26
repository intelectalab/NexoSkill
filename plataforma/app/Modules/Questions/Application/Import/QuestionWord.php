<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use App\Shared\Files\WordReader;
use DOMElement;
use DOMNode;
use DOMXPath;
use Illuminate\Support\Str;
use ZipArchive;

/**
 * Un examen en Word. Se pasa a renglones, con la letra o la viñeta que Word pone sola y con lo que está en negrita,
 * resaltado o de color, y lo lee el mismo lector del formato fácil. Lo que no se entiende queda por revisar.
 *
 * @phpstan-type Row array{text: string, list: string, marks: list<string>, heading: bool, off: bool}
 */
final class QuestionWord
{
    /** Está señalada como la correcta por cómo se ve. */
    public const string MARKED = "\u{E010}";

    /** Dos señales distintas marcan opciones distintas. */
    public const string DOUBTFUL = "\u{E011}";

    /** En el Word, su letra no es la que le toca por su lugar. */
    public const string MISPLACED = "\u{E012}";

    /** Es un título del documento. */
    public const string HEADING = "\u{E013}";

    private const string IMAGE = '/\[\[imagen (\d+)\]\]/';

    private const int MAX_PICTURES = 4;

    private const int MAX_PICTURE_BYTES = 10 * 1024 * 1024;

    private const string W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

    /** Con qué empieza una pregunta abierta que no lleva signos. */
    private const string ASKS = '/[¿?]|\\\\\(|^(?:\d+[.)-]+\s*)?(?:expli|descri|defin|anali|compar|argument|justifi|resuel|calcul|demuestr|desarroll|mencion|enumer|elabor|redact|escrib|interpret|coment|propon|identifi|diseñ|constru|dibuj|determin|hall|señal|complet|clasifi|resum|simplifi|factori|efectú|indica\b|indique\b|di\b|diga\b)/iu';

    private DOMXPath $document;

    /** @var array<int, array{name: string, bytes: string, alt: string}|null> lo que se ve en cada lugar; null: no se pudo traer */
    private array $images = [];

    /** @var array<string, string> por su identificador en el documento */
    private array $links = [];

    /** @var array<string, array{bold: bool, list: array{string, int}|null, heading: bool}> */
    private array $styles = [];

    /** @var array<string, array{abstract: string, starts: array<int, int>}> */
    private array $numbers = [];

    /** @var array<string, array<int, array{format: string, start: int}>> */
    private array $levels = [];

    /** @var array<string, array<int, int>> por dónde va cada numeración */
    private array $counts = [];

    /** @var array<string, true> */
    private array $used = [];

    private function __construct(private readonly ZipArchive $zip) {}

    /**
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function read(string $path): array
    {
        $zip = new ZipArchive;
        if ($zip->open($path) !== true) {
            throw new UnreadableFile('No se pudo leer el Word. Ábrelo y guárdalo de nuevo como .docx.');
        }
        try {
            return (new self($zip))->all();
        } finally {
            $zip->close();
        }
    }

    /** @return list<Found> */
    private function all(): array
    {
        $this->document = WordReader::part($this->zip, 'word/document.xml') ?? throw new UnreadableFile('No se pudo leer el Word. Ábrelo y guárdalo de nuevo como .docx.');
        $this->know();
        $rows = [];
        foreach ($this->nodes('/w:document/w:body') as $body) {
            $rows = $this->rows($body);
        }

        return array_map($this->finished(...), $this->numbered(EasyText::read($this->written($rows))));
    }

    /** Los estilos, las numeraciones y los archivos que usa el documento. */
    private function know(): void
    {
        $links = WordReader::part($this->zip, 'word/_rels/document.xml.rels');
        foreach (self::elements($links, '/*/*') as $link) {
            if ($link->getAttribute('TargetMode') !== 'External') {
                $this->links[$link->getAttribute('Id')] = $link->getAttribute('Target');
            }
        }
        $numbering = WordReader::part($this->zip, 'word/numbering.xml');
        foreach (self::elements($numbering, '/w:numbering/w:abstractNum') as $list) {
            foreach (self::elements($numbering, 'w:lvl', $list) as $level) {
                $this->levels[self::attribute($list, 'abstractNumId')][(int) self::attribute($level, 'ilvl')] = [
                    'format' => (string) $numbering?->evaluate('string(w:numFmt/@w:val)', $level),
                    'start' => (int) ($numbering?->evaluate('string(w:start/@w:val)', $level) ?: 1),
                ];
            }
        }
        foreach (self::elements($numbering, '/w:numbering/w:num') as $num) {
            $starts = [];
            foreach (self::elements($numbering, 'w:lvlOverride[w:startOverride]', $num) as $override) {
                $starts[(int) self::attribute($override, 'ilvl')] = (int) $numbering?->evaluate('string(w:startOverride/@w:val)', $override);
            }
            $this->numbers[self::attribute($num, 'numId')] = ['abstract' => (string) $numbering?->evaluate('string(w:abstractNumId/@w:val)', $num), 'starts' => $starts];
        }
        $styles = WordReader::part($this->zip, 'word/styles.xml');
        $raw = [];
        foreach (self::elements($styles, '/w:styles/w:style') as $style) {
            $text = fn (string $query): string => (string) $styles?->evaluate("string($query)", $style);
            $raw[self::attribute($style, 'styleId')] = [
                'on' => $text('w:basedOn/@w:val'),
                'bold' => $styles?->evaluate('boolean(w:rPr/w:b)', $style) === true ? ! in_array($text('w:rPr/w:b/@w:val'), ['0', 'false', 'off'], true) : null,
                'list' => $text('w:pPr/w:numPr/w:numId/@w:val') === '' ? null : [$text('w:pPr/w:numPr/w:numId/@w:val'), (int) $text('w:pPr/w:numPr/w:ilvl/@w:val')],
                // Su nombre cambia con el idioma; el nivel, no
                'heading' => $text('w:pPr/w:outlineLvl/@w:val') !== '' || preg_match('/^(heading|title|subtitle)/i', $text('w:name/@w:val')) === 1,
            ];
        }
        foreach (array_keys($raw) as $id) {
            $this->styles[$id] = ['bold' => false, 'list' => null, 'heading' => false];
            $seen = [];
            for ($at = $id; isset($raw[$at]) && ! isset($seen[$at]); $at = $raw[$at]['on']) {
                $seen[$at] = true;
                $this->styles[$id]['heading'] = $this->styles[$id]['heading'] || $raw[$at]['heading'];
                $this->styles[$id]['list'] ??= $raw[$at]['list'];
            }
            $bold = array_values(array_filter(array_map(fn (string|int $at): ?bool => $raw[$at]['bold'], array_keys($seen)), fn (?bool $b): bool => $b !== null));
            $this->styles[$id]['bold'] = $bold[0] ?? false;
        }
    }

    /** @return list<Row> */
    private function rows(DOMElement $in): array
    {
        $rows = [];
        foreach ($in->childNodes as $node) {
            if (! $node instanceof DOMElement) {
                continue;
            }
            if ($node->localName === 'p') {
                array_push($rows, ...$this->paragraph($node));
            } elseif ($node->localName === 'tbl') {
                array_push($rows, ...$this->table($node));
            } elseif ($node->localName === 'sdt') {
                foreach ($this->nodes('w:sdtContent', $node) as $content) {
                    array_push($rows, ...$this->rows($content));
                }
            } elseif (in_array($node->localName, ['ins', 'customXml', 'smartTag'], true)) {
                array_push($rows, ...$this->rows($node));
            }
        }

        return $rows;
    }

    /** @return list<Row> un renglón por cada salto de línea */
    private function paragraph(DOMElement $p): array
    {
        $id = (string) $this->document->evaluate('string(w:pPr/w:pStyle/@w:val)', $p);
        $style = $this->styles[$id] ?? ['bold' => false, 'list' => null, 'heading' => false];
        // Lo de un cuadro de texto se lee aparte, después del párrafo que lo lleva
        $deep = (int) $this->document->evaluate('count(ancestor::w:txbxContent)', $p);
        /** @var list<array{text: string, size: int, bold: int, light: int, color: int}> $lines */
        $lines = [self::EMPTY];
        foreach ($this->nodes(".//w:r[not(ancestor::w:del) and not(ancestor::mc:Fallback) and count(ancestor::w:txbxContent)=$deep] | .//m:oMath[not(ancestor::m:oMath) and not(ancestor::w:del) and not(ancestor::mc:Fallback) and count(ancestor::w:txbxContent)=$deep]", $p) as $run) {
            if ($run->localName === 'oMath') {
                $formula = WordFormula::read($run);
                $at = count($lines) - 1;
                $lines[$at] = [...$lines[$at], 'text' => $lines[$at]['text'].($formula === null ? '(fórmula)' : "\\($formula\\)")];

                continue;
            }
            $on = fn (string $mark): ?bool => $this->document->evaluate("boolean(w:rPr/w:$mark)", $run) === true ? ! in_array($this->document->evaluate("string(w:rPr/w:$mark/@w:val)", $run), ['0', 'false', 'off', 'none'], true) : null;
            if ($on('vanish') === true) {
                continue;
            }
            $color = strtoupper((string) $this->document->evaluate('string(w:rPr/w:color/@w:val)', $run));
            $fill = strtoupper((string) $this->document->evaluate('string(w:rPr/w:shd/@w:fill)', $run));
            $bold = $on('b') ?? $style['bold'];
            $light = $on('highlight') === true || ! in_array($fill, ['', 'AUTO', 'FFFFFF'], true);
            $colored = ! in_array($color, ['', 'AUTO', '000000'], true);
            foreach ($run->childNodes as $part) {
                $text = match ($part->localName) {
                    't' => $part->textContent,
                    'tab' => ' ',
                    'noBreakHyphen' => '-',
                    'br', 'cr' => "\n",
                    'drawing', 'pict', 'object', 'AlternateContent' => $part instanceof DOMElement ? $this->image($part, $deep) : '',
                    default => '',
                };
                foreach (explode("\n", $text) as $i => $piece) {
                    if ($i > 0) {
                        $lines[] = self::EMPTY;
                    }
                    $at = count($lines) - 1;
                    $line = $lines[$at];
                    $size = mb_strlen(trim($piece));
                    $lines[$at] = [
                        'text' => $line['text'].$piece, 'size' => $line['size'] + $size, 'bold' => $line['bold'] + ($bold ? $size : 0),
                        'light' => $line['light'] + ($light ? $size : 0), 'color' => $line['color'] + ($colored ? $size : 0),
                    ];
                }
            }
        }
        [$sign, $off] = $this->sign($p, $style['list']);
        $rows = [];
        foreach ($lines as $i => $line) {
            $rows[] = [
                'text' => trim((string) preg_replace('/[\s\x{00A0}]+/u', ' ', $line['text'])), 'list' => $i === 0 ? $sign : '', 'heading' => $style['heading'], 'off' => $i === 0 && $off,
                'marks' => array_values(array_filter(['bold', 'light', 'color'], fn (string $m): bool => $line['size'] > 0 && $line[$m] > $line['size'] * 0.7)),
            ];
        }
        foreach ($this->nodes(".//w:txbxContent[not(ancestor::mc:Fallback) and count(ancestor::w:txbxContent)=$deep]", $p) as $box) {
            array_push($rows, ...$this->rows($box));
        }

        return $rows;
    }

    private const array EMPTY = ['text' => '', 'size' => 0, 'bold' => 0, 'light' => 0, 'color' => 0];

    /**
     * Lo que Word pone delante sin que esté escrito: «-» si es una viñeta, «A» si es una letra, «1» si es un número.
     *
     * @param  array{string, int}|null  $ofStyle
     * @return array{string, bool} y si su letra no empieza donde debe
     */
    private function sign(DOMElement $p, ?array $ofStyle): array
    {
        $own = (string) $this->document->evaluate('string(w:pPr/w:numPr/w:numId/@w:val)', $p);
        [$id, $level] = $own !== '' ? [$own, (int) $this->document->evaluate('string(w:pPr/w:numPr/w:ilvl/@w:val)', $p)] : $ofStyle ?? ['0', 0];
        $num = $this->numbers[$id] ?? null;
        $kind = $num === null ? null : $this->levels[$num['abstract']][$level] ?? null;
        if ($num === null || $kind === null || $kind['format'] === 'none') {
            // Una viñeta del estilo, aunque el archivo no traiga su lista
            return [$own === '' && $ofStyle !== null ? '-' : '', false];
        }
        $of = $num['abstract'];
        if (isset($num['starts'][$level]) && ! isset($this->used["$id:$level"])) {
            unset($this->counts[$of][$level]);
        }
        $first = $num['starts'][$level] ?? $kind['start'];
        $this->used["$id:$level"] = true;
        $this->counts[$of][$level] = ($this->counts[$of][$level] ?? $first - 1) + 1;
        foreach (array_keys($this->counts[$of]) as $deeper) {
            if ($deeper > $level) {
                unset($this->counts[$of][$deeper]);
            }
        }
        $at = $this->counts[$of][$level];

        return match ($kind['format']) {
            'bullet' => ['-', false],
            'upperLetter', 'lowerLetter' => [chr(65 + ($at - 1) % 26), $at > 26],
            default => [(string) $at, false],
        };
    }

    /** @return list<Row> */
    private function table(DOMElement $table): array
    {
        $cells = [];
        foreach ($this->nodes('w:tr', $table) as $tr) {
            $cells[] = array_map($this->rows(...), $this->nodes('w:tc', $tr));
        }
        $wide = max([0, ...array_map(count(...), $cells)]);
        // Con una sola columna es un recuadro, no una tabla
        if ($wide < 2) {
            return array_merge(...array_merge([[]], ...$cells));
        }
        $titles = array_map(fn (array $rows): string => SheetReader::plain(implode(' ', array_column($rows, 'text'))), $cells[0]);
        if (array_any($titles, fn (string $t): bool => preg_match('/^(notas?|promedio|puntaje|calificacion)$/', $t) === 1) && array_any($titles, fn (string $t): bool => preg_match('/^(apellidos.*|nombres?( y apellidos)?|alumnos?|estudiantes?|participantes?)$/', $t) === 1)) {
            throw new UnreadableFile('Trae una lista de alumnos con sus notas: no se guardó nada. Quítala del Word y súbelo otra vez.');
        }
        $out = [];
        foreach ($cells as $row) {
            $texts = array_map(fn (array $rows): string => str_replace('|', '\|', trim(implode(' ', array_column($rows, 'text')))), $row);
            $out[] = ['text' => '| '.implode(' | ', array_pad($texts, $wide, '')).' |', 'list' => '', 'marks' => [], 'heading' => false, 'off' => false];
        }

        return $out;
    }

    /** Su lugar en el texto. Lo que no se puede traer también lo deja, para avisar. */
    private function image(DOMElement $in, int $deep): string
    {
        $out = '';
        foreach ($this->nodes(".//a:blip[@r:embed and not(ancestor::mc:Fallback) and count(ancestor::w:txbxContent)=$deep] | .//v:imagedata[@r:id and not(ancestor::mc:Fallback) and count(ancestor::w:txbxContent)=$deep]", $in) as $blip) {
            $target = $this->links[$blip->getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', $blip->localName === 'blip' ? 'embed' : 'id')] ?? '';
            $alt = (string) $this->document->evaluate('string((ancestor::*/wp:docPr/@descr)[last()])', $blip);
            $this->images[count($this->images)] = $in->localName === 'object' ? null : $this->picture($target, $alt);
            $out .= ' [[imagen '.(count($this->images) - 1).']] ';
        }

        return $out;
    }

    /** @return array{name: string, bytes: string, alt: string}|null */
    private function picture(string $target, string $alt): ?array
    {
        $name = str_starts_with($target, '/') ? ltrim($target, '/') : "word/$target";
        $about = $target === '' || str_contains($name, '..') ? false : $this->zip->statName($name);
        if ($about === false || $about['size'] > self::MAX_PICTURE_BYTES) {
            return null;
        }
        $bytes = (string) $this->zip->getFromName($name, self::MAX_PICTURE_BYTES + 1);
        $size = $bytes === '' || strlen($bytes) > self::MAX_PICTURE_BYTES ? false : @getimagesizefromstring($bytes);
        if ($size === false || ! in_array($size[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true) || $size[0] * $size[1] > 25_000_000) {
            return null;
        }

        return ['name' => basename($name), 'bytes' => $bytes, 'alt' => Str::limit(Str::squish($alt), 300, '')];
    }

    /**
     * Los renglones, como los escribiría el docente en el formato fácil.
     *
     * @param  list<Row>  $rows
     */
    private function written(array $rows): string
    {
        $isOption = fn (array $row): bool => $row['list'] === '-' || ctype_alpha($row['list']) || preg_match('/^(?:[A-Z][.)]|[-–•·○▪]\s|\*(?!\*))/u', $row['text']) === 1;
        $out = [];
        for ($i = 0; $i < count($rows); $i++) {
            if (! $isOption($rows[$i]) || $rows[$i]['text'] === '') {
                $out[] = $this->loose($rows, $i);

                continue;
            }
            $group = [$rows[$i]];
            while (isset($rows[$i + 1]) && $isOption($rows[$i + 1])) {
                $group[] = $rows[++$i];
            }
            array_push($out, ...self::options($group));
        }

        return implode("\n", $out);
    }

    /** @param list<Row> $rows */
    private function loose(array $rows, int $i): string
    {
        $row = $rows[$i];
        if ($row['text'] === '') {
            return '';
        }
        // Un número que pone Word: el de la pregunta se quita; el de una lista dentro de ella es parte del texto
        $before = $rows[$i - 1] ?? null;
        $continues = $before !== null && $before['text'] !== '' && $before['list'] !== '-' && ! ctype_alpha($before['list']) && preg_match('/^(?:[A-Z][.)]|ANSWER|RESPUESTA|[-*=>])/iu', $before['text']) !== 1;
        $number = ctype_digit($row['list']) && $continues ? "{$row['list']}) " : '';

        return $number.$row['text'].($row['heading'] ? self::HEADING : '');
    }

    /**
     * @param  non-empty-list<Row>  $group
     * @return list<string>
     */
    private static function options(array $group): array
    {
        // Cada señal cuenta por separado, y si la llevan todas no dice nada
        $signals = [];
        foreach (['bold', 'light', 'color'] as $mark) {
            $with = array_keys(array_filter($group, fn (array $row): bool => in_array($mark, $row['marks'], true)));
            if ($with !== [] && count($with) < count($group)) {
                $signals[] = $with;
            }
        }
        $starred = array_keys(array_filter($group, fn (array $row): bool => preg_match('/^\*(?!\*)|(?<!\*)\*$/u', $row['text']) === 1));
        if ($starred !== []) {
            $signals[] = $starred;
        }
        $agree = count(array_unique($signals, SORT_REGULAR)) < 2;
        $right = $signals[0] ?? [];
        $out = [];
        foreach ($group as $i => $row) {
            $letter = chr(65 + $i);
            $sign = $row['list'] === '' ? '' : ($row['list'] === '-' ? '- ' : "$letter. ");
            $out[] = $sign.$row['text']
                .(! $agree ? self::DOUBTFUL : (in_array($i, $right, true) && $starred === [] ? self::MARKED : ''))
                .($row['off'] || (ctype_alpha($row['list']) && $row['list'] !== $letter) ? self::MISPLACED : '');
        }

        return $out;
    }

    /**
     * Sin los títulos del documento, y con su número en el orden en que quedan.
     *
     * @param  list<Found>  $found
     * @return list<Found>
     */
    private function numbered(array $found): array
    {
        $kept = array_values(array_filter($found, fn (Found $f): bool => ! str_contains($f->before, self::HEADING) || ($f->data['kind'] ?? '') !== 'essay'));

        return array_map(fn (Found $f, int $i): Found => $f->with(['number' => $i + 1, 'line' => null]), $kept, array_keys($kept));
    }

    /** Con sus imágenes en su lugar, y sin las marcas de este lector. */
    private function finished(Found $f): Found
    {
        $clean = fn (string $text): string => trim((string) preg_replace('/[\x{E010}-\x{E013}]/u', '', $text));
        $before = $clean((string) preg_replace(self::IMAGE, '[imagen]', str_replace(self::MARKED, ' *', $f->before)));
        $name = Found::nameOf($clean((string) preg_replace(self::IMAGE, ' ', $f->name))) ?: 'Sin enunciado';
        if ($f->data === null) {
            return $f->with(['before' => $before, 'name' => $name, 'error' => $f->error]);
        }
        $data = $f->data;
        $isOwn = $data['kind'] === 'tf';
        $stem = $isOwn ? (string) $data['content']['statements'][0]['text'] : $data['stem'];
        if ($data['kind'] === 'essay' && preg_match(self::ASKS, $clean($stem)) !== 1) {
            return $f->with(['before' => $before, 'name' => $name, 'data' => null, 'error' => 'No parece una pregunta: puede ser un título o una indicación. Si es una pregunta abierta, escríbela entre signos «¿?».']);
        }
        $notes = $f->notes;
        $kept = $f->kept;
        $pictures = $places = [];
        $stem = trim((string) preg_replace_callback('/\s*'.trim(self::IMAGE, '/').'\s*/', function (array $m) use (&$pictures, &$places, &$notes): string {
            $picture = $this->images[(int) $m[1]] ?? null;
            if ($picture === null) {
                $notes[] = 'Llevaba una imagen o una ecuación antigua que no se puede traer. Agrégala a la pregunta.';

                return ' ';
            }
            $print = hash('sha256', $picture['bytes']);
            if (! isset($places[$print]) && count($places) === self::MAX_PICTURES) {
                $notes[] = 'Tenía más de 4 imágenes. Se trajeron las primeras.';

                return ' ';
            }
            if (! isset($places[$print])) {
                $pictures[] = $picture;
                $places[$print] = count($places) + 1;
            }

            return "\n\n[[figura {$places[$print]}]]\n\n";
        }, $stem));
        if ($pictures !== []) {
            $kept[] = 'IMAGE';
        }
        if (preg_match('/^\|.*\|$/m', $stem) === 1) {
            $kept[] = 'TABLE';
            // La tabla va aparte del texto que la rodea
            $stem = (string) preg_replace(['/(?<=[^|\n])\n(?=\|)/u', '/(?<=\|)\n(?=[^|\n])/u'], "\n\n", $stem);
        }
        if (str_contains($before, '(fórmula)')) {
            $notes[] = 'Trae una fórmula que no se pudo leer. Escríbela de nuevo donde dice (fórmula).';
        }
        if ($isOwn) {
            // En verdadero o falso la afirmación no lleva imágenes: van arriba, en el enunciado
            $data['stem'] = trim('¿Verdadero o falso?'.implode('', array_map(fn (int $n): string => "\n\n[[figura $n]]", array_values($places))));
            $data['content']['statements'][0]['text'] = trim((string) preg_replace('/\s*\[\[figura \d\]\]\s*/', "\n", $stem));
        } else {
            $data['stem'] = $stem;
        }
        $lost = false;
        array_walk_recursive($data, function (mixed &$value) use (&$lost, $clean): void {
            if (is_string($value)) {
                $lost = $lost || preg_match(self::IMAGE, $value) === 1;
                $value = $clean((string) preg_replace(self::IMAGE, ' ', $value));
            }
        });
        if ($lost) {
            // Una opción que era solo un dibujo quedaría vacía o igual a otra
            return $f->with(['before' => $before, 'name' => $name, 'data' => null, 'error' => 'Una opción o la explicación lleva una imagen, que no se trae ahí. Escríbela con texto o crea la pregunta en la plataforma.']);
        }

        return $f->with(['before' => $before, 'name' => $name, 'data' => $data, 'notes' => array_values(array_unique($notes)), 'kept' => array_values(array_unique($kept)), 'pictures' => $pictures]);
    }

    /** @return list<DOMElement> */
    private function nodes(string $query, ?DOMNode $from = null): array
    {
        foreach (['m' => 'http://schemas.openxmlformats.org/officeDocument/2006/math', 'a' => 'http://schemas.openxmlformats.org/drawingml/2006/main', 'v' => 'urn:schemas-microsoft-com:vml',
            'wp' => 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', 'r' => 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'mc' => 'http://schemas.openxmlformats.org/markup-compatibility/2006'] as $short => $long) {
            $this->document->registerNamespace($short, $long);
        }

        return self::elements($this->document, $query, $from);
    }

    /** @return list<DOMElement> */
    private static function elements(?DOMXPath $path, string $query, ?DOMNode $from = null): array
    {
        $found = [];
        foreach ($path?->query($query, $from) ?: [] as $node) {
            if ($node instanceof DOMElement) {
                $found[] = $node;
            }
        }

        return $found;
    }

    private static function attribute(DOMElement $node, string $name): string
    {
        return $node->getAttributeNS(self::W, $name);
    }
}
