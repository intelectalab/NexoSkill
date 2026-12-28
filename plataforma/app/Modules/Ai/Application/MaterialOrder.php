<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Un material suelto para un curso: qué es, de qué tema, para quién y de qué largo. */
final readonly class MaterialOrder
{
    /** Qué se escribe en cada uno. */
    public const array KINDS = [
        'LESSON' => 'una lección: qué va a aprender, la idea explicada paso a paso, un ejemplo real y dos preguntas para comprobar',
        'STORY' => 'un cuento corto, con frases de menos de 10 palabras y sin nada que asuste. Termina con «## Para conversar» y dos preguntas',
        'WORKSHEET' => 'una ficha de práctica: de 4 a 8 ejercicios en una lista y, al final, «## Respuestas» con la de cada uno, en el mismo orden. Comprueba cada resultado',
        'GUIDE' => 'una guía de estudio: un resumen, las ideas clave en una lista y preguntas para repasar',
        'CASE' => 'un caso práctico: una situación real y breve, y «## Decide» con dos a cuatro preguntas. No digas cuál es la respuesta',
        'PLAN' => 'una sesión de clase para el docente: propósito, inicio, desarrollo y cierre con sus minutos, y los materiales',
    ];

    /**
     * @param  key-of<self::KINDS>  $kind
     * @param  'SHORT'|'MEDIUM'|'LONG'  $length
     * @param  array<string, string>  $drawings  los dibujos entre los que puede elegir uno, con su nombre. Vacío: no lleva
     */
    public function __construct(public string $kind, public string $topic, public string $audience, public string $length, public string $material, public array $drawings = []) {}
}
