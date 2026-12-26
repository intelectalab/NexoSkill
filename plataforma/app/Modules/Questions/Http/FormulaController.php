<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Domain\LatexToLine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Lo que se armó en el editor visual, en la escritura en línea. No guarda nada. */
final readonly class FormulaController
{
    public function __invoke(Request $request): JsonResponse
    {
        /** @var array{latex: string} $input */
        $input = $request->validate(['latex' => ['required', 'string', 'max:2000']]);
        $line = LatexToLine::sentence($input['latex'])
            ?? throw ValidationException::withMessages(['latex' => 'Esta fórmula se puede mostrar, pero no calcular. Revisa que esté completa.']);

        return new JsonResponse(['data' => ['line' => $line]]);
    }
}
