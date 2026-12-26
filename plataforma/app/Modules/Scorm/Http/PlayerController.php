<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Scorm\Application\Player;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Lo que hace el alumno. */
final readonly class PlayerController
{
    public function __construct(private Player $player, private CurrentPerson $person) {}

    public function show(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->player->show($this->person->id(), $course, $item)]);
    }

    public function open(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['again' => ['boolean']]);

        return new JsonResponse(['data' => $this->player->open($this->person->id(), $course, $item, self::origin($request), $request->boolean('again'))]);
    }

    public function commit(Request $request, string $course, string $item, string $attempt): JsonResponse
    {
        $request->validate(['data' => ['present', 'array', 'max:5000'], 'ended' => ['boolean']]);

        return new JsonResponse(['data' => $this->player->commit($this->person->id(), $course, $item, $attempt, (array) $request->input('data'), $request->boolean('ended'))]);
    }

    /** La dirección que muestra el navegador, que en las instituciones por ruta no es la que ve el resto de la aplicación. */
    public static function origin(Request $request): string
    {
        $origin = rtrim((string) $request->headers->get('Origin', $request->getSchemeAndHttpHost()), '/');
        $host = parse_url($origin, PHP_URL_HOST);
        abort_unless(preg_match('#^https?://[a-z0-9.-]+(:\d+)?$#iD', $origin) === 1 && in_array($host, [$request->getHost(), config()->string('tenancy.domain')], true), 403);

        return $origin;
    }
}
