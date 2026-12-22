<?php

declare(strict_types=1);

namespace App\Shared\Security;

use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;

final class Qr
{
    /** Imagen SVG. Se dibuja en el servidor: lo que lleva no pasa por ningún servicio ajeno. */
    public static function svg(string $text): string
    {
        return (new Writer(new ImageRenderer(new RendererStyle(220), new SvgImageBackEnd)))->writeString($text);
    }
}
