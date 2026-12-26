<?php

declare(strict_types=1);

namespace App\Modules\Billing\Domain;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use RuntimeException;

/** No cabe uno más, o el plan no lo trae. */
final class PlanLimit extends RuntimeException
{
    /** Con el que avisa la base (app.plan_keep). */
    public const string SQLSTATE = 'NX402';

    public function __construct(public readonly string $key, public readonly int $used, public readonly int $limit)
    {
        parent::__construct(PlanKeys::sentence($key, $limit));
    }

    /** La base ya lo había agregado cuando contó. */
    public static function from(QueryException $e): ?self
    {
        if ($e->getCode() !== self::SQLSTATE || preg_match('/\{"key" : "(\w+)", "used" : (\d+), "limit" : (\d+)\}/', $e->getMessage(), $m) !== 1) {
            return null;
        }

        return new self($m[1], (int) $m[2], (int) $m[3]);
    }

    /** No es una falla: no va al registro de errores. */
    public function report(): bool
    {
        return true;
    }

    /** Un alumno o una familia nunca ve un límite: no puede resolverlo. */
    public function render(): JsonResponse
    {
        return in_array(app(TenantContext::class)->role(), ['TEACHER', 'COORDINATOR'], true)
            ? new JsonResponse(['code' => 'PLAN_LIMIT', 'message' => $this->getMessage(), 'key' => $this->key, 'used' => $this->used, 'limit' => $this->limit], 402)
            : new JsonResponse(['code' => 'UNAVAILABLE', 'message' => 'Por ahora no se puede completar. Escríbele a tu institución.'], 409);
    }
}
