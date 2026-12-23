<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application\Contracts;

/** Qué opciones de la plantilla usa esta institución. */
interface Features
{
    /** Las demás solo dejan de mostrarse; vender, además, se cierra. */
    public function sells(): bool;

    /** Un curso puede quedar en espera por una deuda. En kínder, primaria y colegio, nunca. */
    public function mayPause(): bool;

    /** Cualquiera puede abrir su página de cursos y precios. */
    public function showsWeb(): bool;

    public function openWeb(bool $open): void;
}
