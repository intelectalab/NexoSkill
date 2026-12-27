<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application\Contracts;

/** Las clases en vivo de los cursos, para el calendario y la asistencia. Nunca llevan el enlace de la sala. */
interface LiveClasses
{
    /**
     * @param  list<string>  $courseIds
     * @return list<array{course_id: string, item_id: string, starts_at: string, minutes: int, cancelled: bool, recorded: bool}> por hora
     */
    public function of(array $courseIds): array;

    /**
     * Quién abrió la sala desde aquí, y cuándo. No prueba que se quedó.
     *
     * @return array<string, string> hora por alumno
     */
    public function joined(string $itemId): array;
}
