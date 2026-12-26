<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Las imágenes del sitio de ventas que el equipo cambia sin programar. La inicial de cada una está en la interfaz. */
final class SiteImage
{
    /** El video de recorrido, una por tipo de institución, la de Nosotros y la que acompaña a un enlace compartido. */
    public const array BOXES = ['tour', 'company', 'higher', 'academy', 'center', 'school', 'kinder', 'about', 'share'];

    public const int MAX_SIDE = 1600;
}
