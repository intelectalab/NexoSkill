<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Tenancy\Application\Contracts\EmbedSites;
use App\Modules\Tenancy\Application\Contracts\Look;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;

/** El estilo de cada institución, visto por el equipo, y los estilos que guarda para repetirlos. */
final class StyleStore
{
    /** @return array<string, mixed>|null */
    public function of(string $institution): ?array
    {
        $row = $this->db()->table('tenants')->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')->where('tenants.id', $institution)
            ->first(['tenants.id', 'tenants.name', 'tenant_settings.level', 'tenant_settings.own_brand', 'tenant_settings.brand_color', 'tenant_settings.style', 'tenant_settings.look_json', 'tenant_settings.classic_look', 'tenant_settings.embed_sites']);

        return $row === null ? null : ['id' => $row->id, 'name' => $row->name, 'level' => $row->level, 'own_brand' => $row->own_brand,
            'brand_color' => $row->brand_color, 'style' => $row->style, 'look' => Look::of($row->look_json), 'classic_look' => $row->classic_look, 'embed_sites' => EmbedSites::of($row->embed_sites)];
    }

    /**
     * De qué sitios puede mostrar algo en sus textos.
     *
     * @param  list<string>  $sites
     */
    public function embed(string $institution, array $sites, string $adminId): bool
    {
        return $this->db()->transaction(function () use ($institution, $sites, $adminId): bool {
            $now = $this->db()->table('tenant_settings')->where('tenant_id', $institution)->lockForUpdate()->first(['embed_sites']);
            if ($now === null) {
                return false;
            }
            $before = EmbedSites::of($now->embed_sites);
            $sites = array_values(array_intersect(EmbedSites::ALL, $sites));
            if ($sites !== $before) {
                $this->db()->table('tenant_settings')->where('tenant_id', $institution)->update(['embed_sites' => '{'.implode(',', $sites).'}', 'updated_at' => now()]);
                $this->db()->table('audit_events')->insert([
                    'tenant_id' => $institution, 'platform_admin_id' => $adminId, 'action' => 'institution.embed_sites', 'subject_type' => 'institution',
                    'subject_id' => $institution, 'changes_json' => json_encode(['embed_sites' => [$before, $sites]], JSON_THROW_ON_ERROR), 'ip_address' => request()->ip(),
                ]);
            }

            return true;
        });
    }

    /** Repetir el mismo estilo no deja otra línea en la auditoría de la institución. */
    public function put(string $institution, string $color, string $style, ?string $look, string $adminId): bool
    {
        return $this->db()->transaction(function () use ($institution, $color, $style, $look, $adminId): bool {
            $now = $this->db()->table('tenant_settings')->where('tenant_id', $institution)->lockForUpdate()->first(['brand_color', 'style', 'look_json']);
            if ($now === null) {
                return false;
            }
            $before = ['brand_color' => $now->brand_color, 'style' => $now->style, 'look_json' => Look::toJson(Look::of($now->look_json))];
            $changes = array_filter(['brand_color' => $color, 'style' => $style, 'look_json' => $look], fn (?string $value, string $field): bool => $value !== $before[$field], ARRAY_FILTER_USE_BOTH);
            if ($changes !== []) {
                $this->db()->table('tenant_settings')->where('tenant_id', $institution)->update([...$changes, 'updated_at' => now()]);
                $log = [];
                foreach ($changes as $field => $value) {
                    $log[$field] = $field === 'look_json' ? [Look::of($before[$field]), Look::of($value)] : [$before[$field], $value];
                }
                $this->db()->table('audit_events')->insert([
                    'tenant_id' => $institution, 'platform_admin_id' => $adminId, 'action' => 'institution.appearance_changed', 'subject_type' => 'institution',
                    'subject_id' => $institution, 'changes_json' => json_encode($log, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'ip_address' => request()->ip(),
                ]);
            }

            return true;
        });
    }

    /** @return list<array<string, mixed>> */
    public function saved(): array
    {
        return array_values($this->db()->table('platform_styles')->orderByRaw('lower(name)')->limit(200)->get()->map(fn (object $s): array => [
            'id' => $s->id, 'name' => $s->name, 'brand_color' => $s->brand_color, 'style' => $s->style, 'look' => Look::of($s->look_json), 'shared' => $s->shared,
        ])->all());
    }

    /** Con el nombre de uno que ya está, lo reemplaza. */
    public function save(string $name, string $color, string $style, ?string $look, string $adminId): void
    {
        $values = ['name' => $name, 'brand_color' => $color, 'style' => $style, 'look_json' => $look, 'created_by' => $adminId];
        $this->db()->transaction(function () use ($name, $values): void {
            if ($this->db()->table('platform_styles')->whereRaw('lower(name) = lower(?)', [$name])->update($values) === 0) {
                $this->db()->table('platform_styles')->insert($values);
            }
        });
    }

    /** Que lo vean todas las instituciones en «Logo y colores». */
    public function share(string $id, bool $shared): void
    {
        abort_if($this->db()->table('platform_styles')->where('id', $id)->update(['shared' => $shared]) === 0, 404);
    }

    public function remove(string $id): void
    {
        abort_if($this->db()->table('platform_styles')->where('id', $id)->delete() === 0, 404);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
