<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

/** Respeta el orden del docente, y pone antes de cada tema los que hacen falta para entenderlo. */
final class PathOrder
{
    /**
     * @param  array<string, list<string>>  $before  los temas en su orden, cada uno con los que van antes
     * @return list<string>
     */
    public static function sort(array $before): array
    {
        $done = [];
        $visit = function (string $id) use (&$visit, &$done, $before): void {
            if (array_key_exists($id, $done) || ! isset($before[$id])) {
                return;
            }
            // Marcarlo al entrar corta un círculo, que el servidor ya impide al guardar
            $done[$id] = null;
            foreach ($before[$id] as $needed) {
                $visit($needed);
            }
            unset($done[$id]);
            $done[$id] = true;
        };
        foreach (array_keys($before) as $id) {
            $visit($id);
        }

        return array_keys($done);
    }
}
