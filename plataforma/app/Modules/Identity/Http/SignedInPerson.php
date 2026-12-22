<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Session\Session;

/** Quién tiene la sesión abierta. */
final readonly class SignedInPerson
{
    public const string KEY = 'person';

    public function __construct(private PersonFinder $people, private ClassroomDoors $doors, private TenantContext $context) {}

    /** @param string|null $door la puerta por la que entró un niño, si tocó su dibujo */
    public function open(Session $session, Person $person, ?string $door = null): void
    {
        $session->invalidate();
        $session->regenerateToken();
        $session->put(self::KEY, ['tenant' => $this->context->tenantId(), 'id' => $person->id, 'stamp' => $person->sessionStamp, 'door' => $door]);
    }

    /** Se comprueba en cada petición: suspender, retirar la autorización o cambiar la contraseña surten efecto de inmediato. */
    public function get(Session $session): ?Person
    {
        $saved = self::saved($session);

        // Una sesión de otra institución no vale aquí, aunque alguien copie la cookie.
        if ($saved === null || $saved['tenant'] !== $this->context->tenantId()) {
            return null;
        }

        $person = $this->people->byId($saved['id']);

        $allowed = isset($saved['door'])
            ? $person?->canEnterByDrawing() && $this->doors->drawingOf($saved['door'], $person->id) !== null
            : $person?->canUseAccount();

        return $allowed && hash_equals($person->sessionStamp, $saved['stamp']) ? $person : null;
    }

    /** Entró tocando su dibujo. */
    public static function byDrawing(Session $session): bool
    {
        return isset(self::saved($session)['door']);
    }

    /** Con qué dibujo entró, o null si entró con su contraseña. */
    public function drawing(Session $session): ?string
    {
        $saved = self::saved($session);

        return isset($saved['door']) ? $this->doors->drawingOf($saved['door'], $saved['id']) : null;
    }

    /** @return array{tenant: string, id: string, stamp: string, door?: string|null}|null */
    private static function saved(Session $session): ?array
    {
        /** @var array{tenant: string, id: string, stamp: string, door?: string|null}|null */
        return $session->get(self::KEY);
    }
}
