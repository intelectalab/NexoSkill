<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\ServiceProbe;
use Illuminate\Support\Facades\Redis;

final class RedisProbe implements ServiceProbe
{
    public function code(): string
    {
        return 'redis';
    }

    public function check(): bool
    {
        return (bool) Redis::connection()->command('ping');
    }
}
