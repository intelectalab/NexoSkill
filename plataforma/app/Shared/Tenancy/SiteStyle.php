<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

/** El diseño del sitio de una institución. Solo cambia cómo se ve. */
enum SiteStyle: string
{
    case Cover = 'COVER';
    case Clean = 'CLEAN';
    case Formal = 'FORMAL';
}
