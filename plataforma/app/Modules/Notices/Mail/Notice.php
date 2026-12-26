<?php

declare(strict_types=1);

namespace App\Modules\Notices\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

final class Notice extends Mailable
{
    public function __construct(
        public readonly string $name,
        public readonly string $institution,
        public readonly string $color,
        public readonly string $title,
        public readonly string $body,
        public readonly string $url,
        public readonly ?string $action = null,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(from: new Address(config()->string('mail.from.address'), $this->institution), subject: $this->title);
    }

    public function content(): Content
    {
        return new Content(view: 'mail.notice', text: 'mail.notice-text');
    }
}
