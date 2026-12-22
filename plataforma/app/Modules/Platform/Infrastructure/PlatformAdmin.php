<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Contracts\Session\Session;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Carbon;

/**
 * Una persona del equipo de NexoSkill. nexo_app no puede leer esta tabla.
 *
 * @property string $id
 * @property string $email
 * @property string $full_name
 * @property string $password_hash
 * @property string|null $two_factor_secret_enc
 * @property string $status
 * @property Carbon|null $last_login_at
 */
final class PlatformAdmin extends User
{
    use HasUuids;

    public const null UPDATED_AT = null;

    /** Dónde guarda la sesión con qué contraseña y qué teléfono se abrió. */
    public const string STAMP = 'platform.stamp';

    protected $connection = 'pgsql_platform';

    protected $table = 'platform_admins';

    protected $fillable = ['email', 'full_name', 'password_hash'];

    protected $hidden = ['password_hash', 'two_factor_secret_enc'];

    protected $authPasswordName = 'password_hash';

    protected $rememberTokenName = '';

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['password_hash' => 'hashed', 'two_factor_secret_enc' => 'encrypted', 'last_login_at' => 'datetime'];
    }

    public function isActive(): bool
    {
        return $this->status === 'ACTIVE';
    }

    public function stamp(): string
    {
        return hash('sha256', $this->id.'|'.$this->password_hash.'|'.$this->two_factor_secret_enc);
    }

    public function mayUse(Session $session): bool
    {
        $stamp = $session->get(self::STAMP);

        return $this->isActive() && is_string($stamp) && hash_equals($this->stamp(), $stamp);
    }
}
