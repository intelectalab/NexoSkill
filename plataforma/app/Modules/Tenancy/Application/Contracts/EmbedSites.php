<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application\Contracts;

/**
 * Los sitios de los que un texto puede mostrar algo. Uno nuevo se agrega aquí, en `ui/text/sites.ts` y en la base.
 */
final class EmbedSites
{
    public const array ALL = ['GENIALLY', 'MAPS', 'DRIVE', 'PADLET', 'H5P', 'WOOCLAP'];

    /** @return list<string> */
    public static function of(mixed $saved): array
    {
        return is_string($saved) ? array_values(array_intersect(self::ALL, explode(',', trim($saved, '{}')))) : [];
    }
}
