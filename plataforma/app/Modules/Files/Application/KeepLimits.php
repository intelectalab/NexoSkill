<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use Illuminate\Support\Facades\DB;

/** @phpstan-import-type Limits from UploadLimits */
final readonly class KeepLimits implements UploadLimits
{
    /** De fábrica. */
    public const array USUAL = ['video' => 30, 'audio' => 30, 'document' => 25, 'image' => 10];

    public function __construct(private AuditTrail $audit) {}

    public function now(): array
    {
        $saved = json_decode((string) DB::table('tenant_settings')->value('file_limits_json'), true);
        $of = fn (string $kind): int => min(is_array($saved) && is_int($saved[$kind] ?? null) ? $saved[$kind] : self::USUAL[$kind], $this->ceiling());

        return ['video' => $of('video'), 'audio' => $of('audio'), 'document' => $of('document'), 'image' => $of('image')];
    }

    public function ceiling(): int
    {
        // El envío lleva además su propio envoltorio: el que manda es el menor de los dos
        return max(1, intdiv(min(array_filter([ini_parse_quantity((string) ini_get('upload_max_filesize')), ini_parse_quantity((string) ini_get('post_max_size'))]) ?: [PHP_INT_MAX]), 1024 * 1024));
    }

    public function change(array $limits): void
    {
        // Solo lo que cambia: si mañana mejora lo de fábrica, también le llega
        $own = array_diff_assoc($limits, self::USUAL);
        DB::transaction(function () use ($own): void {
            DB::table('tenant_settings')->update(['file_limits_json' => $own === [] ? null : json_encode($own, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
            $this->audit->note('institution.file_limits', 'institution', (string) DB::table('tenants')->value('id'));
        });
    }
}
