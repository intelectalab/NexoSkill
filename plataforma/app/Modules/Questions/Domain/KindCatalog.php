<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use App\Modules\Questions\Domain\Kinds\DragWords;
use App\Modules\Questions\Domain\Kinds\Essay;
use App\Modules\Questions\Domain\Kinds\Matching;
use App\Modules\Questions\Domain\Kinds\Multi;
use App\Modules\Questions\Domain\Kinds\Numeric;
use App\Modules\Questions\Domain\Kinds\Ordering;
use App\Modules\Questions\Domain\Kinds\ShortText;
use App\Modules\Questions\Domain\Kinds\Single;
use App\Modules\Questions\Domain\Kinds\TrueFalse;
use InvalidArgumentException;

/** Los tipos que ya funcionan. Los códigos son los de la tabla question_kinds. */
final class KindCatalog
{
    private const array KINDS = [
        'single' => Single::class,
        'tf' => TrueFalse::class,
        'multi' => Multi::class,
        'match' => Matching::class,
        'order' => Ordering::class,
        'drag_words' => DragWords::class,
        'essay' => Essay::class,
        'numeric' => Numeric::class,
        'short_text' => ShortText::class,
    ];

    /** @return list<string> */
    public static function codes(): array
    {
        return array_keys(self::KINDS);
    }

    public static function get(string $code): Kind
    {
        $class = self::KINDS[$code] ?? throw new InvalidArgumentException("Tipo de actividad desconocido: $code");

        return new $class;
    }
}
