<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\Preview;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Probar un tipo de actividad sin cuenta, desde el sitio de ventas. Solo con su ejemplo: nadie de afuera manda preguntas propias al motor.
 * Los ejemplos son los del editor. Los copia y los compara una prueba de la interfaz (questions/samples.test.ts).
 */
final readonly class SampleController
{
    private const string FILE = 'frontend/src/questions/samples.json';

    public function __invoke(Request $request, string $kind, Preview $preview): JsonResponse
    {
        /** @var array<string, array<string, mixed>> $samples */
        $samples = json_decode((string) file_get_contents(base_path(self::FILE)), true, 64, JSON_THROW_ON_ERROR);
        abort_unless(isset($samples[$kind]), 404);
        $request->validate(Preview::RULES);

        return new JsonResponse(['data' => $preview->of($request, fn () => null,
            // El navegador lee en voz alta el ejemplo que trae audio
            fn (array $shown): array => isset($shown['audio']) ? [...$shown, 'audio' => null] : $shown, ['kind' => $kind, ...$samples[$kind]])]);
    }
}
