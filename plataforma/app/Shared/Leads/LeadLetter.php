<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** El correo que alguien del equipo le escribe a un prospecto. */
final class LeadLetter extends Mailable implements ShouldBeEncrypted
{
    public function __construct(public readonly string $title, public readonly string $body, public readonly string $owner, public readonly string $author, public readonly ?string $answerTo, public readonly string $color = '#334155', public readonly ?string $logo = null) {}

    public function envelope(): Envelope
    {
        return new Envelope(from: new Address(config()->string('mail.from.address'), $this->owner), replyTo: $this->answerTo === null ? [] : [new Address($this->answerTo, $this->author)], subject: $this->title);
    }

    public function content(): Content
    {
        return new Content(view: 'mail.lead', text: 'mail.lead-text', with: ['brand' => (object) ['name' => $this->owner, 'color' => $this->color, 'logo' => $this->logo]]);
    }
}
