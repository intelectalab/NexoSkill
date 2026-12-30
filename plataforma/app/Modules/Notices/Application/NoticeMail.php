<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Notices\Mail\Notice;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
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
        /** @var array{user_id: string, key: string, name: string, email: string, title: string, body: string, path: string, action?: string|null, marked?: bool} $payload */
        $stands = $this->context->elevate(fn (): bool => DB::table('notifications')->where('user_id', $payload['user_id'])->where('dedupe_key', $payload['key'])->exists());
        if (! $stands) {
            return; // Se retiró mientras esperaba a la mañana
        }
        $brand = MailBrand::now();

        Mail::to($payload['email'])->send(new Notice($payload['name'], $brand, $payload['title'], $payload['body'], $brand->home.$payload['path'], $payload['action'] ?? null, $payload['marked'] ?? false));
    }
}
