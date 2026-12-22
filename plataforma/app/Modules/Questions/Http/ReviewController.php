<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\AnswerReviews;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class ReviewController
{
    public function __construct(private AnswerReviews $reviews) {}

    public function show(string $attempt): JsonResponse
    {
        return new JsonResponse(['data' => $this->reviews->show($attempt)]);
    }

    public function grade(Request $request, string $attempt): JsonResponse
    {
        $request->validate([
            'answers' => ['required', 'array', 'max:50'], 'answers.*.id' => ['required', 'uuid'], 'answers.*.points' => ['required', 'decimal:0,2'],
            'answers.*.comment' => ['nullable', 'string', 'max:2000'], 'answers.*.met' => ['array'], 'answers.*.met.*' => ['string'], 'reason' => ['nullable', 'string', 'max:300'],
        ], ['answers.*.points.*' => 'Pon el puntaje de cada respuesta, con hasta dos decimales.', 'answers.*.comment.*' => 'El comentario admite hasta 2000 letras.', 'reason.*' => 'El motivo admite hasta 300 letras.']);

        /** @var list<array{id: string, points: int|float|string, comment?: string|null, met?: list<string>}> $answers */
        $answers = array_values((array) $request->input('answers'));
        $this->reviews->grade($attempt, array_map(fn (array $a): array => ['id' => $a['id'], 'points' => (float) $a['points'],
            'comment' => trim((string) ($a['comment'] ?? '')) ?: null, 'met' => $a['met'] ?? []], $answers), trim($request->string('reason')->value()) ?: null);

        return new JsonResponse(['data' => $this->reviews->show($attempt)]);
    }
}
