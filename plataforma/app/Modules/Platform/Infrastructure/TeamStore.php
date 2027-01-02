<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\TeamLetter;
use App\Modules\Platform\Domain\TeamPermissions;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las personas del equipo de NexoSkill y sus roles. Nadie puede dejar la plataforma sin un dueño: también lo impide la base. */
final class TeamStore
{
    private const int INVITE_DAYS = 3;

    /** Las personas activas con ese permiso; sin decir cuál, los dueños. */
    public static function who(?string $permission): Builder
    {
        return DB::connection('pgsql_platform')->table('platform_admins as a')->where('a.status', 'ACTIVE')->whereExists(fn ($q) => $q->selectRaw('1')->from('platform_admin_roles as x')->join('platform_roles as r', 'r.id', '=', 'x.role_id')->whereColumn('x.admin_id', 'a.id')
            ->where(fn ($w) => $w->where('r.is_owner', true)->when($permission !== null, fn ($p) => $p->orWhereExists(fn ($e) => $e->selectRaw('1')->from('platform_role_permissions as rp')->whereColumn('rp.role_id', 'r.id')->where('rp.permission', $permission)))));
    }

    /** @return LengthAwarePaginator<(int|string), covariant array<string, mixed>> */
    public function audit(string $text): LengthAwarePaginator
    {
        $like = '%'.addcslashes($text, '%_\\').'%';

        $ofAll = $this->db()->table('platform_audit_events as e')->selectRaw("e.id, e.action, e.changes_json, e.created_at, e.platform_admin_id, '' as name");
        $events = $this->db()->table('audit_events as e')->join('tenants as t', 't.id', '=', 'e.tenant_id')->whereNotNull('e.platform_admin_id')->selectRaw('e.id, e.action, e.changes_json, e.created_at, e.platform_admin_id, t.name')->unionAll($ofAll);

        return $this->db()->query()->fromSub($events, 'e')->join('platform_admins as a', 'a.id', '=', 'e.platform_admin_id')
            ->when($text !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('a.full_name', 'ilike', $like)->orWhere('e.name', 'ilike', $like)))
            ->orderByDesc('e.created_at')->orderByDesc('e.id')->paginate(30, ['e.id', 'e.action', 'e.changes_json', 'e.created_at', 'a.full_name', 'e.name'])
            ->through(function (stdClass $e): array {
                $changes = json_decode($e->changes_json, true);
                $margin = $e->action === 'plans.student_margin_changed';

                return ['id' => $e->id, 'action' => $e->action, 'at' => $e->created_at, 'by' => $e->full_name, 'institution' => $e->name,
                    // Solo lo que explica el cambio: nunca los datos que se escribieron
                    'plan' => $changes['plan'] ?? null, 'amount' => $changes['amount'] ?? null, 'count' => $changes['count'] ?? null, 'reason' => $changes['reason'] ?? null, 'from' => $margin ? $changes['from'] : null, 'to' => $margin ? $changes['to'] : null];
            });
    }

    /** @return array<string, mixed> */
    public function all(): array
    {
        $given = $this->db()->table('platform_admin_roles')->get()->groupBy('admin_id');
        $permissions = $this->db()->table('platform_role_permissions')->get()->groupBy('role_id');
        $invited = $this->db()->table('platform_invites')->where('expires_at', '>', now())->pluck('admin_id')->flip();

        return [
            'people' => array_values($this->db()->table('platform_admins')->orderBy('full_name')->get(['id', 'full_name', 'email', 'status', 'last_login_at', $this->db()->raw('two_factor_secret_enc is not null as secure')])->map(fn (stdClass $a): array => [
                'id' => $a->id, 'name' => $a->full_name, 'email' => $a->email, 'active' => $a->status === 'ACTIVE', 'secure' => $a->secure, 'invited' => isset($invited[$a->id]), 'last_login_at' => $a->last_login_at,
                'role_ids' => array_values(($given[$a->id] ?? collect())->pluck('role_id')->all()),
            ])->all()),
            'roles' => array_values($this->db()->table('platform_roles')->orderByDesc('is_owner')->orderBy('created_at')->orderBy('name')->get()->map(fn (stdClass $r): array => [
                'id' => $r->id, 'name' => $r->name, 'owner' => $r->is_owner, 'permissions' => array_values(($permissions[$r->id] ?? collect())->pluck('permission')->all()),
            ])->all()),
            'permissions' => TeamPermissions::ALL,
        ];
    }

    /** @param list<string> $roles */
    public function invite(string $name, string $email, array $roles, PlatformAdmin $by): void
    {
        $this->guardOwner($roles, $by, null);
        $id = $this->db()->transaction(function () use ($name, $email, $roles): string {
            $id = (string) Str::uuid();
            // Nadie entra con esta clave: la persona elige la suya con el enlace
            $this->db()->table('platform_admins')->insert(['id' => $id, 'email' => $email, 'full_name' => $name, 'password_hash' => bcrypt(Str::random(60))]);
            $this->give($id, $roles);

            return $id;
        });
        $this->sendInvite($id);
    }

    /** También sirve a quien olvidó su contraseña: el enlace va a su propio correo. */
    public function inviteAgain(string $id, PlatformAdmin $by): void
    {
        $this->guardOwner([], $by, $id);
        $this->sendInvite($id);
    }

    private function sendInvite(string $id): void
    {
        $person = $this->db()->table('platform_admins')->where('id', $id)->where('status', 'ACTIVE')->first(['email', 'full_name']) ?? abort(404);
        $token = Str::random(48);
        $this->db()->table('platform_invites')->upsert(['admin_id' => $id, 'token_hash' => hash('sha256', $token), 'expires_at' => now()->addDays(self::INVITE_DAYS)], ['admin_id']);
        // El código va después de «#»: no llega al servidor ni queda en un registro
        Mail::to($person->email)->queue(new TeamLetter('Tu ingreso al equipo de NexoSkill', "Hola, {$person->full_name}. Elige tu contraseña para entrar. El enlace sirve ".self::INVITE_DAYS.' días y una sola vez.', "/activar#$token", 'Elegir mi contraseña'));
    }

    /** Con el enlace se elige la contraseña; el segundo paso se vincula al ingresar. */
    public function accept(string $token, string $password): void
    {
        $this->db()->transaction(function () use ($token, $password): void {
            $invite = $this->db()->table('platform_invites')->where('token_hash', hash('sha256', $token))->where('expires_at', '>', now())->lockForUpdate()->first();
            $person = $invite === null ? null : PlatformAdmin::query()->whereKey($invite->admin_id)->first();
            if ($person === null || ! $person->isActive()) {
                throw ValidationException::withMessages(['password' => 'Este enlace ya no sirve. Pide que te envíen otro.']);
            }
            $person->fill(['password_hash' => $password])->save();
            $this->db()->table('platform_invites')->where('admin_id', $person->id)->delete();
        });
    }

    /** @param list<string> $roles */
    public function change(string $id, string $name, array $roles, bool $active, PlatformAdmin $by): void
    {
        $this->guardOwner($roles, $by, $id);
        if ($id === $by->id && ! $active) {
            throw ValidationException::withMessages(['active' => 'No puedes suspender tu propia cuenta.']);
        }
        $this->keepingAnOwner(function () use ($id, $name, $roles, $active): void {
            $this->db()->table('platform_admins')->where('id', $id)->update(['full_name' => $name, 'status' => $active ? 'ACTIVE' : 'SUSPENDED']) === 1 || abort(404);
            $this->give($id, $roles);
        });
    }

    /** Perdió su teléfono: al ingresar vincula otro. */
    public function forgetPhone(string $id, PlatformAdmin $by): void
    {
        $this->guardOwner([], $by, $id);
        PlatformAdmin::query()->whereKey($id)->update(['two_factor_secret_enc' => null]) === 1 || abort(404);
    }

    /** @param list<string> $permissions */
    public function saveRole(?string $id, string $name, array $permissions, PlatformAdmin $by): void
    {
        if ($this->db()->table('platform_roles')->where('name', $name)->when($id !== null, fn ($q) => $q->where('id', '<>', $id))->exists()) {
            throw ValidationException::withMessages(['name' => 'Ya hay un rol con ese nombre.']);
        }
        // Hacer algo pide poder verlo
        foreach (['support.all' => 'support', 'support.setup' => 'support', 'institutions.edit' => 'institutions.view'] as $more => $less) {
            in_array($more, $permissions, true) && ! in_array($less, $permissions, true) && $permissions[] = $less;
        }
        // Nadie da un permiso que no tiene
        if (array_diff($permissions, $by->permissions()) !== []) {
            throw ValidationException::withMessages(['permissions' => 'Solo puedes dar permisos que tú tienes.']);
        }
        $this->db()->transaction(function () use ($id, $name, $permissions): void {
            $role = $id ?? (string) Str::uuid();
            if ($id === null) {
                $this->db()->table('platform_roles')->insert(['id' => $role, 'name' => $name]);
            } else {
                $this->db()->table('platform_roles')->where('id', $id)->where('is_owner', false)->update(['name' => $name]) === 1 || abort(404);
            }
            $this->db()->table('platform_role_permissions')->where('role_id', $role)->delete();
            $this->db()->table('platform_role_permissions')->insert(array_map(fn (string $p): array => ['role_id' => $role, 'permission' => $p], $permissions));
        });
    }

    public function removeRole(string $id): void
    {
        if ($this->db()->table('platform_admin_roles')->where('role_id', $id)->exists()) {
            throw ValidationException::withMessages(['role' => 'Hay personas con este rol. Dales otro antes de quitarlo.']);
        }
        $this->db()->table('platform_roles')->where('id', $id)->where('is_owner', false)->delete() === 1 || abort(404);
    }

    public function makeOwner(string $id): void
    {
        $this->db()->table('platform_admin_roles')->insertOrIgnore(['admin_id' => $id, 'role_id' => $this->ownerRole()]);
    }

    /** @param list<string> $roles */
    private function give(string $id, array $roles): void
    {
        // Primero lo nuevo: quien cambia de un rol a otro no se queda sin ninguno en el camino
        $this->db()->table('platform_admin_roles')->insertOrIgnore(array_map(fn (string $r): array => ['admin_id' => $id, 'role_id' => $r], $roles));
        $this->db()->table('platform_admin_roles')->where('admin_id', $id)->whereNotIn('role_id', $roles)->delete();
    }

    /**
     * Solo un dueño da o quita el rol de dueño, y solo un dueño cambia la cuenta de otro. Los demás dan roles que no pasan de lo que ellos pueden.
     *
     * @param  list<string>  $roles
     */
    private function guardOwner(array $roles, PlatformAdmin $by, ?string $person): void
    {
        if ($by->isOwner()) {
            return;
        }
        $owner = $this->ownerRole();
        $beyond = $this->db()->table('platform_role_permissions')->whereIn('role_id', $roles)->whereNotIn('permission', $by->permissions())->exists();
        if ($beyond || in_array($owner, $roles, true) || ($person !== null && $this->db()->table('platform_admin_roles')->where('admin_id', $person)->where('role_id', $owner)->exists())) {
            throw ValidationException::withMessages(['role_ids' => 'Eso solo lo hace un dueño.']);
        }
    }

    private function keepingAnOwner(callable $work): void
    {
        try {
            $this->db()->transaction(fn () => $work());
        } catch (QueryException $e) {
            throw $e->getCode() === '23514' && str_contains($e->getMessage(), 'sin un dueño') ? ValidationException::withMessages(['role_ids' => 'NexoSkill no puede quedarse sin un dueño.']) : $e;
        }
    }

    private function ownerRole(): string
    {
        $id = $this->db()->table('platform_roles')->where('is_owner', true)->value('id');

        return is_string($id) ? $id : abort(500);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
