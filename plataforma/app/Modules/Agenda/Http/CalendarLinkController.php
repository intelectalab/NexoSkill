<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\CalendarLink;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** El enlace para ver el calendario en Google, Outlook o Apple. */
final readonly class CalendarLinkController
{
    public function __construct(private CalendarLink $link) {}

    public function show(Request $request): JsonResponse
    {
        return self::answer($request, $this->link->token());
    }

    public function renew(Request $request): JsonResponse
    {
        return self::answer($request, $this->link->renew());
    }

    public function destroy(): JsonResponse
    {
        $this->link->remove();

        return new JsonResponse(null, 204);
    }

    public function feed(Request $request, string $token): Response
    {
        $file = $this->link->feed($token, $request->getSchemeAndHttpHost()) ?? abort(404);

        return new Response($file, 200, ['Content-Type' => 'text/calendar; charset=utf-8', 'Cache-Control' => 'private, no-store', 'Content-Disposition' => 'inline; filename="nexoskill.ics"', 'X-Robots-Tag' => 'noindex']);
    }

    private static function answer(Request $request, ?string $token): JsonResponse
    {
        return new JsonResponse(['data' => ['url' => $token === null ? null : $request->getSchemeAndHttpHost()."/api/v1/calendar/feed/$token.ics"]]);
    }
}
