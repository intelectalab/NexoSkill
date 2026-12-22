<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Application\PersonAccess;
use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Security\TwoFactor;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/** El código del teléfono, para quien administra una institución. Mientras falta, no hay sesión abierta. */
final readonly class SecondStep
{
    private const string KEY = 'second_step';

    private const int SECONDS = 600;

    public function __construct(private TwoFactor $twoFactor, private PersonFinder $people, private PersonAccess $access, private TenantContext $context) {}

    /** @return array{secret: string, qr: string}|null lo que hace falta la primera vez, para vincular el teléfono */
    public function begin(Session $session, Person $person): ?array
    {
        $secret = $person->phoneSecret === null ? $this->twoFactor->newSecret() : null;

        $session->invalidate();
        $session->regenerateToken();
        $session->put(self::KEY, [
            'tenant' => $this->context->tenantId(), 'id' => $person->id, 'stamp' => $person->sessionStamp, 'at' => now()->getTimestamp(),
            'secret' => $secret === null ? null : Crypt::encryptString($secret),
        ]);

        if ($secret === null) {
            return null;
        }
        $name = DB::table('tenants')->where('id', $this->context->tenantId())->value('name');

        return ['secret' => $secret, 'qr' => $this->twoFactor->qr((string) $person->email, $secret, is_string($name) ? $name : 'NexoSkill')];
    }

    /** De quién se espera el código, o null si pasó mucho tiempo o su cuenta cambió mientras tanto. */
    public function person(Session $session): ?Person
    {
        $pending = self::pending($session);
        if ($pending === null || $pending['tenant'] !== $this->context->tenantId() || now()->getTimestamp() - $pending['at'] > self::SECONDS) {
            return null;
        }
        $person = $this->people->byId($pending['id']);

        return $person !== null && $person->status === 'ACTIVE' && $person->needsPhone() && hash_equals($person->sessionStamp, $pending['stamp']) ? $person : null;
    }

    /** ¿Es su código? La primera vez, además vincula el teléfono. Null: ya se había vinculado otro. */
    public function confirm(Session $session, Person $person, string $code): ?bool
    {
        $new = self::pending($session)['secret'] ?? null;
        $secret = $new ?? $person->phoneSecret;

        if ($secret === null || ! $this->twoFactor->verify($person->id, Crypt::decryptString($secret), $code)) {
            return false;
        }

        return $new === null || $this->access->linkPhone($person, $new) ? true : null;
    }

    /** @return array{tenant: string, id: string, stamp: string, at: int, secret: string|null}|null */
    private static function pending(Session $session): ?array
    {
        /** @var array{tenant: string, id: string, stamp: string, at: int, secret: string|null}|null $pending */
        $pending = $session->get(self::KEY);

        return $pending;
    }
}
