<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Throwable;

/** Lo que alguien subió para una tarea, un foro o un muro y nunca entregó ni publicó. Se borra a los 2 días. */
final class DeleteUnusedFiles implements ShouldQueue
{
    use Queueable;

    public int $timeout = 50;

    public function handle(TenantContext $context): void
    {
        /** @var list<object{tenant_id: string, id: string}> $unused */
        $unused = DB::select('select tenant_id, id from app.files_unused(1000)');
        foreach ($unused as $row) {
            try {
                $context->runForTenant($row->tenant_id, fn () => $context->elevate(fn () => DB::transaction(function () use ($row): void {
                    $file = DB::table('files')->where('id', $row->id)->first(['disk', 'path']);
                    // Si justo ahora alguien lo publicó, la base no deja borrar la fila y el archivo se queda
                    if ($file !== null && DB::table('files')->where('id', $row->id)->delete() === 1) {
                        DB::afterCommit(fn () => Storage::disk($file->disk)->delete($file->path));
                    }
                })));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }
}
