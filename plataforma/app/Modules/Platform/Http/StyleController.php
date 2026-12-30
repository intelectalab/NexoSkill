<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\StyleStore;
use App\Modules\Tenancy\Application\Contracts\EmbedSites;
use App\Modules\Tenancy\Application\Contracts\Look;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** El equipo le pone su estilo a cualquier institución, y guarda los que quiere repetir. */
final readonly class StyleController
{
    public function __construct(private StyleStore $styles) {}

    public function show(string $institution): JsonResponse
    {
        return new JsonResponse(['data' => $this->styles->of($institution) ?? abort(404)]);
    }

    public function update(Request $request, string $institution): JsonResponse
    {
        abort_unless($this->styles->put($institution, ...self::chosen($request), adminId: self::adminId($request)), 404);

        return $this->show($institution);
    }

    public function sites(Request $request, string $institution): JsonResponse
    {
        $request->validate(['sites' => ['present', 'array', 'list'], 'sites.*' => ['string', 'distinct', Rule::in(EmbedSites::ALL)]]);
        /** @var list<string> $sites */
        $sites = $request->array('sites');
        abort_unless($this->styles->embed($institution, $sites, self::adminId($request)), 404);

        return $this->show($institution);
    }

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->styles->saved()]);
    }

    public function store(Request $request): JsonResponse
    {
        $chosen = self::chosen($request);
        $request->validate(['name' => ['required', 'string', 'max:60']], ['name.*' => 'Escribe un nombre, de hasta 60 letras.']);
        $this->styles->save($request->string('name')->squish()->value(), ...$chosen, adminId: self::adminId($request));

        return $this->index()->setStatusCode(201);
    }

    public function share(Request $request, string $style): JsonResponse
    {
        $request->validate(['shared' => ['required', 'boolean']]);
        $this->styles->share($style, $request->boolean('shared'));

        return $this->index();
    }

    public function destroy(string $style): JsonResponse
    {
        $this->styles->remove($style);

        return $this->index();
    }

    /** @return array{color: string, style: string, look: string|null} */
    private static function chosen(Request $request): array
    {
        Look::prepare($request);
        // Aquí se guarda el estilo entero: no hay nada que conservar de antes
        $request->validate(['style' => ['required'], 'look' => ['required', 'array']], Look::messages());
        $request->validate(Look::rules(), Look::messages());

        return ['color' => $request->string('brand_color')->value(), 'style' => $request->string('style')->value(), 'look' => Look::toJson($request->array('look'))];
    }

    private static function adminId(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }
}
