<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application\Contracts;

use App\Shared\Tenancy\SiteStyle;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Lo que una institución cambia del aspecto de su tipo. Lo que no está, sigue como viene. */
final class Look
{
    private const HEX = 'regex:/^#[0-9a-f]{6}$/D';

    /** El menú, lo que resalta, el fondo, las cajas, el texto, las líneas, la barra de arriba y el lado del ingreso. */
    private const COLORS = ['frame', 'accent', 'page', 'box', 'ink', 'line', 'bar', 'door_color'];

    /** Las letras que trae la plataforma. */
    private const FONTS = ['Archivo', 'Baloo 2', 'Gabarito', 'Inter', 'Lato', 'Lora', 'Merriweather', 'Montserrat', 'Nunito', 'Open Sans', 'Poppins', 'Roboto', 'Source Sans 3', 'Work Sans'];

    private const CORNERS = ['SQUARE', 'SOFT', 'MEDIUM', 'ROUND'];

    /** Qué se elige de una lista. Lo de siempre no está: es no elegir nada. */
    private const LISTS = [
        // La del texto y la de los títulos
        'font' => self::FONTS, 'titles' => self::FONTS,
        'corners' => self::CORNERS, 'buttons' => self::CORNERS,
        // El infantil no se elige: es el del jardín, y viene con su propia pantalla
        'edition' => ['PRIMARY', 'SCHOOL', 'FORMAL', 'ACADEMY', 'CENTER', 'COMPACT'],
        // El forro de los cursos: cada uno del suyo, o todos en tonos de la marca
        'areas' => ['VARIED', 'BRAND'],
        'size' => ['LARGE', 'LARGER'],
        'space' => ['COMPACT', 'WIDE'],
        'boxes' => ['SHADOW', 'RAISED', 'PLAIN'],
        // El ingreso: dónde va su dibujo o su foto, y de qué tamaño su logo
        'door' => ['RIGHT', 'TOP', 'NONE'],
        'door_logo' => ['SMALL', 'LARGE'],
    ];

    /** Todas las claves, en el orden en que se cuentan. */
    private const KEYS = ['frame', 'accent', 'font', 'corners', 'edition', 'areas', 'page', 'box', 'ink', 'line', 'bar', 'titles', 'size', 'space', 'buttons', 'boxes', 'door', 'door_color', 'door_logo'];

    /** @return array<string, string|null> todas las claves; nulo: como viene en su tipo */
    public static function of(?string $saved): array
    {
        /** @var array<string, string> $own */
        $own = $saved === null ? [] : json_decode($saved, true, 512, JSON_THROW_ON_ERROR);

        return array_combine(self::KEYS, array_map(fn (string $key): ?string => $own[$key] ?? null, self::KEYS));
    }

    /** @param array<string, mixed> $look */
    public static function toJson(array $look): ?string
    {
        $own = array_filter(array_intersect_key($look, array_flip(self::KEYS)), is_string(...));
        ksort($own);

        return $own === [] ? null : json_encode($own, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }

    /** Los colores, en minúsculas: así se comparan y se guardan siempre igual. */
    public static function prepare(Request $request): void
    {
        $request->merge(['brand_color' => mb_strtolower($request->string('brand_color')->value())]);
        $look = $request->input('look');
        if (is_array($look)) {
            foreach (self::COLORS as $name) {
                $look[$name] = is_string($look[$name] ?? null) ? mb_strtolower($look[$name]) : $look[$name] ?? null;
            }
            $request->merge(['look' => $look]);
        }
    }

    /** @return array<string, list<mixed>> */
    public static function rules(): array
    {
        $rules = ['brand_color' => ['required', self::HEX], 'style' => ['sometimes', 'required', Rule::enum(SiteStyle::class)], 'look' => ['sometimes', 'array']];
        foreach (self::COLORS as $name) {
            $rules["look.$name"] = ['nullable', self::HEX];
        }
        foreach (self::LISTS as $name => $list) {
            $rules["look.$name"] = ['nullable', Rule::in($list)];
        }

        return $rules;
    }

    /** @return array<string, string> */
    public static function messages(): array
    {
        $said = ['brand_color.*' => 'Elige un color.', 'style.*' => 'Elige un diseño.'];
        foreach (self::COLORS as $name) {
            $said["look.$name.*"] = 'Elige un color.';
        }
        foreach (array_keys(self::LISTS) as $name) {
            $said["look.$name.*"] = 'Elige una opción de la lista.';
        }

        return $said;
    }
}
