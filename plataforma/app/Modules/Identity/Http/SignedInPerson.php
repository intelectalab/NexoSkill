<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Session\Session;

/** Quién tiene la sesión abierta. */
final readonly class SignedInPerson
{
    private const string KEY = 'person';

    public function __construct(private PersonFinder $people, private TenantContext $context) {}

    public function open(Session $session, Person $person): void
    {
        $session->invalidate();
        $session->regenerateToken();
        $session->put(self::KEY, ['tenant' => $this->context->tenantId(), 'id' => $person->id, 'stamp' => $person->sessionStamp]);
    }

    /** Se comprueba en cada petición: suspender, retirar la autorización o cambiar la contraseña surten efecto de inmediato. */
    public function get(Session $session): ?Person
    {
        /** @var array{tenant: string, id: string, stamp: string}|null $saved */
        $saved = $session->get(self::KEY);

        // Una sesión de otra institución no vale aquí, aunque alguien copie la cookie.
        if ($saved === null || $saved['tenant'] !== $this->context->tenantId()) {
            return null;
        }

        $person = $this->people->byId($saved['id']);

        return $person !== null && $person->canUseAccount() && hash_equals($person->sessionStamp, $saved['stamp']) ? $person : null;
    }
}
