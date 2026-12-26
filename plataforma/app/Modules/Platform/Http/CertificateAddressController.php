<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** Quien tiene un código no siempre sabe qué institución lo dio: aquí se encuentra la página donde se comprueba. */
final class CertificateAddressController
{
    public function __invoke(string $code): JsonResponse
    {
        $code = strtoupper($code);
        $slug = DB::connection('pgsql_platform')->table('certificates')->join('tenants', 'tenants.id', '=', 'certificates.tenant_id')->where('certificates.code', $code)->value('tenants.slug');
        if (! is_string($slug)) {
            return new JsonResponse(['code' => 'certificate_unknown', 'message' => 'No hay ningún certificado con ese código. Revisa que esté completo.'], 404);
        }

        return new JsonResponse(['data' => ['url' => str_replace('{slug}', $slug, config()->string('tenancy.institution_url'))."/certificado/$code"]], headers: ['X-Robots-Tag' => 'noindex']);
    }
}
