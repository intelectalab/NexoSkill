<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Complaints\ComplaintLetter;
use App\Shared\Outbox\OutboxHandler;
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
        $brand = MailBrand::now();
        Mail::to($payload['email'])->send(new ComplaintLetter($payload['sheet'], $brand->name, $brand->color, LocalMoney::currency(), $brand->logo));
    }
}
