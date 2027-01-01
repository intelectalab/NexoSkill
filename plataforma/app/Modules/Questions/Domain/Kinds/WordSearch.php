<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Clued;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Letters;
use Random\Randomizer;

/** Sopa de letras. Con pista, el alumno deduce la palabra; sin pista, la ve y la busca. */
final class WordSearch implements Clued, Kind
{
    use Clues, Common;

    /** Más casillas por lado no se pueden tocar bien en un teléfono. */
    private const int MAX_SIDE = 12;

    /** Horizontal, vertical y las dos diagonales; siempre de izquierda a derecha o de arriba abajo. */
    private const array DIRECTIONS = [[0, 1], [1, 0], [1, 1], [-1, 1]];

    private const string FILLER = 'AAAEEEEIIOOOUBCDDFGHJLLMNNÑPQRRSSTTVZ';

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'words' => ['required', 'array', 'list', 'min:2', 'max:8'],
            'words.*.word' => ['required', 'string', Letters::rule(3, 10)],
            'words.*.clue' => ['nullable', 'string', 'max:200'],
            'words.*.media' => ['nullable', 'array'],
        ], [
            'words.*' => 'Escribe de 2 a 8 palabras.',
            'words.*.word.*' => 'Una sola palabra, de 3 a 10 letras y sin espacios.',
            'words.*.clue.*' => 'La pista admite hasta 200 letras.',
        ]);

        $words = array_map(fn (array $w): string => Letters::join($w['word']), array_values($clean['words']));
        foreach ($words as $i => $word) {
            foreach ($words as $j => $other) {
                if ($i !== $j && (str_contains($other, $word) || str_contains(self::reversed($other), $word)) && ($word !== $other || $i > $j)) {
                    self::fail("words.$i.word", $word === $other ? 'Esta palabra está repetida.' : 'Esta palabra está dentro de otra: no se sabría cuál encontró.');
                }
            }
        }

        [$grid, $lines] = self::arrange($words, $ids->random());
        $clues = $secret = $written = [];
        foreach ($clean['words'] as $i => $row) {
            $id = $ids->next();
            $clue = self::text($row['clue'] ?? null);
            $media = self::media($row['media'] ?? null, "words.$i.media");
            // Sin pista, la palabra misma es lo que se muestra
            $shown = $clue === '' && $media === [];
            $clues[] = ['id' => $id, 'text' => $shown ? self::text($row['word']) : $clue, 'length' => mb_strlen($words[$i]), 'shown' => $shown, ...($media === [] ? [] : ['media' => $media])];
            $secret[$id] = $words[$i];
            $written[$id] = ['word' => self::text($row['word']), 'line' => $lines[$i]];
        }

        return new Built(['grid' => $grid, 'clues' => $clues], ['words' => $secret, 'written' => $written]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['words' => array_map(fn (array $c): array => ['word' => $secret['written'][$c['id']]['word'], 'clue' => $c['shown'] ? '' : $c['text'], ...(isset($c['media']) ? ['media' => $c['media']] : [])], $prompt['clues'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['grid' => $prompt['grid'], 'clues' => array_map(fn (array $c): array => ['id' => $c['id'], 'text' => $c['text'], 'length' => $c['length'], 'shown' => $c['shown'], ...self::shownMedia($c)], $prompt['clues'])];
    }

    public function answers(array $prompt, array $secret): array
    {
        return $secret['words'];
    }

    public function read(array $prompt, array $response): ?array
    {
        $found = $response['found'] ?? [];
        if ($found === []) {
            return null;
        }
        if (! is_array($found) || ! array_is_list($found)) {
            throw InvalidResponse::foreign();
        }
        // Sin este tope, bastaría con marcar la sopa entera
        if (count($found) > count($prompt['clues'])) {
            throw new InvalidResponse('Marcaste más palabras de las que hay. Quita alguna.');
        }

        return ['found' => array_map(fn (mixed $line): array => self::line($line, count($prompt['grid'])), $found)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        // Cuenta lo que se lee, en cualquier sentido: si el relleno formó otra vez la palabra, también vale
        $read = array_map(fn (mixed $line): string => self::readLine($prompt['grid'], self::line($line, count($prompt['grid']))), $response['found']);
        $hits = array_filter($secret['words'], fn (string $word): bool => in_array($word, $read, true) || in_array(self::reversed($word), $read, true));

        return count($hits) / count($secret['words']);
    }

    public function solution(array $secret): array
    {
        return ['words' => $secret['written']];
    }

    /** @return array{int, int, int, int} fila y columna donde empieza y donde termina */
    private static function line(mixed $line, int $side): array
    {
        if (! is_array($line) || ! array_is_list($line) || count($line) !== 4) {
            throw InvalidResponse::foreign();
        }
        foreach ($line as $n) {
            if (! is_int($n) || $n < 0 || $n >= $side) {
                throw InvalidResponse::foreign();
            }
        }
        [$dr, $dc] = [abs($line[2] - $line[0]), abs($line[3] - $line[1])];

        return $dr === 0 || $dc === 0 || $dr === $dc ? $line : throw InvalidResponse::foreign();
    }

    /**
     * @param  list<string>  $grid
     * @param  array{int, int, int, int}  $line
     */
    private static function readLine(array $grid, array $line): string
    {
        [$row, $col, $toRow, $toCol] = $line;
        $text = '';
        for ($i = 0, $steps = max(abs($toRow - $row), abs($toCol - $col)); $i <= $steps; $i++) {
            $text .= mb_substr($grid[$row + $i * ($toRow <=> $row)], $col + $i * ($toCol <=> $col), 1);
        }

        return $text;
    }

    /**
     * Prueba con la cuadrícula más chica y la agranda hasta que entren todas.
     *
     * @param  list<string>  $words
     * @return array{list<string>, array<int, array{int, int, int, int}>}
     */
    private static function arrange(array $words, Randomizer $random): array
    {
        $order = array_keys($words);
        usort($order, fn (int $a, int $b): int => mb_strlen($words[$b]) <=> mb_strlen($words[$a]));
        $side = max(6, mb_strlen($words[$order[0]]), (int) ceil(sqrt(1.6 * mb_strlen(implode('', $words)))));

        for ($attempt = 0; $attempt < 200; $attempt++) {
            $size = min(self::MAX_SIDE, $side + intdiv($attempt, 10));
            $cells = $lines = [];
            foreach ($order as $i) {
                $line = self::place(mb_str_split($words[$i]), $cells, $size, $random);
                if ($line === null) {
                    continue 2;
                }
                $lines[$i] = $line;
            }
            $filler = mb_str_split(self::FILLER);
            $grid = array_map(fn (int $r): string => implode('', array_map(fn (int $c): string => $cells["$r,$c"] ?? $filler[$random->getInt(0, count($filler) - 1)], range(0, $size - 1))), range(0, $size - 1));

            return [$grid, $lines];
        }

        self::fail('words', 'No caben todas las palabras. Quita alguna o usa palabras más cortas.');
    }

    /**
     * @param  list<string>  $letters
     * @param  array<string, string>  $cells
     * @return array{int, int, int, int}|null
     */
    private static function place(array $letters, array &$cells, int $size, Randomizer $random): ?array
    {
        $last = count($letters) - 1;
        for ($try = 0; $try < 80; $try++) {
            [$dr, $dc] = self::DIRECTIONS[$random->getInt(0, 3)];
            $row = $random->getInt($dr < 0 ? $last : 0, $size - 1 - ($dr > 0 ? $last : 0));
            $col = $random->getInt(0, $size - 1 - ($dc > 0 ? $last : 0));
            $new = [];
            foreach ($letters as $i => $letter) {
                $key = ($row + $dr * $i).','.($col + $dc * $i);
                if (($cells[$key] ?? $letter) !== $letter) {
                    continue 2;
                }
                $new[$key] = $letter;
            }
            $cells = [...$cells, ...$new];

            return [$row, $col, $row + $dr * $last, $col + $dc * $last];
        }

        return null;
    }

    private static function reversed(string $word): string
    {
        return implode('', array_reverse(mb_str_split($word)));
    }
}
