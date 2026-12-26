<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** Lo que recibe quien se registra: el enlace para confirmar o, si ya tenía cuenta, por dónde entrar. */
final class SignupLetter extends Mailable implements ShouldBeEncrypted
{
    public function __construct(public readonly string $title, public readonly string $body, public readonly string $url, public readonly string $button) {}

    public function envelope(): Envelope
    {
        return new Envelope(from: new Address(config()->string('mail.from.address'), 'NexoSkill'), subject: $this->title);
    }

    public function content(): Content
    {
        // La misma carta del equipo: título, texto y un botón
        return new Content(view: 'mail.team', text: 'mail.team-text');
    }
}
