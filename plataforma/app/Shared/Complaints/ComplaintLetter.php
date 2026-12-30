<?php

declare(strict_types=1);

namespace App\Shared\Complaints;

use App\Shared\Money\Currency;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Support\Carbon;

/** La copia de la hoja para quien reclamó, y después la respuesta. */
final class ComplaintLetter extends Mailable implements ShouldBeEncrypted
{
    /** @param array<string, mixed> $sheet */
    public function __construct(public readonly array $sheet, public readonly string $owner, public readonly string $color, public readonly Currency $currency = Currency::Sol, public readonly ?string $logo = null) {}

    public function envelope(): Envelope
    {
        $code = is_string($this->sheet['code']) ? $this->sheet['code'] : '';

        return new Envelope(from: new Address(config()->string('mail.from.address'), $this->owner), subject: $this->sheet['answer'] === null ? "Recibimos tu reclamación $code" : "Respuesta a tu reclamación $code");
    }

    public function content(): Content
    {
        return new Content(view: 'mail.complaint', text: 'mail.complaint-text', with: [
            'brand' => (object) ['name' => $this->owner, 'color' => $this->color, 'logo' => $this->logo],
            'due' => Carbon::parse(is_string($this->sheet['due_on']) ? $this->sheet['due_on'] : 'now')->settings(['locale' => 'es'])->isoFormat('D [de] MMMM [de] YYYY'),
            'kind' => $this->sheet['kind'] === 'CLAIM' ? 'Reclamo' : 'Queja',
        ]);
    }
}
