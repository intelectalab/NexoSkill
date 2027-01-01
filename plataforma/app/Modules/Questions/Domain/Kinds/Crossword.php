<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Clued;
use App\Modules\Questions\Domain\CrosswordLayout;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Letters;
use App\Modules\Questions\Domain\PlainText;
use Random\Randomizer;

/** Crucigrama. El docente escribe palabras y pistas; el servidor las cruza. Vale por palabra completa. */
final class Crossword implements Clued, Kind
{
    use Clues, Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'words' => ['required', 'array', 'list', 'min:3', 'max:10'],
            'words.*.answer' => ['required', 'string', Letters::rule(2, 12)],
            'words.*.clue' => ['required_without:content.words.*.media', 'nullable', 'string', 'max:200'],
            'words.*.media' => ['nullable', 'array'],
        ], [
            'words.*' => 'Escribe de 3 a 10 palabras.',
            'words.*.answer.*' => 'Una sola palabra, de 2 a 12 letras y sin espacios.',
            'words.*.clue.*' => 'Escribe la pista, de hasta 200 letras, o ponle una imagen, un audio o un video.',
        ]);

        $letters = array_map(fn (array $w): array => Letters::of($w['answer']), array_values($clean['words']));
        self::distinct(array_map(fn (array $l): string => implode('', $l), $letters), 'words.%d.answer', 'Esta palabra está repetida.');
        $media = [];
        foreach ($clean['words'] as $i => $row) {
            $clue = self::text($row['clue'] ?? null);
            $media[$i] = self::media($row['media'] ?? null, "words.$i.media");
            if ($clue === '' && $media[$i] === []) {
                self::fail("words.$i.clue", 'Escribe la pista, o ponle una imagen, un audio o un video.');
            }
            if (in_array(PlainText::fold($row['answer'], false, false), preg_split('/[^\p{L}]+/u', PlainText::fold($clue, false, false)) ?: [], true)) {
                self::fail("words.$i.clue", 'La pista dice la respuesta.');
            }
        }

        assert($letters !== []);
        $layout = CrosswordLayout::arrange($letters, $ids->random());
        foreach (array_keys($letters) as $i) {
            if (! isset($layout['places'][$i])) {
                self::fail("words.$i.answer", 'No comparte letras con las demás de una forma que quepa. Cámbiala o quítala.');
            }
        }

        // Se numeran de arriba abajo y de izquierda a derecha, como en cualquier crucigrama
        $order = array_keys($layout['places']);
        usort($order, fn (int $a, int $b): int => [$layout['places'][$a]['row'], $layout['places'][$a]['col'], $layout['places'][$a]['down']] <=> [$layout['places'][$b]['row'], $layout['places'][$b]['col'], $layout['places'][$b]['down']]);
        $entries = $answers = $numbers = $written = [];
        foreach ($order as $i) {
            $place = $layout['places'][$i];
            $numbers["{$place['row']},{$place['col']}"] ??= count($numbers) + 1;
            $entries[] = ['id' => $id = $ids->next(), ...$place, 'number' => $numbers["{$place['row']},{$place['col']}"], 'length' => count($letters[$i]), 'text' => self::text($clean['words'][$i]['clue'] ?? null), ...($media[$i] === [] ? [] : ['media' => $media[$i]])];
            $answers[$id] = implode('', $letters[$i]);
            $written[$i] = ['id' => $id, 'answer' => self::text($clean['words'][$i]['answer'])];
        }
        ksort($written);

        return new Built(['rows' => $layout['rows'], 'cols' => $layout['cols'], 'entries' => $entries], ['answers' => $answers, 'written' => array_values($written)]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $clues = array_column($prompt['entries'], null, 'id');

        return ['words' => array_map(fn (array $w): array => ['answer' => $w['answer'], 'clue' => $clues[$w['id']]['text'], ...(isset($clues[$w['id']]['media']) ? ['media' => $clues[$w['id']]['media']] : [])], $secret['written'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['rows' => $prompt['rows'], 'cols' => $prompt['cols'], 'entries' => array_map(fn (array $e): array => [
            'id' => $e['id'], 'number' => $e['number'], 'row' => $e['row'], 'col' => $e['col'], 'down' => $e['down'], 'length' => $e['length'], 'text' => $e['text'], ...self::shownMedia($e),
        ], $prompt['entries'])];
    }

    public function answers(array $prompt, array $secret): array
    {
        return $secret['answers'];
    }

    public function read(array $prompt, array $response): ?array
    {
        $cells = $response['cells'] ?? [];
        if (! is_array($cells)) {
            throw InvalidResponse::foreign();
        }
        $known = array_merge(...array_map(self::cellsOf(...), $prompt['entries']));
        $clean = [];
        foreach ($cells as $cell => $letter) {
            if (! in_array($cell, $known, true) || ! is_string($letter)) {
                throw InvalidResponse::foreign();
            }
            if (trim($letter) === '') {
                continue;
            }
            if (preg_match('/^\p{L}$/u', $letter) !== 1) {
                throw new InvalidResponse('Escribe una sola letra en cada casilla.');
            }
            $clean[$cell] = Letters::join($letter);
        }

        return $clean === [] ? null : ['cells' => $clean];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $complete = array_filter($prompt['entries'], fn (array $e): bool => implode('', array_map(fn (string $c): string => $response['cells'][$c] ?? ' ', self::cellsOf($e))) === $secret['answers'][$e['id']]);

        return count($complete) / count($prompt['entries']);
    }

    public function solution(array $secret): array
    {
        return ['answers' => $secret['answers']];
    }

    /**
     * @param  array<string, mixed>  $entry
     * @return list<string>
     */
    private static function cellsOf(array $entry): array
    {
        return CrosswordLayout::cells(['row' => $entry['row'], 'col' => $entry['col'], 'down' => $entry['down']], $entry['length']);
    }
}
