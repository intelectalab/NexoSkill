<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlanCouponStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Cupones de planes. Los crea quien maneja los precios y los aplica quien registra los pagos. */
final readonly class PlanCouponController
{
    public function __construct(private PlanCouponStore $coupons) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->coupons->all()]);
    }

    public function save(Request $request, ?string $coupon = null): JsonResponse
    {
        $request->merge(['code' => mb_strtoupper($request->string('code')->trim()->value())]);
        $request->validate(['code' => ['required', 'string', 'regex:/^[A-Z0-9]{3,20}$/D', Rule::unique('pgsql_platform.platform_coupons', 'code')->ignore($coupon)], 'percent' => ['required', 'integer', 'between:1,90'], 'max_uses' => ['required', 'integer', 'between:1,100000'],
            'starts_on' => ['required', 'date_format:Y-m-d'], 'ends_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:starts_on'], 'active' => ['required', 'boolean']],
            ['code.unique' => 'Ya existe un cupón con ese código.', 'code.*' => 'El código lleva de 3 a 20 letras o números, sin espacios.', 'percent.*' => 'El descuento va de 1 a 90.', 'max_uses.*' => 'Indica cuántas veces se puede usar.', 'starts_on.*' => 'Elige desde qué día vale.', 'ends_on.*' => 'Elige un día igual o posterior al primero.']);
        $this->coupons->save($coupon, ['code' => $request->string('code')->value(), 'percent_off' => $request->integer('percent'), 'max_uses' => $request->integer('max_uses'), 'starts_on' => $request->string('starts_on')->value(), 'ends_on' => $request->string('ends_on')->value(), 'is_active' => $request->boolean('active')]);

        return $this->index()->setStatusCode($coupon === null ? 201 : 200);
    }
}
