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
 * Caso clínico: el alumno conoce a la persona, pide exámenes y decide. La mitad de la nota es la decisión; la otra,
 * los exámenes que hacían falta. Cada uno de más descuenta uno de esos.
 */
final class ClinicalCase implements Game
{
    use OneCorrect, Pictures;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            ...self::pictureRules('image'),
            'text' => ['required', 'string', 'max:3000'],
            'exams' => ['required', 'array', 'list', 'min:2', 'max:12'],
            'exams.*.name' => ['required', 'string', 'max:120'],
            'exams.*.result' => ['required', 'string', 'max:500'],
            'exams.*.useful' => ['boolean'],
        ], [
            'text.*' => 'Presenta a la persona: quién es, qué le pasa y desde cuándo.',
            'exams.*' => 'Escribe de 2 a 12 exámenes.',
            'exams.*.name.*' => 'Escribe este examen, de hasta 120 letras.',
            'exams.*.result.*' => 'Escribe qué sale en este examen, en hasta 500 letras.',
        ]);
        $exams = array_map(fn (array $e): array => ['id' => $ids->next(), 'name' => self::text($e['name']), 'result' => self::text($e['result']), 'useful' => (bool) ($e['useful'] ?? false)], $clean['exams']);
        self::distinct(array_column($exams, 'name'), 'exams.%d.name', 'Este examen está repetido.');
        if (! in_array(true, array_column($exams, 'useful'), true)) {
            self::fail('exams', 'Marca al menos un examen que haga falta.');
        }
        [$options, $correct, $feedback] = self::readOne($content, $ids);

        return new Built(['image' => self::picture($clean['image'] ?? null), 'text' => self::text($clean['text']), 'options' => $options], ['exams' => $exams, 'correct' => $correct], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['image' => $prompt['image'], 'text' => $prompt['text'],
            'exams' => array_map(fn (array $e): array => ['name' => $e['name'], 'result' => $e['result'], 'useful' => $e['useful']], $secret['exams']),
            ...self::optionsForm($prompt, [$secret['correct']], $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['image' => $prompt['image'], 'text' => $prompt['text'],
            'options' => array_map(fn (array $o): array => ['id' => $o['id'], 'text' => $o['text']], $random->shuffleArray($prompt['options']))];
    }

    public function read(array $prompt, array $response): ?array
    {
        return null;
    }

    public function tries(array $prompt): int
    {
        return 1;
    }

    public function start(array $secret, int $seed): array
    {
        return ['asked' => [], 'decided' => null];
    }

    public function move(array $prompt, array $secret, array $state, array $move, int $seed, int $now): array
    {
        $exam = $move['exam'] ?? null;
        if (in_array($exam, array_diff(self::idsOf($secret['exams']), $state['asked']), true)) {
            return [...$state, 'asked' => [...$state['asked'], $exam]];
        }
        $option = $move['decide'] ?? null;

        return in_array($option, self::idsOf($prompt['options']), true) ? [...$state, 'decided' => $option] : throw InvalidResponse::foreign();
    }

    public function view(array $prompt, array $secret, array $state, int $seed, int $now): array
    {
        return ['decided' => $state['decided'], 'exams' => array_map(fn (array $e): array => [
            'id' => $e['id'], 'name' => $e['name'], 'result' => in_array($e['id'], $state['asked'], true) ? $e['result'] : null,
        ], (new Randomizer(new Mt19937($seed)))->shuffleArray($secret['exams']))];
    }

    public function over(array $state): bool
    {
        return $state['decided'] !== null;
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $useful = array_column(array_filter($secret['exams'], fn (array $e): bool => $e['useful']), 'id');
        $right = count(array_intersect($response['asked'], $useful));
        $extra = count($response['asked']) - $right;

        return ($response['decided'] === $secret['correct'] ? 0.5 : 0) + 0.5 * max(0, $right - $extra) / count($useful);
    }

    public function mistakes(array $secret, array $response): array
    {
        return $response['decided'] === $secret['correct'] ? [] : [$response['decided']];
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct'], 'exams' => array_column(array_filter($secret['exams'], fn (array $e): bool => $e['useful']), 'name')];
    }
}
