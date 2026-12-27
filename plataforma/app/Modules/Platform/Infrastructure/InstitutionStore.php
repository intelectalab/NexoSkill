<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Las instituciones, vistas por el equipo de NexoSkill. Todo cambio queda en la auditoría de la institución. */
final class InstitutionStore
{
    private const array COLUMNS = [
        'tenants.id', 'tenants.name', 'tenants.slug', 'tenants.status', 'tenants.listed', 'tenants.created_at',
        'tenant_settings.own_brand', 'tenant_settings.brand_color', 'tenant_settings.level', 'tenant_settings.contact_email', 'tenant_settings.contact_phone',
    ];

    /** @return LengthAwarePaginator<int, stdClass> */
    public function search(string $text): LengthAwarePaginator
    {
        $like = '%'.addcslashes($text, '%_\\').'%';

        return $this->query()
            ->when($text !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w
                ->whereLike('tenants.name', $like)->orWhereLike('tenants.slug', $like)))
            ->orderBy('tenants.name')->orderBy('tenants.id')
            // De qué prospecto nació, para volver a su historia
            ->paginate(20, [...self::COLUMNS, DB::raw('(SELECT l.id FROM platform_leads l WHERE l.client_id = tenants.id LIMIT 1) AS lead_id')]);
    }

    public function find(string $id): ?stdClass
    {
        return $this->query()->where('tenants.id', $id)->first(self::COLUMNS);
    }

    /**
     * @param  array{name: string, slug: string, listed: bool, own_brand: bool, brand_color: string, level: string, contact_email: string|null, contact_phone: string|null}  $data
     * @param  string|null  $adminId  nulo: la creó la propia persona al registrarse
     * @param  'INSTITUTION'|'TEACHER'  $kind
     */
    public function create(array $data, ?string $adminId, string $kind = 'INSTITUTION'): string
    {
        $id = (string) Str::uuid7();

        $this->db()->transaction(function () use ($id, $data, $adminId, $kind): void {
            $this->db()->table('tenants')->insert(['id' => $id, 'name' => $data['name'], 'slug' => $data['slug'], 'listed' => $data['listed'], 'kind' => $kind]);
            $this->db()->table('tenant_settings')->insert(['tenant_id' => $id, ...self::settings($data)]);
            $this->audit($id, $adminId, $adminId === null ? 'institution.signed_up' : 'institution.created', $data);
            $kind === 'INSTITUTION' && ClientFollowUp::welcome($id);
        });

        return $id;
    }

    /** @param array{name: string, listed: bool, own_brand: bool, brand_color: string, level: string, contact_email: string|null, contact_phone: string|null} $data */
    public function update(string $id, array $data, string $adminId): bool
    {
        return $this->db()->transaction(function () use ($id, $data, $adminId): bool {
            $current = $this->query()->where('tenants.id', $id)->lockForUpdate()->first(self::COLUMNS);

            if ($current === null) {
                return false;
            }

            $changes = array_filter($data, fn (string|bool|null $value, string $key): bool => $value !== $current->{$key}, ARRAY_FILTER_USE_BOTH);

            if ($changes !== []) {
                $this->db()->table('tenants')->where('id', $id)->update(['name' => $data['name'], 'listed' => $data['listed']]);
                $this->db()->table('tenant_settings')->where('tenant_id', $id)->update([...self::settings($data), 'updated_at' => now()]);
                $this->audit($id, $adminId, 'institution.updated', $changes);
            }

            return true;
        });
    }

    /** Repetir la misma orden no hace nada: tampoco deja otra línea en la auditoría. */
    public function changeStatus(string $id, string $status, string $reason, string $adminId): bool
    {
        return $this->db()->transaction(function () use ($id, $status, $reason, $adminId): bool {
            $current = $this->db()->table('tenants')->where('id', $id)->lockForUpdate()->value('status');

            if ($current !== null && $current !== $status) {
                $this->db()->table('tenants')->where('id', $id)->update(['status' => $status]);
                $this->audit($id, $adminId, $status === 'ACTIVE' ? 'institution.reactivated' : 'institution.suspended', ['reason' => $reason]);
                ClientFollowUp::log($id, ($status === 'ACTIVE' ? 'Volvió: ' : 'Se dio de baja: ').$reason, $adminId);
            }

            return $current !== null;
        });
    }

    public function recordInvitation(string $tenantId, string $personId, string $adminId): void
    {
        $this->audit($tenantId, $adminId, 'institution.administrator_invited', ['person' => $personId]);
    }

    public function recordPhoneForgotten(string $tenantId, string $personId, string $adminId): void
    {
        $this->audit($tenantId, $adminId, 'institution.administrator_phone_forgotten', ['person' => $personId]);
    }

    /**
     * @param  array{own_brand: bool, brand_color: string, level: string, contact_email: string|null, contact_phone: string|null, ...}  $data
     * @return array<string, string|bool|null>
     */
    private static function settings(array $data): array
    {
        return ['own_brand' => $data['own_brand'], 'brand_color' => $data['brand_color'], 'level' => $data['level'], 'contact_email' => $data['contact_email'], 'contact_phone' => $data['contact_phone']];
    }

    /** @param array<string, string|bool|null> $changes */
    private function audit(string $tenantId, ?string $adminId, string $action, array $changes): void
    {
        $this->db()->table('audit_events')->insert([
            'tenant_id' => $tenantId,
            'platform_admin_id' => $adminId,
            'action' => $action,
            'subject_type' => 'institution',
            'subject_id' => $tenantId,
            'changes_json' => json_encode($changes, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'ip_address' => request()->ip(),
        ]);
    }

    private function query(): Builder
    {
        return $this->db()->table('tenants')->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id');
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
