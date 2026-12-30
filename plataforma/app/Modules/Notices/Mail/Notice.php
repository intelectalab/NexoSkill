<?php

declare(strict_types=1);

namespace App\Modules\Notices\Mail;

use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Text\MailText;
use App\Shared\Text\Marks;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

final class Notice extends Mailable
{
    public function __construct(
        public readonly string $name,
        public readonly MailBrand $brand,
        public readonly string $title,
        public readonly string $body,
        public readonly string $url,
        public readonly ?string $action = null,
        /** El texto lo escribió la institución, con sus marcas. Si no, es una frase nuestra y va tal cual. */
        public readonly bool $marked = false,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(from: new Address(config()->string('mail.from.address'), $this->brand->name), subject: $this->title);
    }

    public function content(): Content
    {
        return new Content(view: 'mail.notice', text: 'mail.notice-text', with: [
            'html' => $this->marked ? MailText::html($this->body, $this->brand->color, $this->brand->image(...)) : '',
            'plain' => $this->marked ? Marks::plain($this->body) : $this->body,
        ]);
    }
}
