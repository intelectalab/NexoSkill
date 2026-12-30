<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Para que un curso arme actividades con preguntas del banco. */
interface QuestionCatalog
{
    /**
     * Preguntas publicadas que ese curso puede usar: las suyas y las del banco general.
     *
     * @param  list<string>  $ids
     * @return array<string, array{id: string, kind: string, stem: string}>
     */
    public function usable(string $courseId, array $ids): array;

    /**
     * Estén o no publicadas, para mostrar lo que ya se había elegido.
     *
     * @param  list<string>  $ids
     * @return array<string, array{id: string, kind: string, stem: string}>
     */
    public function describe(array $ids): array;

    /**
     * Las del banco general quedan también en el banco del curso, como referencia: no se copian.
     *
     * @param  list<string>  $ids
     */
    public function bring(string $courseId, array $ids): void;

    /** Cuántas escribió esa persona, sin contar las archivadas. */
    public function writtenBy(string $personId): int;

    /** Cuántos tipos de actividad hay. */
    public function kinds(): int;

    /** Un juego o un caso por pasos necesita su propia pantalla: no cabe en la pausa de un video. */
    public function fitsInVideo(string $kind): bool;

    /** Lo que está mal en las fórmulas de un texto con formato, si hay algo: la misma revisión que la explicación de una pregunta. */
    public function textProblem(string $text): ?string;
}
