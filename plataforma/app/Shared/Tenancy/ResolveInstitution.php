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
    public function __construct(private TenantContext $context) {}

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $slug = self::slug($request->getHost());

        /** @var object{tenant_id: string, status: string}|null $institution */
        $institution = $slug === null ? null
            : DB::selectOne('select tenant_id, status from app.resolve_institution(?)', [$slug]);

        if ($institution === null) {
            return self::refuse(404, 'INSTITUTION_NOT_FOUND', 'Esta dirección no pertenece a ninguna institución.');
        }

        if ($institution->status !== 'ACTIVE') {
            return self::refuse(403, 'INSTITUTION_SUSPENDED', 'El acceso a esta institución está suspendido.');
        }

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
