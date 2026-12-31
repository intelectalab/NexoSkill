<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application\Contracts;

/** Las partidas que se jugaron desde una actividad del curso. */
interface PlayedGames
{
    /**
     * ¿Algún alumno ya jugó en una de estas actividades?
     *
     * @param  list<string>  $itemIds
     */
    public function played(array $itemIds): bool;
}
