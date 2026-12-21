<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use RuntimeException;

/** Su mensaje está escrito para la persona que subió el archivo. */
final class UnreadableSheet extends RuntimeException {}
