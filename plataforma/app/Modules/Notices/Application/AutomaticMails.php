<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Notices\Application\Contracts\MailTexts;
use App\Modules\Notices\Domain\AutomaticMail;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\MailText;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los correos que salen solos, con los cambios de la institución. El aviso dentro de la plataforma no depende de esto. */
final readonly class AutomaticMails implements MailTexts
{
    public function __construct(private TenantContext $context, private AuditTrail $audit, private Features $features, private TextFiles $files) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $saved = DB::table('automatic_mails')->get()->keyBy('kind');
        $shown = array_filter(AutomaticMail::cases(), fn (AutomaticMail $m): bool => ! $m->isAboutSales() || $this->features->sells());

        return array_values(array_map(fn (AutomaticMail $m): array => [
            'kind' => $m->value, 'name' => $m->name(), 'when' => $m->when(), 'on' => self::isOn($m, $saved->get($m->value)), 'can_stop' => $m->canStop(),
            ...self::texts($m, $saved->get($m->value)), 'usual' => $m->usual(), 'variables' => $m->variables(),
        ], $shown));
    }

    public function write(AutomaticMail $mail, string $subject, string $body): void
    {
        $errors = array_filter(['subject' => self::unknown($mail, $subject), 'body' => self::unknown($mail, $body)]);
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
        $this->files->share(MailText::images($body));
        // Volver a lo de siempre no deja una copia: si después mejora el texto de fábrica, también le llega
        $texts = ['subject' => $subject, 'body' => $body] === $mail->usual() ? ['subject' => null, 'body' => null] : ['subject' => $subject, 'body' => $body];
        DB::transaction(function () use ($mail, $texts): void {
            $this->store($mail, $texts, ['is_on' => $mail->startsOn()]);
            $this->audit->note('institution.mail_changed', 'mail', null, ['name' => $mail->name()]);
        });
    }

    public function turn(AutomaticMail $mail, bool $on): void
    {
        abort_unless($on || $mail->canStop(), 409, 'Este correo lleva el enlace para entrar: no se puede apagar.');
        DB::transaction(function () use ($mail, $on): void {
            $this->store($mail, ['is_on' => $on], []);
            $this->audit->note($on ? 'institution.mail_turned_on' : 'institution.mail_turned_off', 'mail', null, ['name' => $mail->name()]);
        });
    }

    public function isEnabled(AutomaticMail $mail): bool
    {
        return self::isOn($mail, $this->saved($mail));
    }

    /** ¿El texto de este correo lleva ese dato? */
    public function mentions(AutomaticMail $mail, string $variable): bool
    {
        return str_contains(implode(' ', self::texts($mail, $this->saved($mail))), '{'.$variable.'}');
    }

    /**
     * @param  array<string, string>  $values  los datos de este envío, menos el nombre de la persona
     * @return array{subject: string, body: string}|null con {nombre} todavía por poner; null: está apagado
     */
    public function prepare(AutomaticMail $mail, array $values): ?array
    {
        $saved = $this->saved($mail);
        if (! self::isOn($mail, $saved)) {
            return null;
        }
        $values['institucion'] = (string) DB::table('tenants')->value('name');

        return self::fillBoth(self::texts($mail, $saved), $values);
    }

    public function welcome(string $name): array
    {
        $texts = $this->prepare(AutomaticMail::Welcome, []) ?? AutomaticMail::Welcome->usual();

        return self::fillBoth($texts, ['nombre' => $name]);
    }

    /**
     * El asunto es texto simple; el cuerpo lleva marcas, y un dato con asteriscos no puede abrir una.
     *
     * @param  array{subject: string, body: string}  $texts
     * @param  array<string, string>  $values
     * @return array{subject: string, body: string}
     */
    public static function fillBoth(array $texts, array $values): array
    {
        return ['subject' => self::fill($texts['subject'], $values), 'body' => self::fill($texts['body'], array_map(MailText::literal(...), $values))];
    }

    /** @param array<string, string> $values */
    private static function fill(string $text, array $values): string
    {
        return (string) preg_replace_callback('/\{(\w+)\}/u', fn (array $m): string => $values[$m[1]] ?? $m[0], $text);
    }

    private function saved(AutomaticMail $mail): ?stdClass
    {
        return $this->context->elevate(fn (): ?stdClass => DB::table('automatic_mails')->where('kind', $mail->value)->first());
    }

    /**
     * @param  array<string, mixed>  $changes
     * @param  array<string, mixed>  $new  lo que además lleva la primera vez
     */
    private function store(AutomaticMail $mail, array $changes, array $new): void
    {
        DB::table('automatic_mails')->upsert([[...$new, ...$changes, 'tenant_id' => $this->context->tenantId(), 'kind' => $mail->value]], ['tenant_id', 'kind'], array_keys($changes));
    }

    private static function isOn(AutomaticMail $mail, ?stdClass $saved): bool
    {
        return ! $mail->canStop() || (bool) ($saved->is_on ?? $mail->startsOn());
    }

    /** @return array{subject: string, body: string} */
    private static function texts(AutomaticMail $mail, ?stdClass $saved): array
    {
        return $saved === null || $saved->subject === null ? $mail->usual() : ['subject' => $saved->subject, 'body' => $saved->body];
    }

    private static function unknown(AutomaticMail $mail, string $text): ?string
    {
        preg_match_all('/\{([^{}]*)\}/u', $text, $found);
        $wrong = array_values(array_diff($found[1], $mail->variables()));

        return $wrong === [] ? null : "No existe {{$wrong[0]}} en este correo.";
    }
}
