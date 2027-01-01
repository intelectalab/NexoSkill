<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/**
 * Qué módulos de un curso abren los pagos de una persona. Se mira en el momento: al confirmarse un pago, se abre.
 *
 * Wait: on, hasta cuándo se paga; part, qué cuota es, 0 el pago inicial; paid, ya la pagó y espera su momento; order, la orden que se paga ahora;
 * online, se puede pagar en línea; review, ya avisó que pagó; needs, qué falta además de pagarla. Lo de la empresa va sin montos.
 *
 * @phpstan-type Wait array{on: string|null, company: bool, part: int|null, paid: bool, amount: string|null, order: string|null, online: bool, review: bool, needs: array{item: string|null, on: string|null, any: bool}|null}
 * @phpstan-type Gate array{open: list<string>, waits: array<string, Wait>, rest: bool, in_order: bool}
 */
interface PaidModules
{
    /**
     * Solo los cursos a los que entró pagando por módulos; en los demás, nada se cierra por esto.
     * rest: ya pagó todo, y con eso se abre también lo que se agregó después de su compra. in_order: además hay que terminar el módulo anterior.
     *
     * @return array<string, Gate> por curso
     */
    public function of(string $studentId): array;

    /**
     * Quién está al día para avanzar, sin montos.
     *
     * @return array<string, bool> false: el módulo que sigue espera un pago vencido
     */
    public function upToDate(string $courseId): array;

    /**
     * De esos módulos, los que ningún pago abriría. Con uno, el curso no se publica.
     *
     * @param  list<array{id: string, title: string, content: bool}>  $sections  todos, en su orden
     * @return list<string>
     */
    public function unopened(string $courseId, array $sections): array;

    /**
     * A quiénes les falta pagar para recibir su certificado, si así se les vendió.
     *
     * @return list<string>
     */
    public function owing(string $courseId): array;
}
