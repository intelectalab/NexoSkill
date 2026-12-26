<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use App\Modules\Files\Application\Contracts\PackageFiles;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Los paquetes que se reemplazaron sin que nadie los empezara, a los 7 días, y las subidas que se cortaron, al día siguiente. */
final class DeleteUnusedPackages implements ShouldQueue
{
    use Queueable;

    public int $timeout = 850;

    public function handle(TenantContext $context, PackageFiles $files): void
    {
        /** @var list<object{tenant_id: string, id: string}> $unused */
        $unused = DB::select('select tenant_id, id from app.scorm_unused(500)');
        foreach ($unused as $row) {
            try {
                $context->runForTenant($row->tenant_id, fn () => $context->elevate(fn () => DB::transaction(function () use ($row, $files): void {
                    $package = DB::table('scorm_packages')->where('id', $row->id)->lockForUpdate()->first(['directory', 'file_id']);
                    if ($package === null) {
                        return;
                    }
                    DB::table('scorm_packages')->where('id', $row->id)->delete();
                    if (! DB::table('scorm_packages')->where('directory', $package->directory)->exists()) {
                        $files->forget($package->file_id);
                        DB::afterCommit(function () use ($row, $package): void {
                            PackageDisk::disk()->deleteDirectory(PackageDisk::folder($row->tenant_id, $package->directory));
                            PackageDisk::disk()->delete(PackageDisk::zip($row->tenant_id, $package->directory));
                        });
                    }
                })));
            } catch (Throwable $e) {
                report($e);
            }
        }

        foreach (glob(PackageDisk::path('').'/*/scorm-partes/*') ?: [] as $part) {
            if (is_file($part) && filemtime($part) < time() - 86_400) {
                @unlink($part);
            }
        }
    }
}
