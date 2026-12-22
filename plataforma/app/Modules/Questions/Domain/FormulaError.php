<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use RuntimeException;

/** Una fórmula mal escrita. El mensaje es para quien la escribió. */
final class FormulaError extends RuntimeException {}
