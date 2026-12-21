<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\ServiceProbe;
use Illuminate\Support\Facades\Cache;

final class QueueProbe implements ServiceProbe
{
    public function code(): string
    {
        return 'queue';
    }

    public function check(): bool
    {
        return Cache::has(QueueHeartbeat::KEY);
    }
}
