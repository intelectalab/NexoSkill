<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/**
 * Las imágenes de una pregunta. Aquí solo se anota cuál es, siempre en la clave «image»; que esté en la
 * biblioteca, con su licencia, lo comprueba QuestionImages.
 */
trait Pictures
{
    /**
     * @param  string  $at  dónde va, como «image» o «scenes.*.image»
     * @return array<string, list<string>>
     */
    private static function pictureRules(string $at): array
    {
        return [$at => ['nullable', 'array'], "$at.id" => ['nullable', 'uuid'], "$at.ratio" => ['nullable', 'numeric', 'between:0.001,10000']];
    }

    /** @return array{id: string, ratio: float}|null */
    private static function picture(mixed $image): ?array
    {
        return is_array($image) && isset($image['id']) ? ['id' => $image['id'], 'ratio' => round((float) ($image['ratio'] ?? 1), 3)] : null;
    }

    /** @return array{id: string, ratio: float} */
    private static function needPicture(mixed $image, string $field): array
    {
        return self::picture($image) ?? self::fail($field, 'Elige una imagen.');
    }
}
