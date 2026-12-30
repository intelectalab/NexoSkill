<?php

declare(strict_types=1);

namespace App\Modules\Reports\Http;

use Illuminate\Http\Request;

/** Qué parte se mira de un informe, leída de la dirección. */
final class Scope
{
    /** @return array{group: string|null, own: array<array-key, mixed>, from: string|null, to: string|null} */
    public static function of(Request $request): array
    {
        $request->validate(['group' => ['nullable', 'uuid'], 'own' => ['nullable', 'array', 'max:20'], 'from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', ...($request->filled('from') ? ['after_or_equal:from'] : [])]],
            ['to.after_or_equal' => 'La última fecha va después de la primera.', 'from.*' => 'Elige una fecha.', 'to.*' => 'Elige una fecha.']);
        $text = fn (string $name): ?string => $request->string($name)->value() ?: null;

        return ['group' => $text('group'), 'own' => $request->array('own'), 'from' => $text('from'), 'to' => $text('to')];
    }
}
