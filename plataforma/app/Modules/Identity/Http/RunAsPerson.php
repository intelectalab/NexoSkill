<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Application\Contracts\OnBehalfOf;
use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;

final readonly class RunAsPerson implements OnBehalfOf
{
    public function __construct(private PersonFinder $people, private TenantContext $context) {}

    public function run(string $userId, Closure $callback): mixed
    {
        $person = $this->people->byId($userId);

        return $person?->canUseAccount() ? $this->acting($person, $callback) : null;
    }

    public function runWithEachRole(string $userId, Closure $callback): ?array
    {
        $person = $this->people->byId($userId);
        if ($person === null || ! $person->canUseAccount()) {
            return null;
        }

        return array_map(fn (array $r): mixed => $this->acting($person->as($r['role']) ?? $person, $callback), $person->roles);
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    private function acting(Person $person, Closure $callback): mixed
    {
        $request = app(Request::class);
        $before = $request->attributes->get(Person::class);
        // El middleware de la institución olvida a la persona al terminar la petición
        $this->context->setActor($person->id, $person->role->value);
        $request->attributes->set(Person::class, $person);
        try {
            return $callback();
        } finally {
            $before === null ? $request->attributes->remove(Person::class) : $request->attributes->set(Person::class, $before);
        }
    }
}
