<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Los equipos de casa que recuerdan a un niño, y cuáles de las formas de entrar están activas. */
final readonly class KidDevices
{
    public const int LINK_HOURS = 48;

    public const int DAYS = 180;

    public function __construct(private TenantContext $context) {}

    /** @return list<string> las formas de entrar activas */
    public function ways(): array
    {
        $ways = DB::table('tenant_settings')->value('kid_doors');

        return is_string($ways) ? explode(',', trim($ways, '{}')) : [];
    }

    public function allows(string $way): bool
    {
        return in_array($way, $this->ways(), true);
    }

    /** El enlace para la casa de un niño: se abre una vez. El que nadie abrió deja de servir. */
    public function invite(string $studentId, string $by): string
    {
        $code = Str::random(40);
        $this->context->elevate(fn () => DB::transaction(function () use ($studentId, $by, $code): void {
            DB::table('kid_devices')->where('expires_at', '<=', now())->delete();
            DB::table('kid_devices')->where('student_id', $studentId)->whereNull('opened_at')->delete();
            DB::table('kid_devices')->insert(['id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'student_id' => $studentId, 'invited_by' => $by,
                'token_hash' => self::hash($code), 'expires_at' => now()->addHours(self::LINK_HOURS)]);
        }));

        return $code;
    }

    /** @return string|null el equipo, o null si el enlace ya se abrió o venció */
    public function open(string $code): ?string
    {
        /** @var object{id: string}|null $device */
        $device = $this->context->elevate(fn (): ?object => DB::selectOne(
            'update kid_devices set opened_at = ?, expires_at = ? where token_hash = ? and opened_at is null and expires_at > ? returning id', [now(), now()->addDays(self::DAYS), self::hash($code), now()],
        ));

        return $device?->id;
    }

    /** De qué niño es ese equipo, o null si lo olvidaron, venció o la institución apagó esta forma de entrar. */
    public function childOf(string $deviceId): ?string
    {
        if (! Str::isUuid($deviceId) || ! $this->allows('REMEMBERED')) {
            return null;
        }

        /** @var string|null */
        return $this->context->elevate(fn (): mixed => DB::table('kid_devices')->where('id', $deviceId)->whereNotNull('opened_at')->where('expires_at', '>', now())->value('student_id'));
    }

    public function used(string $deviceId): void
    {
        $this->context->elevate(fn () => DB::table('kid_devices')->where('id', $deviceId)->update(['last_used_at' => now()]));
    }

    /**
     * Los equipos abiertos de ese niño, del más nuevo al más antiguo.
     *
     * @return list<array{id: string, since: string, last: string|null}>
     */
    public function of(string $studentId): array
    {
        return $this->context->elevate(fn (): array => array_values(DB::table('kid_devices')->where('student_id', $studentId)->whereNotNull('opened_at')->where('expires_at', '>', now())->orderByDesc('opened_at')->get(['id', 'opened_at', 'last_used_at'])
            ->map(fn (stdClass $d): array => ['id' => $d->id, 'since' => now()->parse($d->opened_at)->toIso8601String(), 'last' => $d->last_used_at === null ? null : now()->parse($d->last_used_at)->toIso8601String()])->all()));
    }

    /**
     * @param  list<string>  $studentIds
     * @return array<string, int> cuántos equipos recuerdan a cada uno
     */
    public function count(array $studentIds): array
    {
        /** @var array<string, int> */
        return $this->context->elevate(fn (): array => DB::table('kid_devices')->whereIn('student_id', $studentIds)->whereNotNull('opened_at')->where('expires_at', '>', now())->groupBy('student_id')->selectRaw('student_id, count(*)::int as n')->pluck('n', 'student_id')->all());
    }

    /** Olvida uno de sus equipos, o todos con el enlace que nadie abrió. Lo que tuvieran abierto se cierra. */
    public function forget(string $studentId, ?string $deviceId = null): void
    {
        $this->context->elevate(fn () => DB::table('kid_devices')->where('student_id', $studentId)->when($deviceId !== null, fn ($q) => $q->where('id', $deviceId))->delete());
    }

    private static function hash(string $code): string
    {
        return hash('sha256', "home|$code");
    }
}
