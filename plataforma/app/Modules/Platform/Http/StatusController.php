<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Application\CheckServices;
use App\Modules\Platform\Domain\ServiceStatus;
use Illuminate\Http\JsonResponse;

final class StatusController
{
    public function __invoke(CheckServices $check): JsonResponse
    {
        $services = $check();
        $ok = array_all($services, fn (ServiceStatus $s): bool => $s->ok);

        return new JsonResponse(
            ['data' => ['ok' => $ok, 'services' => $services]],
            $ok ? 200 : 503,
            ['Cache-Control' => 'no-store'],
        );
    }
}
