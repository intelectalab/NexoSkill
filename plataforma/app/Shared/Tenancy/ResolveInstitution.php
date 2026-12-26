<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** La institución sale de la dirección. Nunca de una cabecera, del cuerpo ni de un parámetro. */
final readonly class ResolveInstitution
{
    /** En qué va su plan: nulo si es anterior a los planes. */
    public const string PLAN_STATE = 'plan_state';

    public function __construct(private TenantContext $context) {}

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $slug = self::slug($request->getHost());

        /** @var object{tenant_id: string, status: string, plan_state: string|null}|null $institution */
        $institution = $slug === null ? null
            : DB::selectOne('select tenant_id, status, plan_state from app.resolve_institution(?)', [$slug]);

        if ($institution === null) {
            return self::refuse(404, 'INSTITUTION_NOT_FOUND', 'Esta dirección no pertenece a ninguna institución.');
        }

        if ($institution->status !== 'ACTIVE') {
            return self::refuse(403, 'INSTITUTION_SUSPENDED', 'El acceso a esta institución está suspendido.');
        }

        // Se conserva todo: vuelve a abrir cuando se registra el pago
        if ($institution->plan_state === 'ENDED') {
            return self::refuse(403, 'INSTITUTION_ENDED', 'El plan de esta institución terminó. Su administración puede escribirle a NexoSkill.');
        }

        $request->attributes->set(self::PLAN_STATE, $institution->plan_state);
        $this->context->setTenant($institution->tenant_id);

        try {
            return $next($request);
        } finally {
            $this->context->clear();
        }
    }

    private static function slug(string $host): ?string
    {
        $suffix = '.'.config()->string('tenancy.domain');
        $slug = str_ends_with($host, $suffix) ? substr($host, 0, -strlen($suffix)) : '';

        return $slug === '' || str_contains($slug, '.') ? null : $slug;
    }

    private static function refuse(int $status, string $code, string $message): JsonResponse
    {
        return new JsonResponse(['code' => $code, 'message' => $message], $status, ['Cache-Control' => 'no-store']);
    }
}
