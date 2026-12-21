<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Decisiones con consecuencias: cada decisión lleva a otra escena, hasta un final. Un buen final vale todo;
 * uno regular, la mitad. Las escenas llegan de una en una.
 */
final class BranchedStory implements Game
{
    use Pictures, Played;

    private const array ENDINGS = ['good' => 1, 'fair' => 0.5, 'bad' => 0];

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'scenes' => ['required', 'array', 'list', 'min:3', 'max:20'],
            ...self::pictureRules('scenes.*.image'),
            'scenes.*.text' => ['required', 'string', 'max:1500'],
            'scenes.*.ending' => ['nullable', 'in:good,fair,bad'],
            'scenes.*.options' => ['nullable', 'array', 'list', 'max:4'],
            'scenes.*.options.*.text' => ['required', 'string', 'max:300'],
            'scenes.*.options.*.result' => ['nullable', 'string', 'max:500'],
            'scenes.*.options.*.to' => ['required', 'integer'],
        ], [
            'scenes.*' => 'Arma de 3 a 20 escenas.',
            'scenes.*.text.*' => 'Escribe qué pasa en esta escena, en hasta 1500 letras.',
            'scenes.*.ending.*' => 'Elige cómo termina.',
            'scenes.*.options.*' => 'Escribe de 2 a 4 decisiones.',
            'scenes.*.options.*.text.*' => 'Escribe esta decisión, de hasta 300 letras.',
            'scenes.*.options.*.result.*' => 'La consecuencia admite hasta 500 letras.',
            'scenes.*.options.*.to.*' => 'Elige a qué escena lleva.',
        ]);

        $scenes = [];
        $reached = [0 => true];
        $total = count($clean['scenes']);
        foreach ($clean['scenes'] as $i => $scene) {
            $ending = self::text($scene['ending'] ?? null);
            $rows = $scene['options'] ?? [];
            if (! isset($reached[$i])) {
                self::fail("scenes.$i.text", 'Ninguna decisión lleva a esta escena. Enlázala desde una anterior o quítala.');
            }
            if ($ending === '' && $i === $total - 1) {
                self::fail("scenes.$i.ending", 'La última escena tiene que ser un final.');
            }
            if ($ending === '' ? count($rows) < 2 : $rows !== []) {
                self::fail("scenes.$i.options", $ending === '' ? 'Escribe de 2 a 4 decisiones, o marca que la historia termina aquí.' : 'Un final no lleva decisiones.');
            }

            $options = [];
            foreach ($rows as $j => $row) {
                // Siempre hacia adelante: así ninguna historia da vueltas sin terminar
                if ($row['to'] <= $i || $row['to'] >= $total) {
                    self::fail("scenes.$i.options.$j.to", 'Elige una escena que venga después de esta.');
                }
                $reached[(int) $row['to']] = true;
                $options[] = ['id' => $ids->next(), 'text' => self::text($row['text']), 'result' => self::text($row['result'] ?? null), 'to' => (int) $row['to']];
            }
            self::distinct(array_column($options, 'text'), "scenes.$i.options.%d.text", 'Esta decisión está repetida.');
            $scenes[] = ['image' => self::picture($scene['image'] ?? null), 'text' => self::text($scene['text']), 'ending' => $ending, 'options' => $options];
        }
        if (! in_array('good', array_column($scenes, 'ending'), true)) {
            self::fail('scenes', 'Falta un buen final: marca al menos uno.');
        }

        return new Built([], ['scenes' => $scenes]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['scenes' => array_map(fn (array $s): array => ['image' => $s['image'], 'text' => $s['text'], 'ending' => $s['ending'],
            'options' => array_map(fn (array $o): array => ['text' => $o['text'], 'result' => $o['result'], 'to' => $o['to']], $s['options'])], $secret['scenes'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return [];
    }

    public function start(array $secret, int $seed): array
    {
        return ['at' => 0, 'path' => [], 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        foreach ($secret['scenes'][$state['at']]['options'] as $i => $option) {
            if ($option['id'] === ($move['option'] ?? null)) {
                return ['at' => $option['to'], 'path' => [...$state['path'], [$state['at'], $i]], 'over' => $secret['scenes'][$option['to']]['ending'] !== ''];
            }
        }

        throw InvalidResponse::foreign();
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        $scene = $secret['scenes'][$state['at']];

        return [
            'image' => $scene['image'], 'text' => $scene['text'], 'ending' => $scene['ending'],
            'options' => array_map(fn (array $o): array => ['id' => $o['id'], 'text' => $o['text']], (new Randomizer(new Mt19937($seed + $state['at'])))->shuffleArray($scene['options'])),
            'path' => self::steps($secret, $state['path']),
        ];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::ENDINGS[$secret['scenes'][$response['at']]['ending']];
    }

    public function solution(array $secret): array
    {
        // El camino más corto a un buen final. Como siempre se avanza, basta recorrer las escenas en orden
        $paths = [0 => []];
        $best = null;
        foreach ($secret['scenes'] as $i => $scene) {
            if ($scene['ending'] === 'good' && ($best === null || count($paths[$i]) < count($best))) {
                $best = $paths[$i];
            }
            foreach ($scene['options'] as $j => $option) {
                if (! isset($paths[$option['to']]) || count($paths[$option['to']]) > count($paths[$i]) + 1) {
                    $paths[$option['to']] = [...$paths[$i], [$i, $j]];
                }
            }
        }

        return ['path' => self::steps($secret, $best ?? [])];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  list<array{int, int}>  $path
     * @return list<array{text: string, result: string}>
     */
    private static function steps(array $secret, array $path): array
    {
        return array_map(function (array $step) use ($secret): array {
            $option = $secret['scenes'][$step[0]]['options'][$step[1]];

            return ['text' => $option['text'], 'result' => $option['result']];
        }, $path);
    }
}
