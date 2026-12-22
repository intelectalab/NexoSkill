<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/**
 * Lo que se ve en una lámina del editor visual, sirva para responder o solo para mirarla.
 *
 * «x» e «y» son el centro, de 0 a 100. El tamaño es el ancho en partes del ancho de la lámina; en un texto,
 * el de su letra. Los dibujos y fondos se guardan por su nombre: los tiene la página.
 *
 * Se usa junto con Checks y Pictures.
 */
trait Scenery
{
    /** @return array<string, list<string>> */
    private static function sceneRules(): array
    {
        $name = 'regex:/^[a-z][a-z-]{1,29}$/D';

        return [
            'background' => ['required', 'string', $name],
            ...self::pictureRules('image'),
            'elements' => ['required', 'array', 'list', 'min:1', 'max:40'],
            'elements.*.type' => ['required', 'in:drawing,text,image'],
            'elements.*.drawing' => ['required_if:content.elements.*.type,drawing', 'nullable', 'string', $name],
            'elements.*.text' => ['required_if:content.elements.*.type,text', 'nullable', 'string', 'max:60'],
            'elements.*.color' => ['nullable', 'string', $name],
            'elements.*.plate' => ['nullable', 'boolean'],
            ...self::pictureRules('elements.*.image'),
            'elements.*.x' => ['required', 'numeric', 'between:0,100'],
            'elements.*.y' => ['required', 'numeric', 'between:0,100'],
            'elements.*.size' => ['required', 'numeric', 'between:3,100'],
            'elements.*.turn' => ['nullable', 'numeric', 'between:-180,180'],
        ];
    }

    /** @return array<string, string> */
    private static function sceneMessages(): array
    {
        return [
            'background.*' => 'Elige un fondo.',
            'elements.*' => 'Agrega de 1 a 40 cosas a la lámina.',
            'elements.*.text.*' => 'Escribe este texto, de hasta 60 letras.',
            'elements.*.*.*' => 'Quita esto y vuelve a agregarlo.',
        ];
    }

    /**
     * Una cosa de la lámina: qué es y dónde va.
     *
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private static function look(array $row, int $i): array
    {
        return ['type' => $row['type'], ...match ($row['type']) {
            'drawing' => ['drawing' => $row['drawing']],
            'text' => ['text' => self::text($row['text']), 'color' => $row['color'] ?? 'ink', 'plate' => (bool) ($row['plate'] ?? false)],
            default => ['image' => self::needPicture($row['image'] ?? null, "elements.$i.image")],
        }, 'x' => round((float) $row['x'], 1), 'y' => round((float) $row['y'], 1), 'size' => round((float) $row['size'], 1), 'turn' => round((float) ($row['turn'] ?? 0))];
    }
}
