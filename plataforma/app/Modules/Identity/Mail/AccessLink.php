<?php

declare(strict_types=1);

namespace App\Modules\Identity\Mail;

use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Text\MailText;
use App\Shared\Text\Marks;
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
        public readonly MailBrand $brand,
        public readonly string $url,
        public readonly ?array $welcome,
    ) {
        $this->isInvitation = $welcome !== null;
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            from: new Address(config()->string('mail.from.address'), $this->brand->name),
            subject: $this->welcome['subject'] ?? 'Cambia tu contraseña',
        );
    }

    public function content(): Content
    {
        return new Content(view: 'mail.access', text: 'mail.access-text', with: [
            'html' => MailText::html($this->welcome['body'] ?? '', $this->brand->color, $this->brand->image(...)),
            'plain' => Marks::plain($this->welcome['body'] ?? ''),
        ]);
    }
}
