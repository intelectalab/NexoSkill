<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Domain\Landing;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** La portada y las instituciones que aparecen en ella. */
final class LandingStore
{
    /** @return array<string, mixed> */
    public function content(): array
    {
        $json = $this->db()->table('platform_landing')->value('content_json');
        /** @var array<string, mixed> $saved */
        $saved = is_string($json) ? json_decode($json, true, 16, JSON_THROW_ON_ERROR) : [];

        return [...Landing::DEFAULT, ...array_intersect_key($saved, Landing::DEFAULT)];
    }

    /** @param array<string, mixed> $content */
    public function save(array $content, string $adminId): void
    {
        $this->write(['content_json' => json_encode($content, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)], $adminId);
    }

    public function imagePath(): ?string
    {
        $path = $this->db()->table('platform_landing')->value('image_path');

        return is_string($path) ? $path : null;
    }

    /** Reemplaza la imagen, o la quita si no llega ninguna. */
    public function saveImage(?string $webp, string $adminId): void
    {
        $disk = Storage::disk(config()->string('filesystems.files_disk'));
        $path = $webp === null ? null : 'platform/landing/'.Str::uuid7().'.webp';

        if ($path !== null) {
            $disk->put($path, (string) $webp);
        }

        $before = $this->db()->transaction(function () use ($path, $adminId): ?string {
            $before = $this->db()->table('platform_landing')->lockForUpdate()->value('image_path');
            $this->write(['image_path' => $path], $adminId);

            return is_string($before) ? $before : null;
        });

        if ($before !== null) {
            $disk->delete($before);
        }
    }

    /**
     * Solo lo que cualquiera vería al abrir la dirección de cada una.
     *
     * @return list<array{name: string, url: string, level: string, brand_color: string, logo: string|null}>
     */
    public function institutions(): array
    {
        return array_values($this->db()->table('tenants')->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')
            ->where('tenants.status', 'ACTIVE')->where('tenants.listed', true)
            ->orderBy('tenants.name')->orderBy('tenants.id')->limit(1000)
            ->get(['tenants.name', 'tenants.slug', 'tenant_settings.level', 'tenant_settings.brand_color', 'tenant_settings.logo_file_id'])
            ->map(fn (object $row): array => [
                'name' => $row->name,
                'url' => str_replace('{slug}', $row->slug, config()->string('tenancy.institution_url')),
                'level' => $row->level,
                'brand_color' => $row->brand_color,
                // Por ruta también con subdominios: la portada solo carga imágenes de su propio sitio
                'logo' => $row->logo_file_id === null ? null : "/{$row->slug}/api/v1/institution/logo?v={$row->logo_file_id}",
            ])->all());
    }

    /** @param array<string, string|null> $values */
    private function write(array $values, string $adminId): void
    {
        $this->db()->table('platform_landing')->updateOrInsert(['id' => 1], [...$values, 'updated_by' => $adminId, 'updated_at' => now()]);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
