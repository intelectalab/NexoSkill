<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\OptionOrder;
use App\Modules\Questions\Domain\Units;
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
        'calculatedmulti' => 'Calculada de opción múltiple',
        'randomsamatch' => 'Emparejamiento aleatorio', 'ddimageortext' => 'Arrastrar sobre una imagen', 'ddmarker' => 'Arrastrar marcadores',
        'description' => 'Descripción, que es solo un texto', 'random' => 'Aleatoria',
    ];

    private MoodleText $read;

    private function __construct()
    {
        $this->read = new MoodleText;
    }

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
        [$path, $unit, $topic, $number] = [[], '', '', 0];
        foreach ($document->documentElement->childNodes as $node) {
            if (! $node instanceof DOMElement || $node->nodeName !== 'question') {
                continue;
            }
            if ($node->getAttribute('type') === 'category') {
                $path = self::path(self::inner($node, 'category'));
                [$unit, $topic] = self::category($path);

                continue;
            }
            $found[] = (new self)->found(++$number, $node, $topic, $unit)->with(['path' => $path]);
            if ($number > ImportQuestions::MAX) {
                break;
            }
        }

        return $found;
    }

    /**
     * La materia y el tema: las dos de más adentro.
     *
     * @param  list<string>  $parts
     * @return array{string, string}
     */
    public static function category(array $parts): array
    {
        return [$parts[count($parts) - 2] ?? '', $parts[count($parts) - 1] ?? ''];
    }

    /** @return list<string> todas, de afuera hacia adentro */
    public static function path(string $path): array
    {
        // Una barra dentro de un nombre viene doble
        $parts = array_map(fn (string $p): string => Str::squish(str_replace("\0", '/', $p)), explode('/', str_replace('//', "\0", $path)));
        $parts = array_values(array_filter($parts, fn (string $p): bool => $p !== '' && $p !== 'top' && preg_match('/^\$.*\$$/', $p) !== 1));

        // Moodle le pone un nombre a la categoría del curso: «Por defecto en Matemática»
        $parts = array_map(fn (string $p): string => trim((string) preg_replace('/^(?:por defecto en|valor por defecto para|default for)\s+(?=\S)/iu', '', $p)), $parts);

        return array_map(fn (string $p): string => Str::limit($p, 150, ''), $parts);
    }

    private function found(int $number, DOMElement $q, string $topic, string $unit): Found
    {
        $before = $this->before($q);
        try {
            $data = $this->data($q);
            $stem = match ($data['kind']) {
                'tf' => $data['content']['statements'][0]['text'],
                'drag_words' => FormulaText::outside($data['content']['text'], fn (string $t): string => (string) preg_replace('/\[[^\]]*\]/', '_____', $t)),
                default => $data['stem'],
            };

            return new Found($number, Found::nameOf($stem), $topic, $unit, null, $data, array_values(array_unique($this->read->notes)),
                before: in_array(PeopleList::NOTE, $this->read->notes, true) ? '' : mb_substr($before, 0, 600), kept: array_values(array_unique($this->read->kept)), pictures: $this->read->pictures());
        } catch (NotConverted $e) {
            $people = in_array(PeopleList::NOTE, $this->read->notes, true);

            // Nunca el nombre que le puso Moodle: casi siempre viene cortado
            return new Found($number, ($people ? '' : Found::nameOf(explode("\n", $before)[0])) ?: 'Sin enunciado', $topic, $unit, notes: $people ? [PeopleList::NOTE] : [], error: $e->getMessage(), before: $people ? '' : mb_substr($before, 0, 4000));
        }
    }

    /** Cómo venía, y sus opciones escritas en el formato fácil: así se puede corregir ahí mismo. */
    private function before(DOMElement $q): string
    {
        $text = MoodleText::raw(self::inner($q, 'questiontext'));
        foreach (in_array($q->getAttribute('type'), ['multichoice', 'truefalse'], true) ? self::children($q, 'answer') : [] as $answer) {
            $text .= "\n".((float) $answer->getAttribute('fraction') > 0 ? '* ' : '- ').Str::squish(MoodleText::raw(self::inner($answer, 'text')));
        }

        return $text;
    }

    /** @return array{kind: string, stem: string, hint: string, explanation: string, content: array<string, mixed>} */
    private function data(DOMElement $q): array
    {
        $type = $q->getAttribute('type');
        [$kind, $stem, $content] = match ($type) {
            'multichoice' => $this->choice($q, $this->stem($q)),
            'truefalse' => $this->trueFalse($q, $this->stem($q, rich: false)),
            'numerical' => $this->number($q, $this->stem($q)),
            'calculated', 'calculatedsimple' => $this->calculated($q),
            'shortanswer' => $this->shortAnswer($q, $this->stem($q)),
            'matching', 'ddmatch' => $this->matching($q, $this->stem($q)),
            'essay' => $this->essay($q, $this->stem($q)),
            'ddwtos' => $this->gaps($q, 'dragbox'),
            'gapselect' => $this->gaps($q, 'selectoption'),
            'multianswer', 'cloze' => $this->cloze($q),
            default => throw new NotConverted('No se trae este tipo: '.(self::UNSUPPORTED[$type] ?? "«{$type}»").'.'),
        };

        // No se inventa: si no la traía, queda vacía y se ofrece escribirla
        $explanation = $this->text($q, 'generalfeedback', rich: true);
        if ($explanation === '' && $kind !== 'essay') {
            $this->read->notes[] = QuestionText::NO_REASON;
        }

        return ['kind' => $kind, 'stem' => $stem, 'hint' => $this->text($q, 'hint', rich: true), 'explanation' => $explanation, 'content' => $content];
    }

    /**
     * El enunciado, con sus imágenes.
     *
     * @param  (\Closure(string): string)|null  $swap  un cambio sobre el texto original
     */
    private function stem(DOMElement $q, bool $rich = true, ?\Closure $swap = null): string
    {
        $holder = self::children($q, 'questiontext')[0] ?? null;
        $text = $holder === null ? '' : self::content($holder);
        $files = [];
        foreach ($holder === null ? [] : self::children($holder, 'file') as $file) {
            $files[$file->getAttribute('name')] = $file->textContent;
            if (! str_contains(rawurldecode($text), $file->getAttribute('name'))) {
                $this->read->notes[] = "Traía el archivo «{$file->getAttribute('name')}», que su texto no muestra, y no se trae.";
            }
        }

        return $this->read->stem($swap === null ? $text : $swap($text), $files, $rich);
    }

    /** @return array{string, string, array<string, mixed>} */
    private function choice(DOMElement $q, string $stem): array
    {
        $one = self::inner($q, 'single') !== 'false';
        $options = [];
        foreach (self::children($q, 'answer') as $answer) {
            $fraction = (float) $answer->getAttribute('fraction');
            if ($one && $fraction > 0 && $fraction < 100) {
                $this->read->notes[] = 'Una opción daba parte del puntaje. Aquí cuenta solo la correcta.';
            }
            $options[] = ['text' => $this->text($answer), 'correct' => $one ? $fraction >= 100 : $fraction > 0, 'feedback' => $this->text($answer, 'feedback')];
        }

        return [$one ? 'single' : 'multi', $stem, OptionOrder::content($options)];
    }

    /** @return array{string, string, array<string, mixed>} */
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

        return ['tf', '¿Verdadero o falso?', ['statements' => [['text' => MoodleText::unmarked($stem), 'value' => $value, 'feedback' => $feedback]]]];
    }

    /** @return array{string, string, array<string, mixed>} */
    private function number(DOMElement $q, string $stem): array
    {
        $right = array_values(array_filter(self::children($q, 'answer'), fn (DOMElement $a): bool => (float) $a->getAttribute('fraction') >= 100));
        if (count($right) > 1 || count(self::children($q, 'answer')) > count($right)) {
            $this->read->notes[] = 'Tenía más de un número con puntaje. Se trajo el primero correcto.';
        }
        if ($right === []) {
            throw new NotConverted('No dice cuál es la respuesta correcta.');
        }
        $value = $this->text($right[0], plainText: true);
        $tolerance = self::inner($right[0], 'tolerance');
        $unit = self::unit($q);
        if ($unit === '') {
            return ['numeric', $stem, ['value' => $value, 'tolerance' => $tolerance]];
        }

        // En Moodle el margen va en la misma unidad; aquí, en porcentaje
        $size = is_numeric($value) ? abs((float) $value) : 0.0;
        $percent = $size > 0 ? round((float) $tolerance / $size * 100, 6) : 100.0;
        if (Units::read($unit) === null || $percent > 50) {
            $this->read->notes[] = "La unidad «{$unit}» pasó a la pregunta: el alumno escribe solo el número.";

            return ['numeric', "$stem (en $unit)", ['value' => $value, 'tolerance' => $tolerance]];
        }
        $this->read->kept[] = 'UNIT';

        return ['quantity', $stem, ['variables' => [], 'rules' => '', 'formula' => Formula::show((float) $value, 15), 'unit' => $unit, 'others' => [], 'tolerance' => $percent]];
    }

    /** La que vale 1: las demás son la misma en otra escala. */
    private static function unit(DOMElement $q): string
    {
        $holder = self::children($q, 'units')[0] ?? null;
        $units = $holder === null ? [] : self::children($holder, 'unit');
        $unit = array_find($units, fn (DOMElement $u): bool => (float) self::inner($u, 'multiplier') === 1.0) ?? $units[0] ?? null;

        return $unit === null ? '' : Str::squish(html_entity_decode(self::inner($unit, 'unit_name'), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    }

    /** @return array{string, string, array<string, mixed>} */
    private function calculated(DOMElement $q): array
    {
        $answers = self::children($q, 'answer');
        if (count($answers) !== 1) {
            throw new NotConverted('Es una calculada con más de una respuesta.');
        }
        $sets = [];
        $holder = self::children($q, 'dataset_definitions')[0] ?? null;
        foreach ($holder === null ? [] : self::children($holder, 'dataset_definition') as $set) {
            $items = self::children($set, 'dataset_items')[0] ?? null;
            $sets[] = ['name' => self::inner($set, 'name'), 'min' => self::inner($set, 'minimum'), 'max' => self::inner($set, 'maximum'), 'decimals' => max(0, min(4, (int) self::inner($set, 'decimals'))),
                'values' => array_map(fn (DOMElement $i): float => (float) self::inner($i, 'value'), $items === null ? [] : self::children($items, 'dataset_item'))];
        }
        $calculated = Calculated::of($sets);
        $formula = $calculated->formula(self::inner($answers[0], 'text'));
        $stem = $this->stem($q, swap: $calculated->text(...));

        $tolerance = 1.0;
        if (self::inner($answers[0], 'tolerancetype') === '1') {
            $tolerance = round((float) self::inner($answers[0], 'tolerance') * 100, 6);
        } else {
            $this->read->notes[] = 'Su margen de error no era un porcentaje. Se puso 1 %: revísalo.';
        }
        $unit = self::unit($q);
        if ($unit !== '' && Units::read($unit) === null) {
            $this->read->notes[] = "La unidad «{$unit}» pasó a la pregunta: el alumno escribe solo el número.";
            [$stem, $unit] = ["$stem (en $unit)", ''];
        }
        $this->read->kept = [...$this->read->kept, 'VARIABLES', ...($unit === '' ? [] : ['UNIT'])];

        return ['quantity', $stem, ['variables' => $calculated->variables, 'rules' => '', 'formula' => $formula, 'unit' => $unit, 'others' => [], 'tolerance' => $tolerance]];
    }

    /** @return array{string, string, array<string, mixed>} */
    private function shortAnswer(DOMElement $q, string $stem): array
    {
        $accepted = [];
        foreach (self::children($q, 'answer') as $answer) {
            $text = $this->text($answer, plainText: true);
            if ((float) $answer->getAttribute('fraction') < 100) {
                if ((float) $answer->getAttribute('fraction') > 0) {
                    $this->read->notes[] = 'Una respuesta daba parte del puntaje y no se trajo.';
                }

                continue;
            }
            // En Moodle, * vale por cualquier texto
            if (preg_match('/(?<!\\\\)\*/', $text) === 1) {
                $this->read->notes[] = 'Una respuesta usaba «*» para aceptar cualquier texto. Escribe todas las que valen.';
                $text = Str::squish((string) preg_replace('/(?<!\\\\)\*/', '', $text));
            }
            $text = str_replace('\*', '*', $text);
            if ($text !== '') {
                $accepted[] = $text;
            }
        }

        return ['short_text', $stem, ['accepted' => array_values(array_unique($accepted)), 'case_sensitive' => self::inner($q, 'usecase') === '1']];
    }

    /** @return array{string, string, array<string, mixed>} */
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

        return ['match', $stem, ['pairs' => $pairs, 'extras' => $extras]];
    }

    /** @return array{string, string, array<string, mixed>} */
    private function essay(DOMElement $q, string $stem): array
    {
        $this->read->notes[] = 'Escribe con qué criterios la vas a calificar.';
        $words = fn (string $tag): ?int => ($n = (int) self::inner($q, $tag)) > 0 ? $n : null;

        return ['essay', $stem, [
            'min_words' => $words('minwordlimit'), 'max_words' => $words('maxwordlimit'),
            'criteria' => [['text' => 'Responde lo que se pide', 'points' => max(1, min(20, (int) round((float) self::inner($q, 'defaultgrade'))))]],
            'model_answer' => $this->text($q, 'graderinfo', rich: true),
        ]];
    }

    /**
     * «El [[1]] tiene [[2]]», con las palabras aparte.
     *
     * @return array{string, string, array<string, mixed>}
     */
    private function gaps(DOMElement $q, string $tag): array
    {
        $words = array_map(fn (DOMElement $box): string => $this->text($box), self::children($q, $tag));
        $used = [];
        $text = $this->stem($q, rich: false, swap: function (string $text) use ($words, &$used): string {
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
     * @return array{string, string, array<string, mixed>}
     */
    private function cloze(DOMElement $q): array
    {
        $used = $words = [];
        $text = $this->stem($q, rich: false, swap: function (string $text) use (&$used, &$words): string {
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
     * @return array{string, string, array<string, mixed>}
     */
    private function filled(string $text, array $used, array $words): array
    {
        if ($used === []) {
            throw new NotConverted('No tiene espacios para completar.');
        }
        $extras = array_values(array_unique(array_filter(array_diff($words, $used), fn (string $w): bool => $w !== '')));
        if (count($extras) > 6) {
            $this->read->notes[] = 'Tenía más de 6 palabras que sobran. Se trajeron las primeras.';
        }
        $this->read->notes[] = 'Aquí los espacios se completan con palabras de una sola lista. Revisa que cada una tenga un solo lugar.';
        // En una fórmula los corchetes se quedan: \sqrt[3]{x}
        $text = FormulaText::outside(MoodleText::unmarked($text), fn (string $t): string => strtr($t, ['[' => '(', ']' => ')', "\1" => '[', "\2" => ']']));

        return ['drag_words', 'Completa el texto.', ['text' => $text, 'distractors' => array_slice($extras, 0, 6)]];
    }

    /**
     * El texto de un elemento, como se escribe aquí.
     *
     * @param  bool  $rich  si ese lugar muestra negritas
     * @param  bool  $plainText  si es una respuesta que se compara letra por letra
     */
    private function text(DOMElement $parent, ?string $child = null, bool $rich = false, bool $plainText = false): string
    {
        $holder = $child === null ? $parent : (self::children($parent, $child)[0] ?? null);
        $text = $holder === null ? '' : self::content($holder);

        return $plainText ? Str::squish(html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8')) : $this->read->read($text, $rich);
    }

    /** Lo que lleva dentro su «text», sin recortar. */
    private static function content(DOMElement $holder): string
    {
        $text = self::children($holder, 'text')[0] ?? null;

        return $text === null ? '' : $text->textContent;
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
