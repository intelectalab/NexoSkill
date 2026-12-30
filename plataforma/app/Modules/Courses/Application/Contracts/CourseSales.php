<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Lo que un curso necesita saber de su venta, siempre sin montos. */
interface CourseSales
{
    /**
     * Las cuotas de un curso por módulos que todavía no abren ninguno.
     *
     * @return list<int>
     */
    public function emptyParts(string $courseId): array;

    /**
     * De esos cursos, los que hoy se venden por módulos o en cuotas: a quien se matricula a mano se le abre todo sin pagar.
     *
     * @param  list<string>  $courseIds
     * @return array<string, 'MODULES'|'PARTS'>
     */
    public function inParts(array $courseIds): array;

    /**
     * De esas personas, las que no tienen ninguna compra de ese curso, ni suya ni de su empresa ni con un plan. Null: el curso no se vende.
     *
     * @param  list<string>  $studentIds
     * @return list<string>|null
     */
    public function withoutOrder(string $courseId, array $studentIds): ?array;
}
