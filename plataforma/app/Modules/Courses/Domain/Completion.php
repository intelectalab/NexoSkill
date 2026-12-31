<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

enum Completion: string
{
    /** Al abrirlo */
    case View = 'VIEW';
    /** Cuando el alumno lo marca */
    case Manual = 'MANUAL';
    /** Al llegar al último capítulo de un libro */
    case Read = 'READ';
    /** Al terminar la actividad, votar, responder la encuesta, entrar a la clase o responder en una partida */
    case Submit = 'SUBMIT';
    /** Al escribir en un foro, un muro o un glosario */
    case Post = 'POST';
    /** Al ver el video hasta el final */
    case Watch = 'WATCH';
    /** Al sacar la nota que se pide */
    case Pass = 'PASS';
}
