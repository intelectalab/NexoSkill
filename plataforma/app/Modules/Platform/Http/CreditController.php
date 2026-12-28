<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\CreditStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** «Créditos de IA», del lado de NexoSkill. */
final readonly class CreditController
{
    private const array TARIFFS = ['QUESTION', 'SHORT', 'MEDIUM', 'LONG', 'OUTLINE'];

    private const int MOST_PACKS = 5;

    public function __construct(private CreditStore $credits) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->credits->all()]);
    }

    public function save(Request $request): JsonResponse
    {
        $clean = $request->validate([
            'packs' => ['present', 'array', 'list', 'max:'.self::MOST_PACKS], 'packs.*.id' => ['nullable', 'uuid'], 'packs.*.credits' => ['required', 'integer', 'between:1,1000000', 'distinct'],
            'packs.*.price' => ['required', 'numeric', 'between:0.01,999999'], 'packs.*.valid_months' => ['required', Rule::in([1, 12])],
            'tariffs' => ['required', 'array:'.implode(',', self::TARIFFS), 'required_array_keys:'.implode(',', self::TARIFFS)], 'tariffs.*' => ['integer', 'between:1,1000'],
            'plan_valid_months' => ['required', Rule::in([1, 12])], 'daily_usd' => ['required', 'numeric', 'between:0,99999'], 'daily_free_usd' => ['required', 'numeric', 'between:0,99999'],
            'storage_gb_usd' => ['nullable', 'numeric', 'between:0,999'],
        ], [
            'packs.max' => 'Hasta '.self::MOST_PACKS.' paquetes.', 'packs.*.credits.distinct' => 'Hay dos paquetes con la misma cantidad.', 'packs.*.credits.*' => 'Escribe cuántos créditos trae.', 'packs.*.price.*' => 'Escribe su precio.',
            'packs.*.valid_months.*' => 'Elige cuánto dura.', 'tariffs.*' => 'Escribe un número de 1 a 1,000.', 'daily_usd.*' => 'Escribe el tope del día, en dólares.', 'daily_free_usd.*' => 'Escribe el tope del día, en dólares.', 'storage_gb_usd.*' => 'Escribe cuánto cuesta, en dólares.',
        ]);
        $this->credits->save([
            'packs' => array_map(fn (array $p): array => ['id' => $p['id'] ?? null, 'credits' => (int) $p['credits'], 'price' => (float) $p['price'], 'valid_months' => (int) $p['valid_months']], array_values($clean['packs'])),
            'tariffs' => array_map(intval(...), $clean['tariffs']),
            'config' => ['plan_valid_months' => (int) $clean['plan_valid_months'], 'daily_usd' => (float) $clean['daily_usd'], 'daily_free_usd' => (float) $clean['daily_free_usd'], 'storage_gb_usd' => isset($clean['storage_gb_usd']) ? (float) $clean['storage_gb_usd'] : null],
        ]);

        return $this->index();
    }

    public function confirm(Request $request, string $purchase): JsonResponse
    {
        $request->validate(['method' => ['required', Rule::in(['YAPE', 'TRANSFER', 'DEPOSIT'])], 'reference' => ['required', 'string', 'max:60']], ['method.*' => 'Elige cómo pagó.', 'reference.*' => 'Escribe el número de operación.']);
        $this->credits->confirm($purchase, $request->string('method')->value(), $request->string('reference')->trim()->value(), self::admin($request));

        return $this->index();
    }

    public function reject(Request $request, string $purchase): JsonResponse
    {
        $this->credits->reject($purchase, self::reason($request, 'note'), self::admin($request));

        return $this->index();
    }

    public function refund(Request $request, string $purchase): JsonResponse
    {
        $this->credits->refund($purchase, self::reason($request, 'note'), self::admin($request));

        return $this->index();
    }

    public function gift(Request $request): JsonResponse
    {
        $request->validate(['client_id' => ['required', 'uuid'], 'credits' => ['required', 'integer', 'between:1,10000']], ['client_id.*' => 'Elige un cliente.', 'credits.*' => 'Escribe un número de 1 a 10,000.']);
        $this->credits->gift($request->string('client_id')->value(), $request->integer('credits'), self::reason($request, 'reason'), self::admin($request));

        return $this->index();
    }

    private static function reason(Request $request, string $field): string
    {
        $request->validate([$field => ['required', 'string', 'max:200']], ["$field.*" => 'Escribe el motivo.']);

        return $request->string($field)->trim()->value();
    }

    private static function admin(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }
}
