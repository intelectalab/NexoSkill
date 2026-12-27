<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamDashboard;
use App\Shared\Trend;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final readonly class DashboardController
{
    public function __invoke(Request $request, TeamDashboard $dashboard): JsonResponse
    {
        $clean = $request->validate(['days' => ['required', 'integer', Rule::in(array_keys(Trend::STEPS))]]);
        $me = $request->user('platform');
        abort_unless($me instanceof PlatformAdmin, 401);

        return new JsonResponse(['data' => $dashboard->of($me, (int) $clean['days'])]);
    }
}
