<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application\Contracts;

/** Qué opciones de la plantilla usa esta institución. */
interface Features
{
    /** Es la cuenta personal de un docente, no una institución. */
    public function isPersonal(): bool;

    /** Cambia sus colores, su letra y el diseño de su página: lo traen su plan y el equipo de NexoSkill. El logo se cambia siempre. */
    public function ownBrand(): bool;

    /**
     * De la plantilla, lo que su plan no trae, y de eso, lo que ni el alumno ni la familia ven: un certificado ya
     * entregado sigue siendo suyo.
     *
     * @return array{beyond_plan: list<string>, hidden_by_plan: list<string>}
     */
    public function plan(): array;

    /** Las demás solo dejan de mostrarse; vender, además, se cierra. */
    public function sells(): bool;

    /** Un curso puede quedar en espera por una deuda. En kínder, primaria y colegio, nunca. */
    public function mayPause(): bool;

    /**
     * Quién paga lo que se cobra cada mes: la familia donde estudian menores, o el estudiante.
     *
     * @return 'FAMILY'|'STUDENT'|null null: no cobra por mes. Una academia lo hace con sus planes
     */
    public function monthlyPayer(): ?string;

    /** Quien llega sin ingresar ve su página pública. */
    public function showsWeb(): bool;

    public function openWeb(bool $open): void;

    /** Asigna cursos con fecha límite y sigue su cumplimiento por área. */
    public function trains(): bool;

    /** Cualquiera puede crear su cuenta de alumno. */
    public function opensSignup(): bool;

    /** Se puede entrar con la cuenta de Google: la institución lo encendió y el servidor tiene las llaves. */
    public function entersWithGoogle(): bool;

    /** El Microsoft 365 con el que se puede entrar. Null: apagado, o el servidor no tiene las llaves. */
    public function microsoftTenant(): ?string;
}
