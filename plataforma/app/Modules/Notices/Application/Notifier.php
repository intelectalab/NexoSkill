<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;

/** Deja un aviso a cada persona y, si lo admite, también se lo manda por correo. El mismo aviso dos veces llega una. */
final readonly class Notifier
{
    private const int QUIET_FROM = 20;

    private const int QUIET_UNTIL = 8;

    public function __construct(private TenantContext $context, private StudentDirectory $people, private Outbox $outbox) {}

    /**
     * @param  list<string>  $userIds
     * @param  string  $path  a dónde lleva, dentro de la plataforma
     * @param  string  $key  lo que lo hace único para esa persona
     */
    public function send(array $userIds, string $kind, string $title, string $body, string $path, string $key, bool $email = true): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($userIds, $kind, $title, $body, $path, $key, $email): void {
            foreach (array_chunk(array_values(array_unique($userIds)), 500) as $chunk) {
                $payload = json_encode(['title' => $title, 'body' => $body], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
                DB::table('notifications')->insertOrIgnore(array_map(fn (string $id): array => [
                    'tenant_id' => $this->context->tenantId(), 'user_id' => $id, 'channel' => 'IN_APP', 'template_code' => $kind, 'action_path' => $path, 'payload' => $payload, 'dedupe_key' => $key, 'status' => 'DELIVERED',
                ], $chunk));
                if ($email) {
                    $this->mail($chunk, $title, $body, $path, $key);
                }
            }
        }));
    }

    /** @param list<string> $userIds */
    private function mail(array $userIds, string $title, string $body, string $path, string $key): void
    {
        $preferences = DB::table('notification_preferences')->whereIn('user_id', $userIds)->where('channel', 'EMAIL')->get(['user_id', 'is_enabled', 'quiet_hours'])->keyBy('user_id');
        $now = $later = [];
        foreach ($this->people->reachable($userIds) as $id => $person) {
            $wants = $preferences->get($id);
            if ($wants !== null && ! $wants->is_enabled) {
                continue;
            }
            $event = ['user_id' => $id, 'key' => $key, ...$person, 'title' => $title, 'body' => $body, 'path' => $path];
            $wants === null || $wants->quiet_hours ? $later["$key|$id"] = $event : $now["$key|$id"] = $event;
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
