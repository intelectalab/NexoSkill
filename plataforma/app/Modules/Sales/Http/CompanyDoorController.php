<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\Companies;
use App\Modules\Sales\Application\CompanyDoor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** El acceso del contacto de una empresa: la administración lo abre y lo cierra; la empresa entra con su enlace, sin cuenta. */
final readonly class CompanyDoorController
{
    public function __construct(private CompanyDoor $door, private Companies $companies) {}

    public function send(string $company): JsonResponse
    {
        $this->door->send($company);

        return $this->told($company);
    }

    public function close(string $company): JsonResponse
    {
        $this->door->close($company);

        return $this->told($company);
    }

    public function informed(string $company, string $deal): JsonResponse
    {
        $this->door->informed($company, $deal);

        return $this->told($company);
    }

    public function look(Request $request): JsonResponse
    {
        $page = $this->door->open(self::link($request));

        return $page === null
            ? new JsonResponse(['code' => 'LINK_EXPIRED', 'message' => 'Este enlace ya no sirve.'], 410)
            : new JsonResponse(['data' => $page]);
    }

    /** Responde siempre igual: no dice si el enlace fue de alguien. */
    public function again(Request $request): JsonResponse
    {
        $this->door->again(self::link($request));

        return new JsonResponse(null, 202);
    }

    private function told(string $company): JsonResponse
    {
        return new JsonResponse(['data' => $this->companies->find($company)]);
    }

    private static function link(Request $request): string
    {
        $request->validate(['link' => ['required', 'string', 'max:100']]);

        return $request->string('link')->value();
    }
}
