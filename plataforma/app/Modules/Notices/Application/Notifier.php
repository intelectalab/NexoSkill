<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Notices\Domain\AutomaticMail;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;

/** Deja un aviso a cada persona y, si lo admite, también se lo manda por correo. El mismo aviso dos veces llega una. */
final readonly class Notifier
{
    private const int QUIET_FROM = 20;

    private const int QUIET_UNTIL = 8;

    public function __construct(private TenantContext $context, private StudentDirectory $people, private Outbox $outbox, private AutomaticMails $mails) {}

    /**
     * @param  list<string>  $userIds
     * @param  string  $path  a dónde lleva, dentro de la plataforma
     * @param  string  $key  lo que lo hace único para esa persona
     * @param  AutomaticMail|null  $mail  si es de los que la institución puede cambiar o apagar: el correo lleva su texto
     * @param  array<string, string>  $values  los datos de ese texto
     * @param  'INFO'|'SUCCESS'|'WARNING'|'URGENT'  $severity
     * @param  string|null  $action  lo que dice el botón
     * @param  list<string>  $covers  todo lo que ya dice este aviso, para no repetirlo en otro
     * @param  bool  $night  el correo sale ahora, aunque sea de noche
     */
    public function send(array $userIds, string $kind, string $title, string $body, string $path, string $key, bool $email = true, ?AutomaticMail $mail = null, array $values = [], string $severity = 'INFO', ?string $action = null, array $covers = [], bool $night = false): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($userIds, $kind, $title, $body, $path, $key, $email, $mail, $values, $severity, $action, $covers, $night): void {
            $written = $mail === null ? ['subject' => $title, 'body' => $body] : $this->mails->prepare($mail, $values);
            foreach (array_chunk(array_values(array_unique($userIds)), 500) as $chunk) {
                $payload = json_encode(['title' => $title, 'body' => $body, ...($action === null ? [] : ['action' => $action]), ...($covers === [] ? [] : ['covers' => $covers, 'mailed' => $email])], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
                DB::table('notifications')->insertOrIgnore(array_map(fn (string $id): array => [
                    'tenant_id' => $this->context->tenantId(), 'user_id' => $id, 'channel' => 'IN_APP', 'template_code' => $kind, 'severity' => $severity, 'action_path' => $path, 'payload' => $payload, 'dedupe_key' => $key, 'status' => 'DELIVERED',
                ], $chunk));
                if ($email && $written !== null) {
                    $this->mail($chunk, $written, $path, $key, $mail !== null, $action, $night);
                }
            }
        }));
    }

    /**
     * @param  list<string>  $userIds
     * @param  array{subject: string, body: string}  $written
     * @param  bool  $named  falta poner el nombre de cada quien
     */
    private function mail(array $userIds, array $written, string $path, string $key, bool $named, ?string $action, bool $night): void
    {
        $preferences = DB::table('notification_preferences')->whereIn('user_id', $userIds)->where('channel', 'EMAIL')->get(['user_id', 'is_enabled', 'quiet_hours'])->keyBy('user_id');
        $now = $later = [];
        foreach ($this->people->reachable($userIds) as $id => $person) {
            $wants = $preferences->get($id);
            if ($wants !== null && ! $wants->is_enabled) {
                continue;
            }
            $texts = $named ? AutomaticMails::fillBoth($written, ['nombre' => $person['name']]) : $written;
            $event = ['user_id' => $id, 'key' => $key, ...$person, 'title' => $texts['subject'], 'body' => $texts['body'], 'path' => $path, 'action' => $action, 'marked' => $named];
            ! $night && ($wants === null || $wants->quiet_hours) ? $later["$key|$id"] = $event : $now["$key|$id"] = $event;
        }
        $this->outbox->add(NoticeMail::TOPIC, $now);
        $this->outbox->add(NoticeMail::TOPIC, $later, self::afterQuietHours());
    }

    /** De 20:00 a 08:00, hora de la institución, los correos esperan a la mañana. El aviso dentro de la plataforma no espera. */
    private static function afterQuietHours(): ?DateTimeInterface
    {
        $here = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'));

        return match (true) {
            $here->hour >= self::QUIET_FROM => $here->addDay()->setTime(self::QUIET_UNTIL, 0)->utc(),
            $here->hour < self::QUIET_UNTIL => $here->setTime(self::QUIET_UNTIL, 0)->utc(),
            default => null,
        };
    }
}
