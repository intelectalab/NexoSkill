<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application\Contracts;

use Illuminate\Support\Facades\DB;

/** Con qué cara sale un correo: el nombre, el color y el logo de la institución. Con direcciones completas, porque se abre fuera. */
final readonly class MailBrand
{
    /** @param string $images dónde se ven las imágenes de un texto: las de NexoSkill están en otro sitio */
    public function __construct(public string $name, public string $color, public ?string $logo = null, public string $home = '', public string $images = '/api/v1/mail-images/%s.png') {}

    /** La institución de esta petición o de este encargo. */
    public static function now(): self
    {
        $row = DB::table('tenants')->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')->sole(['tenants.name', 'tenants.slug', 'tenant_settings.brand_color', 'tenant_settings.logo_file_id']);
        $home = str_replace('{slug}', (string) $row->slug, config()->string('tenancy.institution_url'));

        // Con el identificador, un logo nuevo no se queda con el que guardó el programa de correo
        return new self((string) $row->name, (string) $row->brand_color, $row->logo_file_id === null ? null : "$home/api/v1/institution/logo.png?v=".substr((string) $row->logo_file_id, -8), $home);
    }

    /** Lo que se escribe encima de su color: blanco o casi negro, lo que se lea mejor. */
    public function ink(): string
    {
        $light = fn (int $at): float => ($c = hexdec(substr($this->color, $at, 2)) / 255) <= 0.04045 ? $c / 12.92 : (($c + 0.055) / 1.055) ** 2.4;
        $shine = 0.2126 * $light(1) + 0.7152 * $light(3) + 0.0722 * $light(5);

        return 1.05 / ($shine + 0.05) >= 4.5 ? '#ffffff' : '#1c1c1c';
    }

    /** Dónde está una imagen que lleva el correo. */
    public function image(string $fileId): string
    {
        return $this->home.sprintf($this->images, $fileId);
    }
}
