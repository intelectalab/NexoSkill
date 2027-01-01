<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use App\Modules\Questions\Domain\Said;
use Random\Randomizer;

/** Verdadero o falso, de una a seis afirmaciones. Vale lo que acierta. */
final class TrueFalse implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'statements' => ['required', 'array', 'list', 'min:1', 'max:6'],
            'statements.*.text' => ['required', 'string', 'max:500'],
            'statements.*.value' => ['required', 'boolean'],
            'statements.*.feedback' => ['nullable', 'string', Said::upTo()],
        ], [
            'statements.*' => 'Escribe de 1 a 6 afirmaciones.',
            'statements.*.text.*' => 'Escribe esta afirmación, de hasta 500 letras.',
            'statements.*.value.*' => 'Marca si es verdadera o falsa.',
            'statements.*.feedback.*' => 'La retroalimentación admite hasta 500 letras.',
        ]);

        $statements = $values = $feedback = [];
        foreach ($clean['statements'] as $row) {
            $id = $ids->next();
            $statements[] = ['id' => $id, 'text' => self::text($row['text'])];
            $values[$id] = (bool) $row['value'];
            if (self::text($row['feedback'] ?? null) !== '') {
                $feedback[$id] = self::text($row['feedback']);
            }
        }
        self::distinct(array_column($statements, 'text'), 'statements.%d.text', 'Esta afirmación está repetida.');

        return new Built(['statements' => $statements], ['values' => $values], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['statements' => array_map(fn (array $s): array => [
            'text' => $s['text'], 'value' => $secret['values'][$s['id']], 'feedback' => $feedback[$s['id']] ?? '',
        ], $prompt['statements'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['statements' => array_map(fn (array $s): array => ['id' => $s['id'], 'text' => $s['text']], $prompt['statements'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        $values = $response['values'] ?? [];
        if ($values === []) {
            return null;
        }
        $known = self::idsOf($prompt['statements']);
        if (! is_array($values)) {
            throw InvalidResponse::foreign();
        }
        foreach ($values as $id => $value) {
            if (! in_array($id, $known, true) || ! is_bool($value)) {
                throw InvalidResponse::foreign();
            }
        }

        return ['values' => $values];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return (count($secret['values']) - count($this->mistakes($secret, $response))) / count($secret['values']);
    }

    public function mistakes(array $secret, array $response): array
    {
        return array_keys(array_filter($secret['values'], fn (bool $value, string $id): bool => ($response['values'][$id] ?? null) !== $value, ARRAY_FILTER_USE_BOTH));
    }

    public function solution(array $secret): array
    {
        return ['values' => $secret['values']];
    }

    public function tries(array $prompt): int
    {
        return count($prompt['statements']) > 1 ? 2 : 1;
    }
}
