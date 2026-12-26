<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\IpUtils;

/**
 * La clave, la red permitida y las salidas de un examen. Valen apenas se guardan, sin publicar: así el docente puede
 * cambiar la clave entre un turno y otro. Quien llama ya tiene permiso de servidor.
 */
final readonly class ExamAccess
{
    private const int FAILS = 5;

    private const int WAIT = 600;

    /** @return array{code: string|null, networks: list<string>, max_exits: int|null} */
    public function of(string $itemId): array
    {
        $row = DB::table('assessment_access')->where('assessment_id', $itemId)->selectRaw('code_hash, to_json(networks) as networks, max_exits')->first();

        return ['code' => $row?->code_hash, 'networks' => json_decode($row->networks ?? '[]', true, flags: JSON_THROW_ON_ERROR), 'max_exits' => $row?->max_exits];
    }

    /** @param list<string> $networks */
    public function allows(array $networks, ?string $ip): bool
    {
        return $networks === [] || ($ip !== null && IpUtils::checkIp($ip, $networks));
    }

    /** Detiene la petición si todavía no puede empezar. */
    public function check(string $studentId, string $itemId, ?string $code, ?string $ip): void
    {
        $access = $this->of($itemId);
        if (! $this->allows($access['networks'], $ip)) {
            Attempts::refuse('OUTSIDE_NETWORK', 'Este examen solo se rinde desde la red de tu institución.');
        }
        if ($access['code'] === null) {
            return;
        }
        $key = "exam-code:$itemId:$studentId";
        if (RateLimiter::tooManyAttempts($key, self::FAILS)) {
            Attempts::refuse('TOO_MANY_CODES', 'Fallaste la clave varias veces. Espera '.max(1, (int) ceil(RateLimiter::availableIn($key) / 60)).' min o pídesela de nuevo a tu docente.');
        }
        if ($code === null || ! Hash::check(self::plain($code), $access['code'])) {
            RateLimiter::hit($key, self::WAIT);
            Attempts::refuse('WRONG_CODE', 'Esa no es la clave. Pídesela a tu docente.');
        }
        RateLimiter::clear($key);
    }

    /** Null la quita. */
    public function setCode(string $itemId, string $tenantId, ?string $code): void
    {
        DB::table('assessment_access')->upsert(['tenant_id' => $tenantId, 'assessment_id' => $itemId, 'code_hash' => $code === null ? null : self::hash($code)], ['tenant_id', 'assessment_id'], ['code_hash']);
    }

    public static function hash(string $code): string
    {
        return Hash::make(self::plain($code));
    }

    /** Se dicta en voz alta: no distingue mayúsculas ni espacios. */
    private static function plain(string $code): string
    {
        return mb_strtoupper((string) preg_replace('/\s+/u', '', $code));
    }
}
