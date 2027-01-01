<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Said;
use Random\Randomizer;

/** Las opciones de «opción múltiple» y «varias respuestas», que se escriben y se muestran igual. */
trait Options
{
    use Common;

    /**
     * @param  array<string, mixed>  $content
     * @return array{list<array{id: string, text: string, last?: true}>, list<string>, array<string, string>} opciones, correctas y mensajes
     */
    private static function readOptions(array $content, int $max, Ids $ids): array
    {
        $clean = self::check($content, [
            'options' => ['required', 'array', 'list', 'min:2', "max:$max"],
            'options.*.text' => ['required', 'string', 'max:500'],
            'options.*.correct' => ['boolean'],
            'options.*.last' => ['nullable', 'boolean'],
            'options.*.feedback' => ['nullable', 'string', Said::upTo()],
        ], [
            'options.*' => "Escribe de 2 a $max opciones.",
            'options.*.text.*' => 'Escribe esta opción, de hasta 500 letras.',
            'options.*.feedback.*' => 'La retroalimentación admite hasta 500 letras.',
        ]);

        $options = $correct = $feedback = [];
        foreach ($clean['options'] as $row) {
            $id = $ids->next();
            // «Todas las anteriores» pierde sentido si al mezclar queda primera
            $options[] = ['id' => $id, 'text' => self::text($row['text']), ...(($row['last'] ?? false) ? ['last' => true] : [])];
            if ($row['correct'] ?? false) {
                $correct[] = $id;
            } elseif (self::text($row['feedback'] ?? null) !== '') {
                $feedback[$id] = self::text($row['feedback']);
            }
        }
        self::distinct(array_column($options, 'text'), 'options.%d.text', 'Esta opción está repetida.');

        return [$options, $correct, $feedback];
    }

    /**
     * @param  array<string, mixed>  $prompt
     * @param  list<string>  $correct
     * @param  array<string, string>  $feedback
     * @return array<string, mixed>
     */
    private static function optionsForm(array $prompt, array $correct, array $feedback): array
    {
        return ['options' => array_map(fn (array $o): array => [
            'text' => $o['text'], 'correct' => in_array($o['id'], $correct, true), 'feedback' => $feedback[$o['id']] ?? '', ...(($o['last'] ?? false) ? ['last' => true] : []),
        ], $prompt['options']), ...(($prompt['fixed'] ?? false) ? ['fixed' => true] : [])];
    }

    /**
     * Si una opción nombra letras, como «A y B son correctas», no se mezcla ninguna.
     *
     * @param  array<string, mixed>  $content
     * @return array{fixed?: true}
     */
    private static function order(array $content): array
    {
        return filter_var($content['fixed'] ?? false, FILTER_VALIDATE_BOOLEAN) ? ['fixed' => true] : [];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        $stays = fn (array $o): bool => ($prompt['fixed'] ?? false) || ($o['last'] ?? false);
        $moving = array_values(array_filter($prompt['options'], fn (array $o): bool => ! $stays($o)));
        $options = [...$random->shuffleArray($moving), ...array_filter($prompt['options'], $stays)];

        return ['options' => array_values(array_map(fn (array $o): array => ['id' => $o['id'], 'text' => $o['text']], $options))];
    }
}
