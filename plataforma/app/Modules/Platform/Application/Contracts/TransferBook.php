<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application\Contracts;

use Illuminate\Validation\ValidationException;

/**
 * Los traslados de la cuenta de un docente a su institución. Unen a dos instituciones, y ninguna puede leer a la otra:
 * por eso los guarda la plataforma, y cada método dice qué lado pregunta.
 *
 * @phpstan-type Item array{type: 'COURSE'|'BANK', id: string|null, title: string}
 * @phpstan-type Transfer array{id: string, from: string, to: string, teacher: string, teacher_id: string, status: string, items: list<Item>, report: list<array{title: string, done: bool, note: string|null, left: list<string>}>|null, created_at: string}
 */
interface TransferBook
{
    /**
     * Las instituciones donde ese correo ya entra como docente.
     *
     * @return list<array{id: string, name: string}>
     */
    public function institutions(string $email): array;

    /** La cuenta personal de ese correo, para volver a ella. */
    public function personalAccount(string $email): ?string;

    /**
     * @param  list<Item>  $items
     *
     * @throws ValidationException si esa institución no es suya o ya hay uno esperando
     */
    public function ask(string $from, string $email, string $to, array $items): string;

    /** @return list<Transfer> los que pidió esa cuenta, del más nuevo al más antiguo */
    public function sent(string $from): array;

    /** @return list<Transfer> los que llegaron a esa institución */
    public function received(string $to): array;

    /** Lo decide la institución. Falso si ya estaba decidido. */
    public function decide(string $id, string $to, bool $accept): bool;

    /** @return array{from: string, to: string, teacher_id: string, items: list<Item>}|null solo si está aceptado y sin terminar */
    public function accepted(string $id): ?array;

    /** @param list<array{title: string, done: bool, note: string|null, left: list<string>}> $report */
    public function finish(string $id, array $report): void;
}
