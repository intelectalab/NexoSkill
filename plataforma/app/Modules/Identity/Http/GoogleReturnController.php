<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Infrastructure\GoogleAccounts;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/** Google o Microsoft vuelven aquí y esto los devuelve a su institución. Lo que trae va tras «#»: no queda en ningún registro. */
final class GoogleReturnController
{
    public function __invoke(Request $request): RedirectResponse
    {
        $state = $request->query('state');
        $code = $request->query('code');
        $back = is_string($state) ? GoogleAccounts::backFrom($state) : null;
        if ($back === null) {
            return new RedirectResponse('/');
        }

        $with = str_contains($request->path(), 'microsoft') ? 'microsoft' : 'google';

        return new RedirectResponse("$back/#$with=".(is_string($code) ? rawurlencode($code).'&'.rawurlencode((string) $state) : ''), 302, ['Referrer-Policy' => 'no-referrer', 'Cache-Control' => 'no-store']);
    }
}
