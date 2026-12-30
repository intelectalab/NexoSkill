<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Text\MailText;
use App\Shared\Text\Marks;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Mail\Mailables\Headers;

/** Un correo de publicidad, a nombre de la institución o de NexoSkill. */
final class CampaignLetter extends Mailable implements ShouldBeEncrypted
{
    public function __construct(public readonly string $title, public readonly string $body, public readonly MailBrand $brand, public readonly string $author, public readonly ?string $answerTo, public readonly string $leave) {}

    public function envelope(): Envelope
    {
        return new Envelope(from: new Address(config()->string('mail.from.address'), $this->brand->name), replyTo: $this->answerTo === null ? [] : [new Address($this->answerTo, $this->author)], subject: $this->title);
    }

    /** Gmail y Outlook ponen con esto su propio botón «Cancelar suscripción». */
    public function headers(): Headers
    {
        return new Headers(text: ['List-Unsubscribe' => "<{$this->leave}>", 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click']);
    }

    public function content(): Content
    {
        return new Content(view: 'mail.campaign', text: 'mail.campaign-text', with: ['html' => MailText::html($this->body, $this->brand->color, $this->brand->image(...)), 'plain' => Marks::plain($this->body)]);
    }
}
