<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use App\Modules\Questions\Domain\Kinds\Checks;
use App\Modules\Questions\Domain\Kinds\Pictures;
use App\Modules\Questions\Domain\Kinds\Scenery;

/** Una lámina que solo se mira: la portada de un curso o una de sus láminas de contenido. */
final class Scene
{
    use Checks, Pictures, Scenery;

    /**
     * @param  array<string, mixed>  $content
     * @return array{background: string, image: array{id: string, ratio: float}|null, elements: list<array<string, mixed>>}
     */
    public static function clean(array $content): array
    {
        // Una foto de fondo ya es algo que mirar
        $rules = [...self::sceneRules(), 'elements' => ['present', 'array', 'list', 'max:40']];
        $clean = self::check($content, $rules, [...self::sceneMessages(), 'elements.*' => 'Una lámina lleva hasta 40 cosas.']);
        $image = self::picture($clean['image'] ?? null);
        if ($clean['elements'] === [] && $image === null) {
            self::fail('elements', 'Está vacía: agrega un dibujo, un texto o una foto.');
        }

        /** @var list<array<string, mixed>> $rows */
        $rows = $clean['elements'];

        return ['background' => $clean['background'], 'image' => $image, 'elements' => array_map(self::look(...), $rows, array_keys($rows))];
    }
}
