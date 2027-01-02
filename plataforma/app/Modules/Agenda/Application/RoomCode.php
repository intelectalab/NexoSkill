<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** El código que se proyecta en el salón. Cambia solo, y sale de una semilla que el alumno no puede leer. */
final readonly class RoomCode
{
    public const int SECONDS = 30;

    private const int LENGTH = 4;

    /** Sin letras que se confunden (0 y O, 1 e I, 5 y S, 8 y B) y sin vocales, para que no salga una palabra. */
    private const string LETTERS = 'CDFGHJKMNPQRTVWXY3479';

    public function __construct(private TenantContext $context) {}

    public function plant(string $sheetId, string $courseId): void
    {
        DB::table('attendance_seeds')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'sheet_id' => $sheetId, 'course_id' => $courseId, 'seed_enc' => Crypt::encryptString(Str::random(40))]);
    }

    /** @return array{code: string, seconds: int} el de ahora y cuánto le queda */
    public function now(string $sheetId): array
    {
        $at = now()->getTimestamp();

        return ['code' => self::derive($this->seed($sheetId), $sheetId, intdiv($at, self::SECONDS)), 'seconds' => self::SECONDS - $at % self::SECONDS];
    }

    /** El de ahora o el anterior: quien lo escribe cuando cambia no pierde su marca. */
    public function matches(string $sheetId, string $typed): bool
    {
        $typed = (string) preg_replace('/[^A-Z0-9]/', '', Str::upper(Str::ascii($typed)));
        $seed = $this->seed($sheetId);
        $window = intdiv(now()->getTimestamp(), self::SECONDS);

        return hash_equals(self::derive($seed, $sheetId, $window), $typed) || hash_equals(self::derive($seed, $sheetId, $window - 1), $typed);
    }

    private function seed(string $sheetId): string
    {
        return Crypt::decryptString($this->context->elevate(fn (): string => (string) (DB::table('attendance_seeds')->where('sheet_id', $sheetId)->value('seed_enc') ?? abort(404))));
    }

    private static function derive(string $seed, string $sheetId, int $window): string
    {
        $n = (int) hexdec(substr(hash_hmac('sha256', "$sheetId|$window", $seed), 0, 14));
        $code = '';
        for ($i = 0; $i < self::LENGTH; $i++) {
            $code .= self::LETTERS[$n % strlen(self::LETTERS)];
            $n = intdiv($n, strlen(self::LETTERS));
        }

        return $code;
    }
}
