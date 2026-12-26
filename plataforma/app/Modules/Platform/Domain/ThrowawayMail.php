<?php

declare(strict_types=1);

namespace App\Modules\Platform\Domain;

/** Correos que duran minutos. Con ellos se abren cuentas en serie: no sirven para registrarse. */
final class ThrowawayMail
{
    private const array DOMAINS = [
        '10minutemail.com', '20minutemail.com', '33mail.com', 'anonaddy.me', 'burnermail.io', 'discard.email', 'dispostable.com', 'dropmail.me',
        'emailondeck.com', 'fakeinbox.com', 'fakemail.net', 'getairmail.com', 'getnada.com', 'grr.la', 'guerrillamail.biz', 'guerrillamail.com',
        'guerrillamail.net', 'guerrillamail.org', 'inboxbear.com', 'inboxkitten.com', 'mail-temp.com', 'mail.tm', 'mailcatch.com', 'maildrop.cc',
        'mailinator.com', 'mailnesia.com', 'mailpoof.com', 'mintemail.com', 'minuteinbox.com', 'mohmal.com', 'moakt.com', 'mytemp.email', 'nada.email',
        'sharklasers.com', 'spam4.me', 'spamgourmet.com', 'temp-mail.io', 'temp-mail.org', 'tempail.com', 'tempmail.com', 'tempmail.net', 'tempmailo.com',
        'tempr.email', 'throwawaymail.com', 'trashmail.com', 'trashmail.de', 'yopmail.com', 'yopmail.fr', 'yopmail.net',
    ];

    public static function is(string $email): bool
    {
        $domain = mb_strtolower(substr((string) strrchr($email, '@'), 1));
        foreach (self::DOMAINS as $one) {
            if ($domain === $one || str_ends_with($domain, ".$one")) {
                return true;
            }
        }

        return false;
    }
}
