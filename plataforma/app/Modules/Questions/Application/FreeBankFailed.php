<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use RuntimeException;

/** El banco no respondió. */
final class FreeBankFailed extends RuntimeException {}
