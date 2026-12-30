<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Certificates\Application\Contracts\CertificateParcels;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class CarryCertificates implements CertificateParcels
{
    public function __construct(private TenantContext $context, private Plan $plan, private Layouts $layouts, private Issuer $issuer) {}

    public function pack(string $courseId): array
    {
        $settings = DB::table('certificate_settings')->where('course_id', $courseId)->orderBy('position')->orderBy('id')->get();
        // Las propias del curso, y las de la institución que entrega: allá no están
        $templates = DB::table('certificate_templates')->where('course_id', $courseId)->orWhereIn('id', $settings->pluck('template_id')->filter()->all())->orderByRaw('course_id is null')->orderBy('created_at')->orderBy('id')->get();
        $data = fn (stdClass $row): array => (array) $row;

        return ['settings' => array_values($settings->map($data)->all()), 'templates' => array_values($templates->map($data)->all())];
    }

    public function unpack(array $parcel, string $courseId, callable $newId): array
    {
        if ($parcel['settings'] === [] && $parcel['templates'] === []) {
            return ['certificates' => [], 'left' => []];
        }
        if (! $this->plan->allows('CERTIFICATES')) {
            return ['certificates' => [], 'left' => ['Sus certificados: el plan de la institución no los incluye.']];
        }
        $own = ['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId];
        $templates = $certificates = $names = $left = [];
        foreach ($parcel['templates'] as $t) {
            $templates[(string) $t['id']] = $id = $newId((string) $t['id']."|$courseId");
            // Una propia y una de la institución podían llamarse igual; aquí las dos son del curso
            $name = (string) $t['name'];
            for ($n = 2; isset($names[mb_strtolower($name)]); $n++) {
                $name = mb_substr((string) $t['name'], 0, 54)." ($n)";
            }
            $names[mb_strtolower($name)] = true;
            [$layout, $lost] = $t['layout_json'] === null ? [null, 0] : $this->layouts->carried((string) $t['layout_json']);
            $lost > 0 && $left[] = $lost === 1 ? "Una imagen del certificado «{$name}»: no se pudo copiar. Ponla otra vez en su diseño." : "$lost imágenes del certificado «{$name}»: no se pudieron copiar. Ponlas otra vez en su diseño.";
            DB::table('certificate_templates')->insert([...$t, ...$own, 'id' => $id, 'name' => $name, 'layout_json' => $layout]);
        }
        foreach ($parcel['settings'] as $s) {
            $certificates[(string) $s['id']] = $id = $newId((string) $s['id']);
            // Sus secciones son de allá, y una fecha que ya pasó lo repartiría sin que nadie lo pida
            $why = match (true) {
                ($s['audience'] ?? 'ALL') === 'GROUP' => 'era para una sección de allá: queda apagado hasta que elijas para quién es.',
                ($s['give_on'] ?? null) !== null && (string) $s['give_on'] < $this->issuer->today() => 'su fecha de entrega ya pasó: queda apagado hasta que elijas otra.',
                default => null,
            };
            $why !== null && $s['is_enabled'] && $left[] = "El certificado «{$s['name']}» $why";
            DB::table('certificate_settings')->insert([...$s, ...$own, 'group_id' => null, 'dated_at' => null, 'is_enabled' => $s['is_enabled'] && $why === null, 'id' => $id, 'template_id' => $s['template_id'] === null ? null : $templates[(string) $s['template_id']]]);
        }

        return ['certificates' => $certificates, 'left' => $left];
    }
}
