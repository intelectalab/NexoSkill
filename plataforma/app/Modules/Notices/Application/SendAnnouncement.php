<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Reparte un anuncio. Puede ser para miles de personas: no lo hace la petición de quien lo escribe. */
final class SendAnnouncement implements ShouldQueue
{
    use Queueable;

    public function __construct(private readonly string $tenantId, private readonly string $id) {}

    public static function key(string $id): string
    {
        return "announcement:$id";
    }

    public function handle(TenantContext $context, Notifier $notifier, Recipients $recipients): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($notifier, $recipients): void {
            $a = DB::table('announcements')->where('id', $this->id)->first();
            // El que se retiró, y el que todavía no toca: ese tiene su propio envío para su hora
            if ($a === null || DB::table('announcements')->where('id', $this->id)->whereRaw('publish_at > now()')->exists()) {
                return;
            }
            $notifier->send(array_values(array_diff($recipients->of($a->audience, $a->course_id, $a->category_id), [$a->author_id])), 'ANNOUNCEMENT', $a->title, Str::limit(Marks::plain($a->body), 600), '/anuncios', self::key($a->id), $a->by_email);
        }));
    }
}
