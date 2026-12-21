<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Ids;

/** Con qué califica el docente lo que el servidor no puede corregir. El alumno los ve antes de responder. */
trait Criteria
{
    use Common;

    private const array CRITERIA_RULES = [
        'criteria' => ['required', 'array', 'list', 'min:1', 'max:8'],
        'criteria.*.text' => ['required', 'string', 'max:300'],
        'criteria.*.points' => ['required', 'integer', 'between:1,20'],
    ];

    private const array CRITERIA_MESSAGES = [
        'criteria.*' => 'Escribe de 1 a 8 criterios.',
        'criteria.*.text.*' => 'Escribe qué vas a revisar.',
        'criteria.*.points.*' => 'De 1 a 20 puntos.',
    ];

    public function grade(array $prompt, array $secret, array $response): ?float
    {
        return null;
    }

    public function tries(array $prompt): int
    {
        return 1;
    }

    /**
     * @param  array<string, mixed>  $clean
     * @return list<array{id: string, text: string, points: int}>
     */
    private static function criteria(array $clean, Ids $ids): array
    {
        return array_map(fn (array $c): array => ['id' => $ids->next(), 'text' => self::text($c['text']), 'points' => (int) $c['points']], array_values($clean['criteria']));
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @return list<array<string, mixed>>
     */
    private static function criteriaForm(array $prompt): array
    {
        return array_map(fn (array $c): array => ['text' => $c['text'], 'points' => $c['points']], array_values($prompt['criteria']));
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @return list<array<string, mixed>>
     */
    private static function criteriaShown(array $prompt): array
    {
        return array_map(fn (array $c): array => ['id' => $c['id'], 'text' => $c['text'], 'points' => $c['points']], array_values($prompt['criteria']));
    }
}
