<?php

declare(strict_types=1);

namespace App\Modules\Identity\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

final class AccessLink extends Mailable
{
    public readonly bool $isInvitation;

    /** @param array{subject: string, body: string}|null $welcome  lo que escribió la institución; null: es para cambiar la contraseña */
    public function __construct(
        public readonly string $name,
        public readonly string $institution,
        public readonly string $color,
        public readonly string $url,
        public readonly ?array $welcome,
    ) {
        $this->isInvitation = $welcome !== null;
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            from: new Address(config()->string('mail.from.address'), $this->institution),
            subject: $this->welcome['subject'] ?? 'Cambia tu contraseña',
        );
    }

    public function content(): Content
    {
        return new Content(view: 'mail.access', text: 'mail.access-text');
    }
}
