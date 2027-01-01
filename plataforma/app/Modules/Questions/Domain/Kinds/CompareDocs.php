<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\ErrorKey;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/**
 * Dos documentos que deberían decir lo mismo: el alumno dice si cuadran y, si no, en qué campos fallan. La diferencia sale de
 * comparar los dos valores; el docente solo avisa cuando es la misma cosa escrita de otra forma.
 */
final class CompareDocs implements Explains, Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'left' => ['required', 'string', 'max:80'],
            'right' => ['required', 'string', 'max:80'],
            'rows' => ['required', 'array', 'list', 'min:2', 'max:15'],
            'rows.*.field' => ['required', 'string', 'max:80'],
            'rows.*.left' => ['nullable', 'string', 'max:200'],
            'rows.*.right' => ['nullable', 'string', 'max:200'],
            'rows.*.same' => ['boolean'],
            'rows.*.why' => ['nullable', 'string', 'max:500'],
        ], [
            'left.*' => 'Escribe qué documento es.',
            'right.*' => 'Escribe qué documento es.',
            'rows.*' => 'Escribe de 2 a 15 campos.',
            'rows.*.field.*' => 'Escribe el nombre de este campo.',
            'rows.*.why.*' => 'La retroalimentación admite hasta 500 letras.',
            'rows.*.*.*' => 'Escribe lo que dice el documento, de hasta 200 letras.',
        ]);

        $rows = $different = $alike = $messages = [];
        foreach (array_values($clean['rows']) as $i => $row) {
            [$left, $right] = [self::text($row['left'] ?? null), self::text($row['right'] ?? null)];
            if ($left === '' && $right === '') {
                self::fail("rows.$i.left", 'Escribe lo que dice al menos uno de los dos.');
            }
            $rows[] = ['id' => $id = $ids->next(), 'text' => self::text($row['field']), 'left' => $left, 'right' => $right];
            if ($left !== $right) {
                $row['same'] ?? false ? $alike[] = $id : $different[] = $id;
            }
            if (self::text($row['why'] ?? null) !== '') {
                $messages[ErrorKey::of(0, $id)] = self::text($row['why']);
            }
        }
        self::distinct(array_column($rows, 'text'), 'rows.%d.field', 'Este campo está repetido.');

        return new Built(['left' => self::text($clean['left']), 'right' => self::text($clean['right']), 'rows' => $rows], ['different' => $different, 'alike' => $alike], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['left' => $prompt['left'], 'right' => $prompt['right'], 'rows' => array_map(fn (array $r): array => ['field' => $r['text'], 'left' => $r['left'], 'right' => $r['right'],
            'same' => in_array($r['id'], $secret['alike'], true), 'why' => $feedback[ErrorKey::of(0, $r['id'])] ?? ''], $prompt['rows'])];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        // En el orden del documento: barajar los campos lo haría irreal, y no dice cuál falla
        return ['left' => $prompt['left'], 'right' => $prompt['right'], 'rows' => array_map(fn (array $r): array => ['id' => $r['id'], 'text' => $r['text'], 'left' => $r['left'], 'right' => $r['right']], $prompt['rows'])];
    }

    public function read(array $prompt, array $response): ?array
    {
        $matches = $response['matches'] ?? null;
        $fields = $response['fields'] ?? [];
        if ($matches === null) {
            return null;
        }
        if (! is_bool($matches) || ! is_array($fields) || ! array_is_list($fields) || array_any($fields, fn (mixed $id): bool => ! in_array($id, self::idsOf($prompt['rows']), true)) || array_unique($fields) !== $fields) {
            throw InvalidResponse::foreign();
        }
        if (! $matches && $fields === []) {
            throw new InvalidResponse('Marca en qué campo no cuadran. No gastaste el intento.');
        }

        return ['matches' => $matches, 'fields' => $matches ? [] : $fields];
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        if ($secret['different'] === []) {
            return $response['matches'] ? 1 : 0;
        }
        $hits = count(array_intersect($response['fields'], $secret['different']));

        // Marcar de más descuenta: si no, bastaría con marcar todo
        return max(0, $hits - (count($response['fields']) - $hits)) / count($secret['different']);
    }

    public function mistakes(array $secret, array $response): array
    {
        $wrong = [...array_diff($secret['different'], $response['fields']), ...array_diff($response['fields'], $secret['different'])];

        return array_map(fn (string $id): string => ErrorKey::of(0, $id), array_values($wrong));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return match (true) {
            $response['matches'] => ['No cuadran. Compara campo por campo.'],
            $secret['different'] === [] => ['Lo que marcaste dice lo mismo en los dos documentos.'],
            default => [...(array_diff($response['fields'], $secret['different']) === [] ? [] : ['Marcaste un campo que sí cuadra.']),
                ...(array_diff($secret['different'], $response['fields']) === [] ? [] : ['Queda al menos un campo que no cuadra.'])],
        };
    }

    public function solution(array $secret): array
    {
        return ['fields' => $secret['different']];
    }
}
