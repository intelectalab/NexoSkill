<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Cuánto juega un niño por día. Lo cuenta el servidor; el máximo lo pone su familia. */
final readonly class PlayTime
{
    public const array CHOICES = [10, 20, 30, 45];

    private const int USUAL = 20;

    /** La pantalla avisa cada medio minuto. Si pasó más que esto, estuvo cerrada: ese rato no cuenta. */
    private const int GAP = 90;

    public function __construct(private TenantContext $context) {}

    /** @return array{limit: int, minutes: int, over: bool} */
    public function of(string $studentId): array
    {
        $seconds = (int) DB::table('kid_play_days')->where('user_id', $studentId)->where('played_on', $this->today())->value('seconds');
        $limit = (int) (DB::table('kid_limits')->where('user_id', $studentId)->value('minutes') ?? self::USUAL);

        return ['limit' => $limit, 'minutes' => intdiv($seconds, 60), 'over' => $seconds >= $limit * 60];
    }

    /** Sigue aquí. Dos tabletas a la vez no cuentan doble: se suma lo que pasó desde el último aviso de cualquiera. */
    public function beat(string $studentId): void
    {
        DB::statement('insert into kid_play_days (tenant_id, user_id, played_on, last_at) values (?, ?, ?, ?)
            on conflict (tenant_id, user_id, played_on) do update set last_at = excluded.last_at,
                seconds = least(86400, kid_play_days.seconds + case when excluded.last_at - kid_play_days.last_at between interval \'0\' and make_interval(secs => ?)
                    then round(extract(epoch from excluded.last_at - kid_play_days.last_at))::int else 0 end)',
            [$this->context->tenantId(), $studentId, $this->today(), now(), self::GAP]);
    }

    /** Quien llama ya comprobó que es su familia. */
    public function limit(string $studentId, int $minutes, string $by): void
    {
        $this->context->elevate(fn () => DB::table('kid_limits')->upsert(
            ['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'minutes' => $minutes, 'set_by' => $by, 'updated_at' => now()], ['tenant_id', 'user_id'], ['minutes', 'set_by', 'updated_at']));
    }

    /** El día en la institución. */
    public function today(): string
    {
        return now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'))->toDateString();
    }
}
