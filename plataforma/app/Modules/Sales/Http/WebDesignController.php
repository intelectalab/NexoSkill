<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\WebDesigns;
use App\Modules\Sales\Application\WebPages;
use App\Modules\Sales\Domain\WebBody;
use App\Modules\Tenancy\Application\Contracts\Look;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Los diseños que guarda una institución. Sin marca propia en su plan no hay qué guardar. */
final readonly class WebDesignController
{
    public function __construct(private WebDesigns $designs, private WebPages $pages) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->designs->all(), 'shared' => $this->designs->shared()]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($this->pages->ownBrand(), 403, 'Tu plan no incluye cambiar el diseño.');
        $request->validate(['kind' => ['required', 'in:PAGE,SECTION,STYLE'], 'name' => ['required', 'string', 'max:60'], 'body' => ['required', 'array']], ['name.*' => 'Escribe un nombre, de hasta 60 letras.']);
        /** @var 'PAGE'|'SECTION'|'STYLE' $kind */
        $kind = $request->string('kind')->value();
        $this->designs->keep($kind, $request->string('name')->squish()->value(), match ($kind) {
            // La misma revisión que al guardar la página: lo que no se podría publicar tampoco se guarda aquí
            'PAGE' => WebBody::read(['sections' => $request->input('body.sections')]),
            'SECTION' => ['section' => WebBody::read(['sections' => [$request->input('body.section')]])['sections'][0]],
            'STYLE' => self::style($request),
        });

        return $this->index()->setStatusCode(201);
    }

    public function destroy(string $design): JsonResponse
    {
        $this->designs->drop($design);

        return $this->index();
    }

    /** @return array<string, mixed> */
    private static function style(Request $request): array
    {
        $style = new Request;
        $style->merge($request->array('body'));
        Look::prepare($style);
        $style->validate(['style' => ['required'], 'look' => ['required', 'array'], ...Look::rules()], Look::messages());

        return ['brand_color' => $style->string('brand_color')->value(), 'style' => $style->string('style')->value(), 'look' => json_decode(Look::toJson($style->array('look')) ?? 'null', true)];
    }
}
