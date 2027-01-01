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
     * Qué pago abre cada módulo del borrador: part, 0 es el pago inicial y null ninguno; free, sin costo; paid, cuántas personas ya lo pagaron.
     *
     * @return array{parts: int, modules: array<string, array{part: int|null, free: bool, paid: int}>}|null null: no se cobra por módulos
     */
    public function keys(string $courseId): ?array;

    /** Se agregó ese módulo: desde ya lo abre un pago, si el curso se cobra por módulos. */
    public function adopt(string $courseId, string $sectionId): void;

    /** Los módulos van a cambiar de lugar: cada pago sigue abriendo los mismos. */
    public function keep(string $courseId): void;

    /** Qué pago abre ese módulo, o que no tenga costo. Quien llama ya comprobó que puede cambiar el curso. */
    public function assign(string $courseId, string $sectionId, int $part, bool $free): void;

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
