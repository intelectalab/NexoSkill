<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\ImageParcels;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class CarryImages implements ImageParcels
{
    public function __construct(private TenantContext $context) {}

    public function pack(array $fileIds): array
    {
        return $fileIds === [] ? [] : array_values(DB::table('file_annotations')->whereIn('file_id', $fileIds)->get()->map(fn (stdClass $r): array => (array) $r)->all());
    }

    public function unpack(array $images, callable $newId): void
    {
        $rows = array_map(fn (array $r): array => [...$r, 'tenant_id' => $this->context->tenantId(), 'file_id' => $newId((string) $r['file_id']), 'created_at' => now()], $images);
        $rows === [] || DB::table('file_annotations')->insertOrIgnore($rows);
    }
}
