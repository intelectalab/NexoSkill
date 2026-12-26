<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use RuntimeException;

/** No se puede seguir. El mensaje se muestra a la persona; el detalle va al registro. */
final class Refused extends RuntimeException
{
    public function __construct(string $message, public readonly string $detail = '')
    {
        parent::__construct($message);
    }
}
