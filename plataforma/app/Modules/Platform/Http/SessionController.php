<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Application\TwoFactor;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

/** Ingreso en dos pasos: contraseña y código. Con solo la contraseña no se ve nada. */
final readonly class SessionController
{
    private const string PENDING = 'platform.pending';

    private const int PENDING_SECONDS = 600;

    private const int ATTEMPTS = 5;

    /** De una contraseña al azar que nadie conoce, con el mismo costo que las reales. */
    private const string DECOY_HASH = '$argon2id$v=19$m=65536,t=4,p=1$V1VOYU9SVEdib0ZtNndBLw$irmdwDMPmJ5PMFld3UnRooN/gQEe4T3IbjSSlR+8MzA';

    public function __construct(private TwoFactor $twoFactor) {}

    public function show(Request $request): JsonResponse
    {
        $admin = $request->user('platform');

        return new JsonResponse(['data' => $admin instanceof PlatformAdmin && $admin->isActive() ? self::present($admin) : null]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'string', 'max:255'], 'password' => ['required', 'string', 'max:255']]);
        $email = mb_strtolower(trim($request->string('email')->value()));

        $this->limit('platform-login:'.hash('sha256', $email.'|'.$request->ip()), 'email');

        $admin = PlatformAdmin::query()->where('email', $email)->first();
        // Se compara siempre contra un hash: responder más rápido delataría qué correos existen.
        $valid = Hash::check($request->string('password')->value(), $admin->password_hash ?? self::DECOY_HASH);

        if ($admin === null || ! $valid || ! $admin->isActive()) {
            throw ValidationException::withMessages(['email' => 'El correo o la contraseña no son correctos.']);
        }

        $secret = $admin->two_factor_secret_enc === null ? $this->twoFactor->newSecret() : null;

        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $request->session()->put(self::PENDING, [
            'id' => $admin->id,
            'at' => now()->getTimestamp(),
            'secret' => $secret === null ? null : Crypt::encryptString($secret),
        ]);

        return new JsonResponse(['data' => [
            // La primera vez se vincula la aplicación de autenticación; después, solo se pide el código.
            'setup' => $secret === null ? null : ['secret' => $secret, 'qr' => $this->twoFactor->qr($admin->email, $secret)],
        ]]);
    }

    public function confirm(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'digits:6']]);

        /** @var array{id: string, at: int, secret: string|null}|null $pending */
        $pending = $request->session()->get(self::PENDING);
        $admin = $pending === null || now()->getTimestamp() - $pending['at'] > self::PENDING_SECONDS
            ? null
            : PlatformAdmin::query()->find($pending['id']);

        if ($pending === null || $admin === null || ! $admin->isActive()) {
            $request->session()->forget(self::PENDING);

            return new JsonResponse(['code' => 'LOGIN_EXPIRED', 'message' => 'Pasó mucho tiempo. Vuelve a escribir tu contraseña.'], 409);
        }

        // Por persona y no por dirección: son solo un millón de códigos.
        $this->limit("platform-code:{$admin->id}", 'code');

        $isSetup = $pending['secret'] !== null;
        $secret = $isSetup ? Crypt::decryptString($pending['secret']) : $admin->two_factor_secret_enc;

        if ($secret === null || ! $this->twoFactor->verify($admin->id, $secret, $request->string('code')->value())) {
            throw ValidationException::withMessages(['code' => 'El código no es correcto o ya se usó. Espera el siguiente.']);
        }

        // Solo se vincula si nadie lo hizo mientras tanto: si no, quien robe la contraseña podría cambiar el teléfono.
        if ($isSetup && PlatformAdmin::query()->whereKey($admin->id)->whereNull('two_factor_secret_enc')
            ->update(['two_factor_secret_enc' => Crypt::encryptString($secret)]) === 0) {
            $request->session()->forget(self::PENDING);

            return new JsonResponse(['code' => 'LOGIN_EXPIRED', 'message' => 'El segundo paso ya estaba configurado. Ingresa de nuevo.'], 409);
        }

        PlatformAdmin::query()->whereKey($admin->id)->update(['last_login_at' => now()]);
        RateLimiter::clear("platform-code:{$admin->id}");

        $request->session()->invalidate();
        Auth::guard('platform')->login($admin);

        return new JsonResponse(['data' => self::present($admin)]);
    }

    public function destroy(Request $request): JsonResponse
    {
        Auth::guard('platform')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return new JsonResponse(null, 204);
    }

    private function limit(string $key, string $field): void
    {
        if (RateLimiter::tooManyAttempts($key, self::ATTEMPTS)) {
            throw ValidationException::withMessages([
                $field => 'Demasiados intentos. Prueba de nuevo en '.RateLimiter::availableIn($key).' segundos.',
            ])->status(429);
        }

        RateLimiter::hit($key, 300);
    }

    /** @return array{name: string, email: string} */
    private static function present(PlatformAdmin $admin): array
    {
        return ['name' => $admin->full_name, 'email' => $admin->email];
    }
}
