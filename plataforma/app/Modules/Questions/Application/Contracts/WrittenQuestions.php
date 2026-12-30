<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

use Closure;

/**
 * Preguntas que escribió la IA. Pasan por las mismas comprobaciones que una importada, y entran al banco
 * firmadas por quien las leyó: publicadas, salvo las de matemáticas, que quedan en borrador hasta que alguien las revise.
 *
 * @phpstan-type Written array{kind: string, stem: string, hint: string, explanation: string, content: array<string, mixed>, example?: array{values: list<array{name: string, value: mixed}>, answer: string}}
 */
interface WrittenQuestions
{
    /**
     * Se detiene si el banco no existe o no puede entrar.
     *
     * @return array{course_id: string|null, topic: string} el título del tema elegido, o vacío
     */
    public function place(string $bankId, ?string $topicId): array;

    /**
     * Cómo quedaría cada una, sin guardar nada.
     *
     * @param  list<Written>  $list
     * @return array{ready: list<array<string, mixed>>, discarded: list<array{number: int, name: string, message: string}>}
     */
    public function look(string $bankId, array $list): array;

    /**
     * Lo mismo, para un curso que todavía no existe: no hay banco con qué compararlas.
     *
     * @param  list<Written>  $list
     * @return array{ready: list<array<string, mixed>>, discarded: list<array{number: int, name: string, message: string}>}
     */
    public function check(array $list): array;

    /** El banco de ese curso. Se detiene si no puede entrar. */
    public function bankOf(string $courseId): string;

    /**
     * Un problema de números, con unos valores ya puestos y su resultado aparte.
     *
     * @param  Written  $question
     * @return array{asked: string, value: float, unit: string}
     */
    public function worked(array $question): array;

    /**
     * Una de matemáticas, con unos valores ya puestos, y con qué se corrige lo que otro conteste.
     *
     * @param  Written  $question
     * @return array{asked: string, right: Closure(string): bool}
     */
    public function solve(array $question): array;

    /**
     * @param  list<Written>  $list
     * @param  string  $topic  si no hay tema elegido, con este título se crea
     * @return list<array{id: string, kind: string, stem: string, published: bool}> las que entraron
     */
    public function keep(string $bankId, array $list, ?string $topicId, string $topic, int $level): array;
}
