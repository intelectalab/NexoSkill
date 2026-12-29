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
    /** Las formas que dibuja la página. */
    private const array SHAPES = ['rect', 'round', 'frame', 'circle', 'ring', 'triangle', 'corner', 'line', 'star', 'heart', 'arrow', 'bubble'];

    /**
     * @param  int  $letters  cuánto admite cada texto
     * @param  list<string>  $fields  los datos que se pueden poner, si la lámina los lleva: en un certificado, el nombre o la firma
     * @return array<string, list<string>>
     */
    private static function sceneRules(int $letters = 60, array $fields = []): array
    {
        $name = 'regex:/^[a-z][a-z-]{1,29}$/D';
        $color = 'regex:/^([a-z][a-z-]{1,29}|#[0-9a-f]{6})$/D';

        return [
            'background' => ['required', 'string', $name],
            ...self::pictureRules('image'),
            'elements' => ['required', 'array', 'list', 'min:1', 'max:40'],
            'elements.*.type' => ['required', 'in:drawing,text,image,shape'.($fields === [] ? '' : ',field')],
            'elements.*.drawing' => ['required_if:content.elements.*.type,drawing', 'nullable', 'string', $name],
            'elements.*.text' => ['required_if:content.elements.*.type,text', 'nullable', 'string', "max:$letters"],
            'elements.*.shape' => ['required_if:content.elements.*.type,shape', 'nullable', 'in:'.implode(',', self::SHAPES)],
            'elements.*.tall' => ['nullable', 'numeric', 'between:0.005,20'],
            'elements.*.field' => ['required_if:content.elements.*.type,field', 'nullable', 'in:'.implode(',', $fields)],
            'elements.*.font' => ['nullable', 'in:serif,sans,script'],
            'elements.*.bold' => ['nullable', 'boolean'],
            'elements.*.align' => ['nullable', 'in:left,right'],
            'elements.*.width' => ['nullable', 'numeric', 'between:5,100'],
            'elements.*.color' => ['nullable', 'string', $color],
            'elements.*.plate' => ['nullable', 'boolean'],
            ...self::pictureRules('elements.*.image'),
            'elements.*.x' => ['required', 'numeric', 'between:0,100'],
            'elements.*.y' => ['required', 'numeric', 'between:0,100'],
            'elements.*.size' => ['required', 'numeric', 'between:1,100'],
            'elements.*.turn' => ['nullable', 'numeric', 'between:-180,180'],
        ];
    }

    /** @return array<string, string> */
    private static function sceneMessages(int $letters = 60): array
    {
        return [
            'background.*' => 'Elige un fondo.',
            'elements.*' => 'Agrega de 1 a 40 cosas a la lámina.',
            'elements.*.text.*' => "Escribe este texto, de hasta $letters letras.",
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
            'text' => ['text' => self::text($row['text']), 'plate' => (bool) ($row['plate'] ?? false), ...self::written($row)],
            'field' => ['field' => $row['field'], ...self::written($row)],
            'shape' => ['shape' => $row['shape'], 'tall' => round((float) ($row['tall'] ?? 1), 3), 'color' => $row['color'] ?? 'blue'],
            default => ['image' => self::needPicture($row['image'] ?? null, "elements.$i.image")],
        }, 'x' => round((float) $row['x'], 1), 'y' => round((float) $row['y'], 1), 'size' => round((float) $row['size'], 1), 'turn' => round((float) ($row['turn'] ?? 0))];
    }

    /**
     * La letra. Lo que es como siempre no se guarda: una lámina de antes queda igual.
     *
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private static function written(array $row): array
    {
        return ['color' => $row['color'] ?? 'ink', ...array_filter(['font' => $row['font'] ?? null, 'align' => $row['align'] ?? null, 'width' => isset($row['width']) ? round((float) $row['width'], 1) : null], fn (mixed $v): bool => $v !== null),
            ...(($row['bold'] ?? true) ? [] : ['bold' => false])];
    }
}
