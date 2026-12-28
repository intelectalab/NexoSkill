<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Domain\Landing;
use Illuminate\Contracts\Filesystem\Filesystem;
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
        $this->db()->table('platform_landing')->updateOrInsert(['id' => 1], [
            'content_json' => json_encode($content, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'updated_by' => $adminId, 'updated_at' => now(),
        ]);
    }

    /**
     * Las que cambió el equipo; las demás muestran la inicial.
     *
     * @return array<string, array{url: string, alt: string, x: int, y: int}>
     */
    public function images(): array
    {
        return $this->db()->table('platform_images')->get()->mapWithKeys(fn (object $row): array => [$row->box => [
            // Cambia con cada imagen nueva: el navegador no muestra una guardada de antes
            'url' => "/api/v1/landing/images/{$row->box}?v=".basename($row->path, '.webp'),
            'alt' => $row->alt, 'x' => $row->x, 'y' => $row->y, 'author' => $row->author, 'source_url' => $row->source_url, 'license' => $row->license,
        ]])->all();
    }

    public function imagePath(string $box): ?string
    {
        $path = $this->db()->table('platform_images')->where('box', $box)->value('path');

        return is_string($path) ? $path : null;
    }

    public function saveImage(string $box, string $webp, string $adminId): void
    {
        $path = 'platform/landing/'.Str::uuid7().'.webp';
        $this->disk()->put($path, $webp);
        $before = $this->db()->transaction(function () use ($box, $path, $adminId): ?string {
            $before = $this->db()->table('platform_images')->where('box', $box)->lockForUpdate()->value('path');
            $this->db()->table('platform_images')->updateOrInsert(['box' => $box], ['path' => $path, 'alt' => '', 'x' => 50, 'y' => 50, 'author' => '', 'source_url' => '', 'license' => '', 'updated_by' => $adminId, 'updated_at' => now()]);

            return is_string($before) ? $before : null;
        });
        if ($before !== null) {
            $this->disk()->delete($before);
        }
    }

    /** @param array{alt: string, x: int, y: int, author: string, source_url: string, license: string} $data */
    public function describeImage(string $box, array $data, string $adminId): void
    {
        $found = $this->db()->table('platform_images')->where('box', $box)->update([...$data, 'updated_by' => $adminId, 'updated_at' => now()]);
        abort_if($found === 0, 404);
    }

    public function removeImage(string $box): void
    {
        $path = $this->imagePath($box);
        if ($path !== null && $this->db()->table('platform_images')->where('box', $box)->where('path', $path)->delete() > 0) {
            $this->disk()->delete($path);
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

    private function disk(): Filesystem
    {
        return Storage::disk(config()->string('filesystems.files_disk'));
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
