<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** El avance de un alumno en su curso. */
interface CourseProgress
{
    /** El elemento queda terminado. Repetirlo no cambia nada. */
    public function complete(string $studentId, string $courseId, string $itemId): void;

    /** Desde cuándo cuentan sus intentos en ese elemento: si lleva el curso otra vez, los de antes no gastan los nuevos. */
    public function attemptsFrom(string $studentId, string $courseId): ?string;
}
