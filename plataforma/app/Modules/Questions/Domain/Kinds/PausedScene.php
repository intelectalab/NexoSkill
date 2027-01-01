<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Said;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Escena con pausas: una historia ilustrada que se detiene para preguntar. Los momentos llegan de uno en uno,
 * porque lo que sigue suele decir la respuesta. Cada pausa se responde una vez.
 */
final class PausedScene implements Game
{
    use Pictures, Played;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'scenes' => ['required', 'array', 'list', 'min:1', 'max:12'],
            ...self::pictureRules('scenes.*.image'),
            'scenes.*.text' => ['required', 'string', 'max:1500'],
            'scenes.*.question' => ['nullable', 'array'],
            'scenes.*.question.text' => ['required_with:content.scenes.*.question', 'nullable', 'string', 'max:500'],
            'scenes.*.question.feedback' => ['nullable', 'string', Said::upTo()],
            'scenes.*.question.options' => ['required_with:content.scenes.*.question', 'nullable', 'array', 'list', 'min:2', 'max:5'],
            'scenes.*.question.options.*.text' => ['required', 'string', 'max:300'],
            'scenes.*.question.options.*.correct' => ['boolean'],
        ], [
            'scenes.*' => 'Arma de 1 a 12 momentos.',
            'scenes.*.text.*' => 'Escribe qué pasa en este momento, en hasta 1500 letras.',
            'scenes.*.question.text.*' => 'Escribe la pregunta de esta pausa, de hasta 500 letras.',
            'scenes.*.question.feedback.*' => 'La retroalimentación admite hasta 500 letras.',
            'scenes.*.question.options.*' => 'Escribe de 2 a 5 opciones.',
            'scenes.*.question.options.*.text.*' => 'Escribe esta opción, de hasta 300 letras.',
        ]);

        $scenes = [];
        foreach ($clean['scenes'] as $i => $scene) {
            $scenes[] = ['image' => self::picture($scene['image'] ?? null), 'text' => self::text($scene['text']), 'question' => self::pause($scene['question'] ?? null, $i, $ids)];
        }
        $total = count(array_filter(array_column($scenes, 'question')));
        if ($total === 0) {
            self::fail('scenes', 'Agrega una pregunta en al menos un momento: ahí se detiene la escena.');
        }

        return new Built(['total' => $total, 'length' => count($scenes)], ['scenes' => $scenes]);
    }

    /** @return array<string, mixed>|null */
    private static function pause(mixed $question, int $scene, Ids $ids): ?array
    {
        if (! is_array($question)) {
            return null;
        }
        $options = array_map(fn (array $o): array => ['id' => $ids->next(), 'text' => self::text($o['text'])], $question['options']);
        self::distinct(array_column($options, 'text'), "scenes.$scene.question.options.%d.text", 'Esta opción está repetida.');
        $right = array_keys(array_filter(array_column(array_map(fn (array $o): array => ['c' => (bool) ($o['correct'] ?? false)], $question['options']), 'c')));
        if (count($right) !== 1) {
            self::fail("scenes.$scene.question.options", 'Marca cuál es la correcta.');
        }

        return ['text' => self::text($question['text']), 'options' => $options, 'right' => $options[$right[0]]['id'], 'feedback' => self::text($question['feedback'] ?? null)];
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['scenes' => array_map(fn (array $s): array => ['image' => $s['image'], 'text' => $s['text'], 'question' => $s['question'] === null ? null : [
            'text' => $s['question']['text'], 'feedback' => $s['question']['feedback'],
            'options' => array_map(fn (array $o): array => ['text' => $o['text'], 'correct' => $o['id'] === $s['question']['right']], $s['question']['options']),
        ]], $secret['scenes'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['total' => $prompt['total'], 'length' => $prompt['length']];
    }

    public function start(array $secret, int $seed): array
    {
        return ['at' => 0, 'picks' => [], 'hits' => 0, 'over' => false];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        $question = $secret['scenes'][$state['at']]['question'];
        if ($question !== null && count($state['picks']) <= $this->pausesBefore($secret, $state['at'])) {
            $pick = $move['pick'] ?? null;
            if (! in_array($pick, self::idsOf($question['options']), true)) {
                throw InvalidResponse::foreign();
            }

            return [...$state, 'picks' => [...$state['picks'], $pick], 'hits' => $state['hits'] + ($pick === $question['right'] ? 1 : 0)];
        }
        if (($move['next'] ?? false) !== true) {
            throw InvalidResponse::foreign();
        }
        $last = $state['at'] === count($secret['scenes']) - 1;

        return [...$state, 'at' => $last ? $state['at'] : $state['at'] + 1, 'over' => $last];
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        $scene = $secret['scenes'][$state['at']];
        $question = $scene['question'];
        $picked = $state['picks'][$this->pausesBefore($secret, $state['at'])] ?? null;

        return [
            'number' => $state['at'] + 1, 'image' => $scene['image'], 'text' => $scene['text'], 'hits' => $state['hits'],
            'pause' => $question === null ? null : [
                'text' => $question['text'],
                'options' => (new Randomizer(new Mt19937($seed + $state['at'])))->shuffleArray($question['options']),
                // Cuál era y por qué, solo después de elegir
                'picked' => $picked, 'right' => $picked === null ? null : $question['right'], 'note' => $picked === null ? '' : $question['feedback'],
            ],
        ];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return $response['hits'] / $prompt['total'];
    }

    public function solution(array $secret): array
    {
        $pauses = array_values(array_filter(array_column($secret['scenes'], 'question')));

        return ['pauses' => array_map(fn (array $q): array => ['text' => $q['text'], 'right' => array_column($q['options'], 'text', 'id')[$q['right']]], $pauses)];
    }

    /** @param array<string, mixed> $secret */
    private function pausesBefore(array $secret, int $at): int
    {
        return count(array_filter(array_column(array_slice($secret['scenes'], 0, $at), 'question')));
    }
}
