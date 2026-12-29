<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Http;

use App\Modules\Certificates\Application\Templates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class TemplateController
{
    public function __construct(private Templates $templates) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->templates->all()]);
    }

    public function save(Request $request, ?string $template = null): JsonResponse
    {
        $request->validate([
            'name' => ['required', 'string', 'max:60'], 'title' => ['required', 'string', 'max:60'], 'body' => ['required', 'string', 'max:200'], 'color' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'hours' => ['nullable', 'integer', 'between:1,5000'], 'signer_name' => ['nullable', 'string', 'max:120'], 'signer_role' => ['nullable', 'string', 'max:120'], 'layout' => ['sometimes', 'nullable', 'array'],
        ], ['name.*' => 'Escribe un nombre, de hasta 60 letras.', 'title.*' => 'Escribe el título, de hasta 60 letras.', 'body.*' => 'Escribe el texto, de hasta 200 letras.', 'color.*' => 'Elige un color.',
            'hours.*' => 'De 1 a 5000 horas, o déjalo vacío.', 'signer_name.*' => 'Hasta 120 letras.', 'signer_role.*' => 'Hasta 120 letras.']);
        $text = fn (string $key): string => $request->string($key)->squish()->value();
        $id = $this->templates->save($template, [
            'name' => $text('name'), 'title' => $text('title'), 'body' => $text('body'), 'color' => mb_strtolower($text('color')), 'hours' => $request->integer('hours') ?: null,
            'signer_name' => $text('signer_name') ?: null, 'signer_role' => $text('signer_name') === '' ? null : ($text('signer_role') ?: null),
        ], $request->has('layout') ? ($request->input('layout') === null ? null : $request->array('layout')) : false);

        return new JsonResponse(['data' => $this->templates->all(), 'id' => $id]);
    }

    public function destroy(string $template): JsonResponse
    {
        $this->templates->remove($template);

        return $this->index();
    }
}
