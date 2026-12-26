<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Http;

use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Request;

/** Un archivo del paquete, sin decir en qué codificación está: la dice él, y los antiguos no usan UTF-8. */
final class PackageFileResponse extends BinaryFileResponse
{
    public function prepare(Request $request): static
    {
        $type = $this->headers->get('Content-Type');
        parent::prepare($request);
        $this->headers->set('Content-Type', $type);

        return $this;
    }
}
