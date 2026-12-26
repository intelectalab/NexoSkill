<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Domain\TeamPermissions;
use Illuminate\Contracts\Session\Session;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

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

    /** @var list<string>|null se lee una vez por petición */
    private ?array $given = null;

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

    public function isOwner(): bool
    {
        return $this->roles()->where('r.is_owner', true)->exists();
    }

    /** @return list<string> lo que le dan sus roles; el dueño, todo */
    public function permissions(): array
    {
        /** @var list<string> */
        return $this->given ??= $this->isOwner() ? array_keys(TeamPermissions::ALL)
            : array_values(array_intersect(array_keys(TeamPermissions::ALL), $this->roles()->join('platform_role_permissions as p', 'p.role_id', '=', 'r.id')->pluck('p.permission')->all()));
    }

    public function may(string $permission): bool
    {
        return in_array($permission, $this->permissions(), true);
    }

    private function roles(): Builder
    {
        return DB::connection('pgsql_platform')->table('platform_admin_roles as x')->join('platform_roles as r', 'r.id', '=', 'x.role_id')->where('x.admin_id', $this->id);
    }

    public function mayUse(Session $session): bool
    {
        $stamp = $session->get(self::STAMP);

        return $this->isActive() && is_string($stamp) && hash_equals($this->stamp(), $stamp);
    }
}
