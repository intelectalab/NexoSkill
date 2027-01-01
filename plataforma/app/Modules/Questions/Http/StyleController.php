<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Modules\Questions\Application\OwnStyles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Los estilos propios: los arma la administración, los eligen los docentes y con ellos se dibuja lo que responde el alumno. */
final readonly class StyleController
{
    public function __construct(private OwnStyles $styles) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->styles->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $id = $this->save($request, null);

        return new JsonResponse(['data' => $this->styles->all(), 'id' => $id], 201);
    }

    public function update(Request $request, string $style): JsonResponse
    {
        $this->save($request, $style);

        return $this->index();
    }

    public function destroy(string $style): JsonResponse
    {
        $this->styles->remove($style);

        return $this->index();
    }

    private function save(Request $request, ?string $id): string
    {
        $color = 'regex:/^#[0-9a-fA-F]{6}$/D';
        $clean = $request->validate([
            'name' => ['required', 'string', 'max:40'],
            'base' => ['required', Rule::in(QuestionStyles::BUILT_IN)],
            'paint' => ['required', 'array'],
            'paint.background' => ['required', 'string', $color], 'paint.background2' => ['nullable', 'string', $color], 'paint.card' => ['nullable', 'string', $color],
            'paint.options' => ['required', 'array', 'list', 'size:4'], 'paint.options.*' => ['required', 'string', $color],
            'paint.option_ink' => ['required', 'string', $color], 'paint.accent' => ['required', 'string', $color], 'paint.ink' => ['required', 'string', $color],
            'paint.radius' => ['required', 'integer', 'between:0,32'], 'paint.weight' => ['required', 'integer', Rule::in([400, 500, 600, 700, 800])],
        ], ['name.max' => 'El nombre admite hasta 40 letras.', 'name.*' => 'Escribe un nombre.', 'base.*' => 'Elige de qué estilo partes.', 'paint.*' => 'Escribe el color así: #1d5fc4.', 'paint.options.*' => 'Escribe el color así: #1d5fc4.']);
        /** @var array<string, mixed> $paint */
        $paint = $clean['paint'];
        $of = fn (string $slot): string => strtolower((string) $paint[$slot]);
        $or = fn (string $slot): ?string => isset($paint[$slot]) ? $of($slot) : null;

        return $this->styles->save($id, trim($clean['name']), $clean['base'], [
            'background' => $of('background'), 'background2' => $or('background2'), 'card' => $or('card'),
            'options' => array_map(fn (string $c): string => strtolower($c), array_values((array) $paint['options'])),
            'option_ink' => $of('option_ink'), 'accent' => $of('accent'), 'ink' => $of('ink'), 'radius' => (int) $paint['radius'], 'weight' => (int) $paint['weight'],
        ]);
    }
}
