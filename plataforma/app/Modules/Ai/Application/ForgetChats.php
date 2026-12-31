<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Borra lo hablado con la IA cuando ya pasó la sesión. */
final class ForgetChats implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 280;

    public int $tries = 1;

    public int $uniqueFor = 280;

    public function handle(TenantContext $context): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => DB::table('ai_chat_turns')->where('created_at', '<', now()->subHours(ChatTurns::HOURS))->delete()));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }
}
