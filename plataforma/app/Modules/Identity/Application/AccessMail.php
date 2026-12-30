<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Infrastructure\AccessTokens;
use App\Modules\Identity\Mail\AccessLink;
use App\Modules\Notices\Application\Contracts\MailTexts;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Outbox\OutboxHandler;
use Illuminate\Support\Facades\Mail;

/** Envía la invitación o el enlace para cambiar la contraseña, a nombre de la institución. */
final readonly class AccessMail implements OutboxHandler
{
    public const string TOPIC = 'mail.access';

    public function __construct(private MailTexts $texts) {}

    public function topic(): string
    {
        return self::TOPIC;
    }

    public function handle(array $payload): void
    {
        /** @var array{name: string, email: string, purpose: string, link: string} $payload */
        $brand = MailBrand::now();
        $page = $payload['purpose'] === AccessTokens::INVITATION ? 'activar' : 'restablecer';
        // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro.
        $url = "$brand->home/$page#{$payload['link']}";

        Mail::to($payload['email'])->send(new AccessLink(
            $payload['name'], $brand, $url, $payload['purpose'] === AccessTokens::INVITATION ? $this->texts->welcome($payload['name']) : null,
        ));
    }
}
