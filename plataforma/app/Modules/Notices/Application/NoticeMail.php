<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Notices\Mail\Notice;
use App\Shared\Outbox\OutboxHandler;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** Envía un aviso por correo, a nombre de la institución. */
final readonly class NoticeMail implements OutboxHandler
{
    public const string TOPIC = 'mail.notice';

    public function __construct(private TenantContext $context) {}

    public function topic(): string
    {
        return self::TOPIC;
    }

    public function handle(array $payload): void
    {
        /** @var array{user_id: string, key: string, name: string, email: string, title: string, body: string, path: string, action?: string|null} $payload */
        $stands = $this->context->elevate(fn (): bool => DB::table('notifications')->where('user_id', $payload['user_id'])->where('dedupe_key', $payload['key'])->exists());
        if (! $stands) {
            return; // Se retiró mientras esperaba a la mañana
        }
        $institution = DB::table('tenants')->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')->sole(['tenants.name', 'tenants.slug', 'tenant_settings.brand_color']);
        $url = str_replace('{slug}', $institution->slug, config()->string('tenancy.institution_url')).$payload['path'];

        Mail::to($payload['email'])->send(new Notice($payload['name'], $institution->name, $institution->brand_color, $payload['title'], $payload['body'], $url, $payload['action'] ?? null));
    }
}
