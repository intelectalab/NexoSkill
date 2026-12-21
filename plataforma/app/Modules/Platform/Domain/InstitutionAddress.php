<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** El subdominio de una institución. La base repite estas reglas. */
final class InstitutionAddress
{
    public const string PATTERN = '/^(?!..--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/D';

    public const array RESERVED = [
        'www', 'app', 'api', 'admin', 'demo', 'blog', 'mail', 'correo', 'soporte', 'ayuda', 'pagos', 'status',
        'estado', 'aulas', 'nexoskill', 'cuenta', 'cdn', 'static',
    ];
}
