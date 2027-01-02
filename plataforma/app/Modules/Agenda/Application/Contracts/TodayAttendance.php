<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application\Contracts;

/** Lo que de verdad se sabe de la asistencia de hoy, para avisar a la familia. Lee con permiso de servidor: quien llama ya lo tiene. */
interface TodayAttendance
{
    /** @return array{via: string, late: bool}|null «via» TEACHER: la hora es la de la lista, no la de su llegada. Null: la lista no es de hoy, o ya no figura como presente */
    public function arrival(string $sheetId, string $studentId): ?array;

    /**
     * De esos alumnos, quienes siguen con falta en esa lista de hoy y no llegaron a ninguna otra clase del día. De una lista que sigue abierta o que nadie llenó no se sabe nada.
     *
     * @param  list<string>  $studentIds
     * @return list<string>
     */
    public function missing(string $sheetId, array $studentIds): array;
}
