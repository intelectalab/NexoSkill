<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Notices\Domain\AutomaticMail;
use App\Modules\Notices\Mail\Notice;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Support\Facades\Mail;

/** Un correo automático con datos de muestra: para verlo, o para recibirlo antes de guardarlo. */
final class SampleMail implements OutboxHandler
{
    public const string TOPIC = 'mail.sample';

    public function topic(): string
    {
        return self::TOPIC;
    }

    public function handle(array $payload): void
    {
        /** @var array{kind: string, subject: string, body: string, email: string} $payload */
        Mail::to($payload['email'])->send(self::letter(AutomaticMail::from($payload['kind']), $payload['subject'], $payload['body'], MailBrand::now()));
    }

    public static function letter(AutomaticMail $mail, string $subject, string $body, MailBrand $brand): Notice
    {
        $sample = [...AutomaticMail::sample(), 'institucion' => $brand->name];
        $texts = AutomaticMails::fillBoth(['subject' => $subject, 'body' => $body], $sample);

        // Su botón lleva solo a la institución: una muestra no abre la cuenta de nadie
        return new Notice($sample['nombre'], $brand, $texts['subject'], $texts['body'], $brand->home, $mail === AutomaticMail::Welcome ? 'Elegir mi contraseña' : null, marked: true);
    }
}
