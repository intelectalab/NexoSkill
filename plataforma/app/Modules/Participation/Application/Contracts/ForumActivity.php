<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application\Contracts;

/** Cuánto participó cada quien en los foros. */
interface ForumActivity
{
    /**
     * Temas y respuestas que siguen a la vista.
     *
     * @param  list<string>  $studentIds
     * @return array<string, array<string, int>> por alumno y curso
     */
    public function posts(array $studentIds): array;
}
