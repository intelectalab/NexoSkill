<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Infrastructure\AccessTokens;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/** Cómo consigue cada persona su contraseña: enlace por correo o clave temporal. */
final readonly class PersonAccess
{
    public function __construct(
        private AccessTokens $tokens,
        private PersonFinder $people,
        private Outbox $outbox,
        private AuditLog $audit,
        private TenantContext $context,
    ) {}

    /** @param array<string, array{name: string, email: string}> $people por identificador */
    public function sendLinks(array $people, string $purpose): void
    {
        $events = [];

        foreach ($this->tokens->links(array_keys($people), $purpose) as $id => $link) {
            $events[(string) Str::uuid()] = [...$people[$id], 'purpose' => $purpose, 'link' => $link];
        }

        $this->outbox->add(AccessMail::TOPIC, $events);
    }

    /** Corre en segundo plano: la respuesta no puede delatar, ni por lo que tarda, si el correo existe. */
    public function forgot(string $email): void
    {
        $person = $this->people->byIdentifier($email);

        if ($person?->email === null || $person->isSuspended() || $person->needsAuthorization) {
            return;
        }

        DB::transaction(fn () => $this->sendLinks(
            [$person->id => ['name' => $person->firstName, 'email' => $person->email]],
            // Quien nunca llegó a activar su cuenta recibe de nuevo su invitación
            $person->status === 'INVITED' ? AccessTokens::INVITATION : AccessTokens::RESET,
        ));
    }

    /** Usa el permiso y guarda la contraseña. Falso si el permiso ya no sirve. */
    public function choosePassword(Person $person, string $tokenId, string $password): bool
    {
        $hash = Hash::make($password);

        return DB::transaction(function () use ($person, $tokenId, $hash): bool {
            if (! $this->tokens->consume($tokenId)) {
                return false;
            }

            $this->save($person->id, $hash);
            $this->context->elevate(fn () => DB::table('users')->where('id', $person->id)->where('status', 'INVITED')->update(['status' => 'ACTIVE']));
            $this->audit->record($person->status === 'INVITED' ? 'person.activated' : 'person.password_reset', [$person->id], actor: $person->id);

            return true;
        });
    }

    public function changePassword(Person $person, string $password): void
    {
        $hash = Hash::make($password);

        DB::transaction(function () use ($person, $hash): void {
            $this->save($person->id, $hash);
            $this->audit->record('person.password_changed', [$person->id]);
        });
    }

    /** Anula la contraseña y entrega una clave temporal, para quien no tiene correo. */
    public function newKey(string $personId, string $purpose): string
    {
        $this->context->elevate(fn () => DB::table('user_credentials')->where('user_id', $personId)->update(['password_hash' => null, 'password_changed_at' => now()]));

        return $this->tokens->keys([$personId], $purpose)[$personId];
    }

    /** Solo si nadie vinculó otro mientras tanto: si no, quien robe la contraseña podría cambiar el teléfono. */
    public function linkPhone(Person $person, string $encryptedSecret): bool
    {
        return DB::transaction(function () use ($person, $encryptedSecret): bool {
            $linked = $this->context->elevate(fn (): int => DB::table('user_credentials')->where('user_id', $person->id)->whereNull('two_factor_secret_enc')
                ->update(['two_factor_secret_enc' => $encryptedSecret, 'two_factor_confirmed_at' => now()]));
            if ($linked === 1) {
                $this->audit->record('person.phone_linked', [$person->id], actor: $person->id);
            }

            return $linked === 1;
        });
    }

    private function save(string $personId, string $hash): void
    {
        $this->tokens->revokeAll($personId);
        $this->context->elevate(fn () => DB::table('user_credentials')->upsert(
            ['tenant_id' => $this->context->tenantId(), 'user_id' => $personId, 'password_hash' => $hash, 'password_changed_at' => now()],
            ['tenant_id', 'user_id'], ['password_hash', 'password_changed_at'],
        ));
    }
}
