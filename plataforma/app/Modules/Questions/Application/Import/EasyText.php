<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\OptionOrder;

/**
 * Lee el formato fácil: una línea vacía separa las preguntas, las opciones empiezan con guion y la correcta, con
 * asterisco. También Aiken, el de «A.» y «ANSWER: A». Si falta la correcta lo dice con su línea: nunca la elige.
 */
final class EasyText
{
    private const string LOOSE = 'Esta línea quedó suelta. Si sigue a la opción de arriba, únelas; si es otra pregunta, deja antes una línea vacía.';

    /** @var list<Found> */
    private array $found = [];

    private string $topic = '';

    private string $case = '';

    private bool $inCase = false;

    /** @var array{line: int, raw: list<string>, stem: list<string>, options: list<array{text: string, correct: bool}>, pairs: list<array{left: string, right: string}>, answer: string|null, value: bool|null, why: string, letters: bool, loose: bool, notes: list<string>, error: string, at: int|null}|null */
    private ?array $now = null;

    /** @return list<Found> */
    public static function read(string $text): array
    {
        return (new self)->all(explode("\n", $text));
    }

    /**
     * @param  list<string>  $lines
     * @return list<Found>
     */
    private function all(array $lines): array
    {
        foreach ($lines as $i => $line) {
            $line = trim((string) preg_replace('/[\s\x{00A0}]+/u', ' ', $line));
            if ($line === '') {
                if (! $this->goesOn($lines, $i)) {
                    $this->close();
                }
            } else {
                $this->line(FormulaText::normal($line), $i + 1);
            }
            if (count($this->found) > ImportQuestions::MAX) {
                break;
            }
        }
        $this->close();

        return $this->found;
    }

    /**
     * En Aiken, a veces hay una línea vacía entre la pregunta y sus opciones.
     *
     * @param  list<string>  $lines
     */
    private function goesOn(array $lines, int $at): bool
    {
        if ($this->now === null || $this->now['stem'] === [] || ! ($this->now['letters'] || $this->now['options'] === [])) {
            return false;
        }
        $next = '';
        for ($i = $at + 1; $i < count($lines) && $next === ''; $i++) {
            $next = trim($lines[$i]);
        }

        return $this->letter($next) !== null || ($this->now['letters'] && preg_match('/^(?:ANSWER|RESPUESTA)\s*:/iu', $next) === 1);
    }

    /** El texto de la opción, si la línea empieza con la letra que sigue. */
    private function letter(string $line): ?string
    {
        if (preg_match('/^([A-Z])[.)](?:\s*(.*))?$/u', $line, $m) !== 1 || ord($m[1]) - 65 !== count($this->now['options'] ?? [])) {
            return null;
        }

        return $m[2] ?? '';
    }

    private function line(string $line, int $number): void
    {
        if (preg_match('/^tema\s*:\s*(.*)$/iu', $line, $m) === 1) {
            $this->close();
            $this->topic = $m[1];

            return;
        }
        if (preg_match('/^caso\s*:\s*(.*)$/iu', $line, $m) === 1) {
            $this->close();
            [$this->case, $this->inCase] = [$m[1], true];

            return;
        }
        if (preg_match('/^fin del caso\.?$/iu', $line) === 1) {
            $this->close();
            [$this->case, $this->inCase] = ['', false];

            return;
        }
        if ($this->inCase) {
            $this->case = trim("$this->case\n$line");

            return;
        }

        if (preg_match('/^(?:ANSWER|RESPUESTA)\s*:\s*(.*)$/iu', $line, $m) === 1 && ($this->now['letters'] ?? true)) {
            $this->start($number, $line);
            $this->answer(trim($m[1], " .)\t"), $number);
            $this->close();

            return;
        }
        // El asterisco vale con o sin espacio; dos seguidos son una negrita
        if (preg_match('/^(?:([-–•·○▪])(?:\s+|(?=\p{L}))|(\*)(?!\*)\s*)(.*)$/u', $line, $m) === 1) {
            $this->start($number, $line);
            [$text, $marked] = $this->unmarked($m[3]);
            $end = preg_match('/^(.*?)\s*(?<!\*)\*$/u', $text, $star) === 1;
            $this->now['options'][] = ['text' => $end ? $star[1] : $text, 'correct' => $marked || $m[2] === '*' || $end];

            return;
        }
        if ($this->now !== null && $this->now['stem'] !== []) {
            $text = $this->now['options'] === [] || $this->now['letters'] ? $this->letter($line) : null;
            if ($text !== null) {
                $letter = $line[0];
                $clean = (string) preg_replace('/^'.$letter.'[.)]\s*/i', '', $text);
                if ($clean !== $text) {
                    $this->now['notes'][] = "La opción $letter traía su letra dos veces. Se quitó una.";
                }
                $this->start($number, $line);
                $this->now['letters'] = true;
                [$clean, $marked] = $this->unmarked($clean);
                $end = preg_match('/^(.+?)\s*(?<!\*)\*$/u', $clean, $star) === 1;
                $this->now['options'][] = ['text' => $end ? $star[1] : $clean, 'correct' => $marked || $end];

                return;
            }
            if (preg_match('/^>\s*(.*)$/u', $line, $m) === 1) {
                $this->start($number, $line);
                $this->now['why'] = trim($this->now['why'].' '.$m[1]);

                return;
            }
            if (preg_match('/^=\s*(.*)$/u', $line, $m) === 1 && $this->now['options'] === []) {
                $this->start($number, $line);
                $this->now['answer'] = $m[1];

                return;
            }
            if ($this->now['options'] === [] && preg_match('/^(.+?)\s*(?:->|→)\s*(.+)$/u', $line, $m) === 1) {
                $this->start($number, $line);
                $this->now['pairs'][] = ['left' => $m[1], 'right' => $m[2]];

                return;
            }
            if ($this->now['options'] === [] && $this->now['value'] === null && preg_match('/^(verdadero|falso)\.?$/iu', $line) === 1) {
                $this->start($number, $line);
                $this->now['value'] = mb_strtolower($line[0]) === 'v';

                return;
            }
            if ($this->now['options'] !== [] || $this->now['pairs'] !== [] || $this->now['answer'] !== null || $this->now['value'] !== null || $this->now['why'] !== '') {
                // Faltó la línea vacía. Si al final no resulta una pregunta completa, se dice
                $this->close();
                $this->start($number, $line);
                $this->now['loose'] = true;
                $this->now['stem'][] = $line;

                return;
            }
        }
        $this->start($number, $line);
        $this->now['stem'][] = $line;
    }

    /**
     * Lo que un Word dice sin escribirlo: cuál va en negrita, resaltada o de color, y si algo no cuadra.
     *
     * @return array{string, bool} el texto, y si es la correcta
     */
    private function unmarked(string $text): array
    {
        assert($this->now !== null);
        if (str_contains($text, QuestionWord::DOUBTFUL)) {
            $this->now['error'] = 'Unas opciones están marcadas de una forma y otras de otra: negrita, color, resaltado o asterisco. Deja marcada solo la correcta.';
        } elseif (str_contains($text, QuestionWord::MISPLACED)) {
            $this->now['error'] = 'En tu Word las letras de estas opciones no empiezan en A. Corrige su numeración y sube el archivo otra vez.';
        }

        return [trim((string) preg_replace('/[\x{E010}-\x{E013}]/u', '', $text)), str_contains($text, QuestionWord::MARKED)];
    }

    private function start(int $number, string $line): void
    {
        $this->now ??= ['line' => $number, 'raw' => [], 'stem' => [], 'options' => [], 'pairs' => [], 'answer' => null, 'value' => null, 'why' => '', 'letters' => false, 'loose' => false, 'notes' => [], 'error' => '', 'at' => null];
        $this->now['raw'][] = $line;
    }

    /** «ANSWER: B» */
    private function answer(string $letter, int $number): void
    {
        assert($this->now !== null);
        $at = preg_match('/^[A-Za-z]$/', $letter) === 1 ? ord(strtoupper($letter)) - 65 : -1;
        if ($this->now['error'] !== '') {
            // Lo que no cuadra en el Word se dice antes: con las letras corridas, la respuesta sería otra
        } elseif (($this->now['options'][$at]['text'] ?? '') === '') {
            $this->now['error'] = "«{$letter}» no es la letra de una opción con texto. Revisa cuál es la correcta.";
            $this->now['at'] = $number;
        } elseif (array_any($this->now['options'], fn (array $o, int $i): bool => $o['correct'] && $i !== $at)) {
            $this->now['error'] = 'Hay dos respuestas marcadas que no coinciden. Deja una sola.';
            $this->now['at'] = $number;
        } else {
            $this->now['options'][$at]['correct'] = true;
        }
        foreach ($this->now['options'] as $i => $option) {
            if ($option['text'] === '') {
                $this->now['notes'][] = 'La opción '.chr(65 + $i).' estaba vacía. Se quitó.';
            }
        }
        $this->now['options'] = array_values(array_filter($this->now['options'], fn (array $o): bool => $o['text'] !== ''));
    }

    private function close(): void
    {
        $this->inCase = false;
        $q = $this->now;
        $this->now = null;
        if ($q === null) {
            return;
        }
        $stem = trim(implode("\n", $q['stem']));
        [$kind, $content, $error, $notes] = $this->built($q, $stem);
        $error = $q['error'] !== '' ? $q['error'] : $error;
        $common = ['number' => count($this->found) + 1, 'name' => Found::nameOf($stem === '' ? implode(' ', $q['raw']) : $stem), 'topic' => $this->topic, 'before' => implode("\n", $q['raw']), 'line' => $error === '' ? $q['line'] : $q['at'] ?? $q['line']];
        if ($error !== '') {
            $this->found[] = new Found(...$common, error: $error);

            return;
        }
        if ($q['why'] === '' && $kind !== 'essay') {
            $notes[] = QuestionText::NO_REASON;
        }
        $this->found[] = new Found(...$common, data: [
            'kind' => $kind, 'stem' => $kind === 'tf' ? '¿Verdadero o falso?' : $stem, 'hint' => '', 'explanation' => $q['why'], 'content' => $content,
            ...($this->case === '' ? [] : ['case' => $this->case]),
        ], notes: [...$q['notes'], ...$notes], kept: str_contains($common['before'], '\\(') ? ['FORMULA'] : []);
    }

    /**
     * @param  array{line: int, raw: list<string>, stem: list<string>, options: list<array{text: string, correct: bool}>, pairs: list<array{left: string, right: string}>, answer: string|null, value: bool|null, why: string, letters: bool, loose: bool, notes: list<string>, error: string, at: int|null}  $q
     * @return array{string, array<string, mixed>, string, list<string>} tipo, contenido, error y avisos
     */
    private function built(array $q, string $stem): array
    {
        $error = fn (string $message): array => ['', [], $message, []];
        if ($stem === '') {
            return $error('Falta la pregunta antes de las opciones.');
        }
        if ($q['value'] !== null) {
            return ['tf', self::statement($stem, $q['value']), '', []];
        }
        if ($q['pairs'] !== []) {
            return count($q['pairs']) < 2 ? $error('Para relacionar se necesitan al menos dos parejas.') : ['match', ['pairs' => $q['pairs'], 'extras' => []], '', []];
        }
        if ($q['answer'] !== null) {
            $accepted = array_values(array_unique(array_filter(array_map(trim(...), explode('|', $q['answer'])), fn (string $t): bool => $t !== '')));
            if ($accepted === []) {
                return $error('Escribe la respuesta después de «=».');
            }

            return count($accepted) === 1 && preg_match('/^[-−]?\d+(?:[.,]\d+)?$/u', $accepted[0]) === 1
                ? ['numeric', ['value' => str_replace('−', '-', $accepted[0]), 'tolerance' => ''], '', []]
                : ['short_text', ['accepted' => $accepted], '', []];
        }
        if ($q['options'] === []) {
            return $q['loose'] ? $error(self::LOOSE) : ['essay', ['criteria' => [['text' => 'Responde lo que se pide', 'points' => 5]], 'model_answer' => $q['why']], '', ['Escribe con qué criterios la vas a calificar.']];
        }
        $correct = array_values(array_filter($q['options'], fn (array $o): bool => $o['correct']));
        if (count($q['options']) === 1) {
            return $error('Tiene una sola opción.');
        }
        if ($correct === []) {
            return $error($q['letters'] ? 'Falta decir cuál es la correcta: escribe debajo ANSWER: y su letra.' : 'No marcaste la correcta: pon un asterisco (*) en su línea.');
        }
        $texts = array_map(fn (array $o): string => rtrim(mb_strtolower($o['text']), '.'), $q['options']);
        if (count($correct) === 1 && count($texts) === 2 && array_diff($texts, ['verdadero', 'falso']) === [] && $texts[0] !== $texts[1]) {
            return ['tf', self::statement($stem, str_starts_with(mb_strtolower($correct[0]['text']), 'v')), '', []];
        }

        return [count($correct) > 1 ? 'multi' : 'single', OptionOrder::content(array_map(fn (array $o): array => [...$o, 'feedback' => ''], $q['options'])), '', []];
    }

    /** @return array<string, mixed> */
    private static function statement(string $text, bool $value): array
    {
        return ['statements' => [['text' => $text, 'value' => $value, 'feedback' => '']]];
    }
}
