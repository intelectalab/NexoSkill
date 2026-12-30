<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Complaints\ComplaintLetter;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** Le envía a quien reclamó la copia de su hoja o la respuesta, a nombre de la institución. */
final class ComplaintMail implements OutboxHandler
{
    public const string TOPIC = 'mail.complaint';

    public function topic(): string
    {
        return self::TOPIC;
    }

    public function handle(array $payload): void
    {
        /** @var array{sheet: array<string, mixed>, email: string} $payload */
        $institution = DB::table('tenants')->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')->sole(['tenants.name', 'tenant_settings.brand_color']);
        Mail::to($payload['email'])->send(new ComplaintLetter($payload['sheet'], $institution->name, $institution->brand_color, LocalMoney::currency()));
    }
}
