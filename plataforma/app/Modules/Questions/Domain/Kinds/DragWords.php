<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Completar espacios. El docente escribe «El corazón tiene [cuatro] cavidades» y palabras que sobran. */
final class DragWords implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'text' => ['required', 'string', 'max:4000'],
            'distractors' => ['array', 'list', 'max:6'],
            'distractors.*' => ['required', 'string', 'max:80'],
        ], [
            'text.*' => 'Escribe el texto, de hasta 4000 letras.',
            'distractors.*' => 'Escribe esta palabra o quítala. Puedes poner hasta 6, de 80 letras cada una.',
        ]);

        $parts = preg_split('/\[([^\[\]]*)\]/u', trim($clean['text']), flags: PREG_SPLIT_DELIM_CAPTURE) ?: [];
        $segments = $bank = $slots = [];
        foreach ($parts as $i => $part) {
            if ($i % 2 === 0) {
                if (preg_match('/[\[\]]/', $part) === 1) {
                    self::fail('text', 'Hay un corchete sin su pareja. Cada espacio va así: [palabra].');
                }
                if ($part !== '') {
                    $segments[] = $part;
                }

                continue;
            }
            $word = self::text($part);
            if ($word === '' || mb_strlen($word) > 80) {
                self::fail('text', 'Cada par de corchetes lleva una palabra dentro, de hasta 80 letras: [palabra].');
            }
            [$slot, $chip] = [$ids->next(), $ids->next()];
            $segments[] = ['slot' => $slot];
            $bank[] = ['id' => $chip, 'text' => $word];
            $slots[$slot] = $chip;
        }

        if ($slots === [] || count($slots) > 10) {
            self::fail('text', $slots === [] ? 'Encierra entre corchetes lo que el alumno debe completar: [palabra].' : 'Deja hasta 10 espacios.');
        }
        foreach ($clean['distractors'] ?? [] as $i => $text) {
            if (in_array(self::text($text), array_column($bank, 'text'), true)) {
                self::fail("distractors.$i", 'Esta palabra ya completa un espacio: no puede sobrar.');
            }
            $bank[] = ['id' => $ids->next(), 'text' => self::text($text)];
        }
        if (count(array_unique(array_column($bank, 'text'))) === 1) {
            self::fail('distractors', 'Agrega al menos una palabra que sobre: con una sola, la respuesta es obvia.');
        }

        return new Built(['segments' => $segments, 'bank' => Ids::scrambled($bank)], ['slots' => $slots]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        $texts = array_column($prompt['bank'], 'text', 'id');

        return [
            'text' => implode('', array_map(fn (string|array $s): string => is_string($s) ? $s : '['.$texts[$secret['slots'][$s['slot']]].']', $prompt['segments'])),
            'distractors' => array_values(array_diff_key($texts, array_flip($secret['slots']))),
        ];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return [
            'segments' => array_map(fn (string|array $s): string|array => is_string($s) ? $s : ['slot' => $s['slot']], $prompt['segments']),
            'bank' => array_map(fn (array $c): array => ['id' => $c['id'], 'text' => $c['text']], $random->shuffleArray($prompt['bank'])),
        ];
    }

    public function read(array $prompt, array $response): ?array
    {
        $slots = self::readMap($response['slots'] ?? null, array_column(array_filter($prompt['segments'], is_array(...)), 'slot'), self::idsOf($prompt['bank']));

        return $slots === null ? null : ['slots' => $slots];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::mapScore($secret['slots'], $response['slots'], $prompt['bank']);
    }

    public function solution(array $secret): array
    {
        return ['slots' => $secret['slots']];
    }
}
