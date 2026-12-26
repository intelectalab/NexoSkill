<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application\Contracts;

/** El plazo de cada quien, cuando el docente se lo amplió. Lo usan la entrega, el calendario, la familia y los avisos. */
interface PersonalDates
{
    /**
     * Entregas y cierres; solo quienes tienen uno propio. Quien llama ya comprobó de quién puede preguntar.
     *
     * @param  list<string>  $itemIds
     * @return array<string, array<string, string>> por elemento y alumno
     */
    public function extended(array $itemIds, ?string $studentId = null): array;

    /**
     * El plazo que de verdad tiene ese alumno en cada elemento.
     *
     * @param  list<array{id: string, due_at: string|null}>  $items
     * @return array<string, string|null> por elemento
     */
    public function dues(array $items, string $studentId): array;

    /**
     * Lo mismo con el cierre de un examen.
     *
     * @param  list<array{id: string, closes_at: string|null}>  $items
     * @return array<string, string|null> por elemento
     */
    public function closes(array $items, string $studentId): array;

    /** El plazo que vale. Si el docente movió la fecha de todos más allá de la prórroga, vale la de todos. */
    public function later(?string $general, ?string $own): ?string;
}
