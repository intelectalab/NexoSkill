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

    public function save(Request $request, ?string $category = null): JsonResponse
    {
        /** @var array{name: string, drawing?: string|null} $data */
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'drawing' => ['nullable', 'string', 'max:40', 'regex:/^[a-z][a-z-]*$/D']],
            ['name.*' => 'Escribe el nombre, de hasta 60 letras.', 'drawing.*' => 'Elige un dibujo de la lista.']);
        $this->categories->save($category, $data);

        return $this->index();
    }

    public function order(Request $request): JsonResponse
    {
        $request->validate(['ids' => ['required', 'array', 'list', 'max:100'], 'ids.*' => ['uuid', 'distinct']]);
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
