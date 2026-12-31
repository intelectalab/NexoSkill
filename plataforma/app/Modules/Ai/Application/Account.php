<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\Vendor;
use SensitiveParameter;

/** Con qué cuenta del proveedor se paga una llamada. Vive lo que dura la llamada: nunca va en una cola ni en un registro. */
final readonly class Account
{
    public function __construct(#[SensitiveParameter] public string $key, public bool $isOwn, public Vendor $vendor) {}

    /** @return array<string, mixed> */
    public function __debugInfo(): array
    {
        return ['isOwn' => $this->isOwn];
    }
}
