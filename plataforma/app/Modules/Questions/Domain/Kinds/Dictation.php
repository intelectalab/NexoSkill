<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\PlainText;
use Random\Randomizer;

/** Dictado. Cuenta las palabras bien escritas y en su orden; las tildes importan, las mayúsculas y los signos no. */
final class Dictation implements Kind
{
    use Common;
    use Listening;

    private const int MAX_LETTERS = 2000;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [...self::AUDIO_RULES, 'text' => ['required', 'string', 'max:'.self::MAX_LETTERS]],
            [...self::AUDIO_MESSAGES, 'text.*' => 'Escribe lo que dice el audio, de hasta 2000 letras.']);
        if (self::words($clean['text']) === []) {
            self::fail('text', 'Escribe lo que dice el audio, con palabras.');
        }

        return new Built(['audio' => self::audio($clean)], ['text' => self::text($clean['text'])]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['audio' => $prompt['audio'], 'text' => $secret['text']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['audio' => $prompt['audio']['id']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $text = $response['text'] ?? '';
        if (! is_string($text)) {
            throw InvalidResponse::foreign();
        }
        if (mb_strlen($text) > 2 * self::MAX_LETTERS) {
            throw new InvalidResponse('Tu respuesta es muy larga: escribe solo lo que oyes.');
        }

        return self::words($text) === [] ? null : ['text' => trim($text)];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        [$expected, $given] = [self::words($secret['text']), self::words($response['text'])];
        // La serie más larga de palabras iguales y en el mismo orden: saltarse una no arruina las que siguen
        $row = array_fill(0, count($given) + 1, 0);
        foreach ($expected as $word) {
            $before = $row;
            foreach ($given as $i => $other) {
                $row[$i + 1] = $word === $other ? $before[$i] + 1 : max($row[$i], $before[$i + 1]);
            }
        }

        // Escribir de más también resta: si no, bastaría con llenar la hoja
        return $row[count($given)] / max(count($expected), count($given));
    }

    public function solution(array $secret): array
    {
        return ['text' => $secret['text']];
    }

    /** @return list<string> */
    private static function words(string $text): array
    {
        preg_match_all(PlainText::WORD, PlainText::fold($text, false, true), $found);

        return $found[0];
    }
}
