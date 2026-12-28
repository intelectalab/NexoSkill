<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Las imágenes del sitio de ventas que el equipo cambia sin programar. La inicial de cada una está en la interfaz. */
final class SiteImage
{
    /** El video de recorrido, una por tipo de institución, la de Nosotros y la que acompaña a un enlace compartido. */
    public const array BOXES = ['tour', 'company', 'higher', 'academy', 'center', 'school', 'kinder', 'about', 'share'];

    /** Cada página puede llevar la suya al compartirse; sin ella usa la general. Las de soluciones y Nosotros comparten su foto. */
    public const array SHARED = ['soluciones', 'como-funciona', 'plataforma', 'videos', 'actividades', 'precios', 'blog', 'marca', 'contacto', 'solicitar-demo', 'prueba', 'docentes'];

    /** Con qué permiso se usa la foto. Las que prohíben vender o cambiarla no se admiten. */
    public const array LICENSES = ['OWN', 'BOUGHT', 'AI', 'PD', 'CC0', 'CCBY', 'CCBYSA'];

    /** @return list<string> */
    public static function boxes(): array
    {
        return [...self::BOXES, ...array_map(fn (string $page): string => "share-$page", self::SHARED)];
    }

    public const int MAX_SIDE = 1600;
}
