<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Clued;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Letters;
use App\Modules\Questions\Domain\PlainText;
use Illuminate\Validation\Rule;
use Random\Randomizer;

/**
 * Ruleta de palabras: una palabra por letra, con su pista. «Pasapalabra» deja la letra para el final. Las letras sin palabra
 * no aparecen. Las tildes y las mayúsculas no cuentan como error; la eñe sí es otra letra.
 */
final class WordWheel implements Clued, Game
{
    use Clues, Played, Timed;

    private const string ALPHABET = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'words' => ['required', 'array', 'list', 'min:3', 'max:27'],
            'words.*.word' => ['required', 'string', Letters::rule(2, 20)],
            'words.*.has' => ['nullable', 'string', 'regex:/^\s*[\p{L}]?\s*$/u'],
            'words.*.clue' => ['required_without:content.words.*.media', 'nullable', 'string', 'max:200'],
            'words.*.media' => ['nullable', 'array'],
            'seconds' => ['nullable', Rule::in(self::SECONDS)],
        ], [
            'words.*' => 'Escribe de 3 a 27 palabras, una por letra.',
            'words.*.word.*' => 'Una sola palabra, de 2 a 20 letras y sin espacios.',
            'words.*.has.*' => 'Escribe una sola letra.',
            'words.*.clue.*' => 'Escribe la pista, de hasta 200 letras, o ponle una imagen, un audio o un video.',
            'seconds.*' => 'Elige el tiempo de la lista.',
        ]);

        $rows = $taken = [];
        foreach (array_values($clean['words']) as $i => $row) {
            $letters = Letters::of($row['word']);
            $has = Letters::join((string) ($row['has'] ?? ''));
            $letter = $has === '' ? $letters[0] : $has;
            if (! str_contains(self::ALPHABET, $letter)) {
                self::fail("words.$i.word", 'Usa letras del abecedario.');
            }
            if (! in_array($letter, $letters, true)) {
                self::fail("words.$i.has", "Esta palabra no contiene la $letter.");
            }
            if (isset($taken[$letter])) {
                self::fail("words.$i.word", "Ya hay una palabra para la $letter. Cambia esta, o elige otra letra que contenga.");
            }
            $taken[$letter] = true;
            $clue = self::text($row['clue'] ?? null);
            $media = self::media($row['media'] ?? null, "words.$i.media");
            if ($clue === '' && $media === []) {
                self::fail("words.$i.clue", 'Escribe la pista, o ponle una imagen, un audio o un video.');
            }
            if (in_array(PlainText::fold($row['word'], false, false), preg_split('/[^\p{L}]+/u', PlainText::fold($clue, false, false)) ?: [], true)) {
                self::fail("words.$i.clue", 'La pista dice la respuesta.');
            }
            $rows[] = ['id' => $ids->next(), 'letter' => $letter, 'has' => $has !== '', 'word' => self::text($row['word']), 'clue' => $clue, ...($media === [] ? [] : ['media' => $media])];
        }

        $seconds = $clean['seconds'] ?? null;

        return new Built(['total' => count($rows), 'seconds' => $seconds === null ? null : (int) $seconds], ['words' => $rows]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['words' => array_map(fn (array $w): array => ['word' => $w['word'], 'has' => $w['has'] ? $w['letter'] : '', 'clue' => $w['clue'], ...(isset($w['media']) ? ['media' => $w['media']] : [])], $secret['words']), 'seconds' => $prompt['seconds']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total'], 'seconds' => $prompt['seconds']];
    }

    public function answers(array $prompt, array $secret): array
    {
        return array_column($secret['words'], 'word', 'id');
    }

    /** En «queue», las que faltan: la primera es la que toca. «closed» dice cuáles acertó y cuáles no. */
    public function start(array $secret, int $seed): array
    {
        return ['started' => null, 'queue' => self::order($secret), 'closed' => [], 'last' => null, 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        if (($move['stop'] ?? false) === true) {
            return [...$state, 'over' => true];
        }
        if (self::waits($prompt, $state)) {
            return ($move['start'] ?? false) === true ? [...$state, 'started' => $now] : throw InvalidResponse::foreign();
        }
        $late = self::late($prompt, $state, $now);
        if ($late !== null && $late > self::GRACE) {
            return [...$state, 'over' => true];
        }
        $at = $state['queue'][0];
        $rest = array_slice($state['queue'], 1);
        if (($move['pass'] ?? false) === true) {
            return [...$state, 'queue' => [...$rest, $at], 'last' => null, 'over' => $late !== null && $late >= 0];
        }
        $said = $move['say'] ?? null;
        if (! is_string($said) || mb_strlen($said) > 100) {
            throw InvalidResponse::foreign();
        }
        if (trim($said) === '') {
            throw new InvalidResponse('Escribe la palabra o toca «Pasapalabra».');
        }
        $right = Letters::join($said) === Letters::join($secret['words'][$at]['word']);

        return [...$state, 'queue' => $rest, 'closed' => [...$state['closed'], "w$at" => $right], 'last' => ['at' => $at, 'right' => $right], 'over' => $rest === [] || ($late !== null && $late >= 0)];
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        $waits = self::waits($prompt, $state);
        $at = $state['over'] || $waits ? null : $state['queue'][0];
        $word = $at === null ? null : $secret['words'][$at];
        $last = $state['last'];

        return [
            'letters' => array_map(fn (int $i): array => ['letter' => $secret['words'][$i]['letter'], 'state' => match (true) {
                isset($state['closed']["w$i"]) => $state['closed']["w$i"] === true ? 'right' : 'wrong', $i === $at => 'now', default => 'left',
            }], self::order($secret)),
            'waits' => $waits,
            'clue' => $word === null ? null : ['letter' => $word['letter'], 'has' => $word['has'], 'text' => $word['clue'], ...self::shownMedia($word)],
            'hits' => count(array_filter($state['closed'])), 'misses' => count($state['closed']) - count(array_filter($state['closed'])), 'pending' => count($state['queue']),
            // Esa letra ya se cerró: ahora sí se dice cuál era
            'last' => $last === null ? null : ['letter' => $secret['words'][$last['at']]['letter'], 'word' => $secret['words'][$last['at']]['word'], 'right' => $last['right']],
            'left' => self::left($prompt, $state, $now),
        ];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return count(array_filter($response['closed'])) / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        return ['words' => array_map(fn (int $i): array => ['letter' => $secret['words'][$i]['letter'], 'word' => $secret['words'][$i]['word'], 'clue' => $secret['words'][$i]['clue']], self::order($secret))];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @return list<int> en el orden del abecedario, con la eñe después de la ene
     */
    private static function order(array $secret): array
    {
        /** @var list<array{letter: string}> $words */
        $words = $secret['words'];
        $order = array_keys($words);
        usort($order, fn (int $a, int $b): int => mb_strpos(self::ALPHABET, $words[$a]['letter']) <=> mb_strpos(self::ALPHABET, $words[$b]['letter']));

        return $order;
    }
}
