<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Categories;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Las categorías con que se ordenan y se exploran los cursos. Cada cambio devuelve la lista entera. */
final readonly class CategoryController
{
    public function __construct(private Categories $categories) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->categories->all()]);
    }

    /** Si se parece a una que ya existe, no se crea hasta que se confirme: «Exxcel» casi siempre es «Excel». */
    public function save(Request $request, ?string $category = null): JsonResponse
    {
        /** @var array{name: string, drawing?: string|null, parent?: string|null} $data */
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'drawing' => ['nullable', 'string', 'max:40', 'regex:/^[a-z][a-z-]*$/D'], 'parent' => ['nullable', 'uuid']],
            ['name.*' => 'Escribe el nombre, de hasta 60 letras.', 'drawing.*' => 'Elige un dibujo de la lista.', 'parent.*' => 'Elige otra categoría de la lista.']);
        $request->validate(['sure' => ['boolean']]);
        if ($category === null && ! $request->boolean('sure') && ($alike = $this->categories->alike($data['name'])) !== []) {
            return new JsonResponse(['code' => 'ALIKE', 'message' => Categories::told($alike).' ¿Querías esa?', 'alike' => array_slice($alike, 0, 3)], 409);
        }
        $name = $this->categories->save($category, $data);

        return new JsonResponse(['data' => $this->categories->all(), 'name' => $name]);
    }

    public function uses(string $category): JsonResponse
    {
        return new JsonResponse(['data' => $this->categories->uses($category)]);
    }

    public function merge(Request $request, string $category): JsonResponse
    {
        $request->validate(['into' => ['required', 'uuid']], ['into.*' => 'Elige con cuál unirla.']);
        $this->categories->merge($category, $request->string('into')->value());

        return $this->index();
    }

    public function order(Request $request): JsonResponse
    {
        $request->validate(['ids' => ['required', 'array', 'list', 'max:300'], 'ids.*' => ['uuid', 'distinct']]);
        /** @var list<string> $ids */
        $ids = $request->array('ids');
        $this->categories->order($ids);

        return $this->index();
    }

    public function destroy(string $category): JsonResponse
    {
        $this->categories->remove($category);

        return $this->index();
    }
}
