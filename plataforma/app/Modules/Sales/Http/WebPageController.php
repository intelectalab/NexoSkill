<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Agenda\Application\Contracts\OpenCampuses;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\Plans;
use App\Modules\Sales\Application\WebPages;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Donde la administración edita su página pública. Nada de esto se ve afuera hasta publicarlo. */
final readonly class WebPageController
{
    public function __construct(private WebPages $pages, private Features $features, private Offers $offers, private Plans $plans, private OpenCampuses $campuses) {}

    public function show(): JsonResponse
    {
        $sells = $this->features->sells();
        // Los cursos y las sedes de verdad, para la vista previa
        $catalog = $sells ? $this->offers->catalog([], []) : ['data' => [], 'bundles' => []];

        return new JsonResponse(['data' => [
            ...$this->state(), 'draft' => $this->pages->draft(), 'own_brand' => $this->pages->ownBrand(), 'sells' => $sells,
            'courses' => array_map(WebController::clean(...), $catalog['data']), 'bundles' => array_map(WebController::clean(...), $catalog['bundles']),
            'plans' => $sells ? $this->plans->listed() : [], 'campuses' => $this->campuses->all(),
        ]]);
    }

    public function save(Request $request): JsonResponse
    {
        $this->pages->save($request->all());

        return new JsonResponse(['data' => $this->state()]);
    }

    public function publish(): JsonResponse
    {
        $this->pages->publish();

        return new JsonResponse(['data' => $this->state()]);
    }

    public function turn(Request $request): JsonResponse
    {
        $request->validate(['open' => ['required', 'boolean']]);
        $this->pages->turn($request->boolean('open'));

        return new JsonResponse(['data' => $this->state()]);
    }

    public function versions(): JsonResponse
    {
        return new JsonResponse(['data' => $this->pages->versions()]);
    }

    public function bringBack(string $version): JsonResponse
    {
        $this->pages->bringBack($version);

        return $this->show();
    }

    /** @return array{open: bool, published_at: string|null, changed: bool} */
    private function state(): array
    {
        return ['open' => $this->features->showsWeb(), ...$this->pages->state()];
    }
}
