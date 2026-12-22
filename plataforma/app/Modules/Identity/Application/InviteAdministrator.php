<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\AdministratorInviter;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Validation\ValidationException;

final readonly class InviteAdministrator implements AdministratorInviter
{
    public function __construct(private TenantContext $context, private People $people, private PersonFinder $finder) {}

    public function invite(string $tenantId, array $data): string
    {
        [$clean, $errors] = PersonRules::check($data, Role::Administrator);

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $this->context->runForTenant($tenantId, fn (): string => $this->context->elevate(function () use ($clean): string {
            $existing = $this->finder->byIdentifier((string) $clean['email']);

            if ($existing === null) {
                return $this->people->create([PersonRules::toPerson($clean)], Role::Administrator)['ids'][0];
            }

            if ($existing->role !== Role::Administrator || $existing->status !== 'INVITED') {
                throw ValidationException::withMessages(['email' => 'Ese correo ya tiene una cuenta en la institución.']);
            }

            // Perdió la invitación: se le manda otra
            $this->people->renewAccess($existing->id);

            return $existing->id;
        }));
    }

    public function forgetPhone(string $tenantId, string $email): string
    {
        return $this->context->runForTenant($tenantId, fn (): string => $this->context->elevate(function () use ($email): string {
            $person = $this->finder->byIdentifier($email);

            if ($person?->role !== Role::Administrator || $person->status !== 'ACTIVE') {
                throw ValidationException::withMessages(['email' => 'Ningún administrador activo de esta institución usa ese correo.']);
            }

            $this->people->forgetPhone($person->id);

            return $person->id;
        }));
    }
}
