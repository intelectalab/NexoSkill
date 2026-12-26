<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application;

/** Lo que una institución cambia del aspecto de su tipo. Lo que no está, sigue como viene. */
final class Look
{
    /** El fondo del menú y lo que resalta. */
    public const COLORS = ['frame', 'accent'];

    /** Las letras que trae la plataforma. */
    public const FONTS = ['Archivo', 'Baloo 2', 'Gabarito', 'Inter', 'Lato', 'Lora', 'Merriweather', 'Montserrat', 'Nunito', 'Open Sans', 'Poppins', 'Roboto', 'Source Sans 3', 'Work Sans'];

    public const CORNERS = ['SQUARE', 'SOFT', 'ROUND'];

    /** El infantil no se elige: es el del jardín, y viene con su propia pantalla. */
    public const EDITIONS = ['FORMAL', 'COMPACT', 'SCHOOL'];

    /** El forro de los cursos: cada uno del suyo, o todos en tonos de la marca. */
    public const AREAS = ['VARIED', 'BRAND'];

    private const KEYS = ['frame', 'accent', 'font', 'corners', 'edition', 'areas'];

    /** @return array{frame: string|null, accent: string|null, font: string|null, corners: string|null, edition: string|null, areas: string|null} */
    public static function of(?string $saved): array
    {
        /** @var array<string, string> $own */
        $own = $saved === null ? [] : json_decode($saved, true, 512, JSON_THROW_ON_ERROR);

        return ['frame' => $own['frame'] ?? null, 'accent' => $own['accent'] ?? null, 'font' => $own['font'] ?? null,
            'corners' => $own['corners'] ?? null, 'edition' => $own['edition'] ?? null, 'areas' => $own['areas'] ?? null];
    }

    /** @param array<string, mixed> $look */
    public static function toJson(array $look): ?string
    {
        $own = array_filter(array_intersect_key($look, array_flip(self::KEYS)), is_string(...));
        ksort($own);

        return $own === [] ? null : json_encode($own, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }
}
