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
        // La clave, la red y las salidas valen apenas se guardan: no van en la foto
        unset($settings['has_code'], $settings['networks'], $settings['max_exits']);
        if (isset($settings['files'])) {
            /** @var list<array{id: string, name: string, size: int, mime: string}> $files */
            $files = $settings['files'];
            $settings['files'] = array_map(fn (array $f): array => ['id' => $f['id'], 'name' => $f['name'], 'size' => $f['size'], 'mime' => $f['mime']], $files);
        }

        return $settings;
    }
}
