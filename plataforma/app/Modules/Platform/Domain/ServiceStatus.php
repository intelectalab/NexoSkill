<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

final readonly class ServiceStatus
{
    public function __construct(
        public string $code,
        public bool $ok,
    ) {}
}
