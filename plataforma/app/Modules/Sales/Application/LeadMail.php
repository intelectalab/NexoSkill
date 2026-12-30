<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Sales\Mail\CampaignLetter;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Leads\LeadLetter;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** El correo que la administración le escribe a un prospecto, a nombre de la institución. */
final class LeadMail implements OutboxHandler
{
    public const string TOPIC = 'mail.lead';

    public function topic(): string
    {
        return self::TOPIC;
    }

    public function handle(array $payload): void
    {
        /** @var array{email: string, subject: string, body: string, author: string, answer_to: string|null, leave?: string} $payload */
        Mail::to($payload['email'])->send(isset($payload['leave']) ? new CampaignLetter($payload['subject'], $payload['body'], MailBrand::now(), $payload['author'], $payload['answer_to'], $payload['leave']) : new LeadLetter($payload['subject'], $payload['body'], DB::table('tenants')->sole(['name'])->name, $payload['author'], $payload['answer_to']));
    }
}
