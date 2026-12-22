<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

/** Un cuestionario o una tarea en la foto del curso. De las preguntas, solo cuáles son y cuánto valen. */
final class GradedItemSnapshot
{
    /**
     * @param  array<string, mixed>  $settings  lo que entrega GradedItems::load()
     * @return array<string, mixed>
     */
    public static function of(array $settings): array
    {
        if (isset($settings['questions'])) {
            /** @var list<array{id: string, points: float}> $questions */
            $questions = $settings['questions'];
            $settings['questions'] = array_map(fn (array $q): array => ['id' => $q['id'], 'points' => $q['points']], $questions);
        }

        return $settings;
    }
}
