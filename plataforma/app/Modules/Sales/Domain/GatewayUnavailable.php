<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

use RuntimeException;

/** La pasarela no respondió o no aceptó la consulta: no se sabe nada nuevo. */
final class GatewayUnavailable extends RuntimeException {}
