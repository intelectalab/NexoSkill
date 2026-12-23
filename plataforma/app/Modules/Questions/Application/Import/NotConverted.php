<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use RuntimeException;

/** Esta pregunta no se puede traer; las demás sí. Su mensaje dice por qué. */
final class NotConverted extends RuntimeException {}
