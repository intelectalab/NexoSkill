<?php

declare(strict_types=1);

namespace App\Shared\Desk;

use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;

/** Quién atiende: la administración de una institución, o el equipo de NexoSkill. Lo demás del soporte es igual para los dos. */
interface DeskSide
{
    public function db(): Connection;

    public function isPlatform(): bool;

    /** Nulo: lo hace el sistema. */
    public function me(): ?string;

    public function zone(): string;

    /** @return array<string, string> el nombre de cada uno que puede atender */
    public function staff(): array;

    /** @return list<string>|null las áreas de las que ve todo; nulo si son todas */
    public function areas(): ?array;

    /**
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    public function names(string $tenantId, array $ids): array;

    /** Deja solo las consultas de quienes se llaman así, dentro de la misma consulta: no hay tope que deje a nadie fuera. */
    public function named(Builder $query, string $text): Builder;

    /**
     * Le avisa a quien atiende.
     *
     * @param  list<string>  $to  vacía: a todos los que atienden
     * @param  'NEW'|'REPLY'|'ASSIGNED'|'MENTION'|'WARN'|'LATE'|'VERY_LATE'  $why
     */
    public function tell(array $to, string $why, object $ticket): void;

    /** Le avisa a quien preguntó que hay una respuesta. */
    public function answered(object $ticket, bool $solved): void;
}
