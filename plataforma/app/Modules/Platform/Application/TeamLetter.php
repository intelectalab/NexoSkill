<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** Un aviso para alguien del equipo de NexoSkill, con un botón que abre su pantalla. */
final class TeamLetter extends Mailable implements ShouldBeEncrypted
{
    public function __construct(public readonly string $title, public readonly string $body, public readonly string $path, public readonly string $button) {}

    public function envelope(): Envelope
    {
        return new Envelope(from: new Address(config()->string('mail.from.address'), 'NexoSkill'), subject: $this->title);
    }

    public function content(): Content
    {
        return new Content(view: 'mail.team', text: 'mail.team-text', with: ['url' => str_replace('{slug}', 'admin', config()->string('tenancy.institution_url')).$this->path]);
    }
}
