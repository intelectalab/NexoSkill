<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\ServiceProbe;
use Illuminate\Support\Facades\Http;

/** Para los servicios internos que se consultan por HTTP: matemática y tiempo real. */
final readonly class HttpProbe implements ServiceProbe
{
    public function __construct(private string $code, private string $url) {}

    public function code(): string
    {
        return $this->code;
    }

    public function check(): bool
    {
        return Http::connectTimeout(1)->timeout(3)->get($this->url)->successful();
    }
}
