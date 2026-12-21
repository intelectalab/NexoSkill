<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Person;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Exige sesión y, si se indica, un rol: «Authenticate::class.':COORDINATOR'». Desde aquí la base sabe quién es. */
final readonly class Authenticate
{
    public function __construct(private SignedInPerson $signedIn, private TenantContext $context) {}

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $person = $this->signedIn->get($request->session());

        if ($person === null) {
            return new JsonResponse(['code' => 'UNAUTHENTICATED', 'message' => 'Ingresa de nuevo.'], 401);
        }

        if ($roles !== [] && ! in_array($person->role->value, $roles, true)) {
            return new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Tu cuenta no tiene acceso a esta parte.'], 403);
        }

        $this->context->setActor($person->id, $person->role->value);
        $request->attributes->set(Person::class, $person);

        return $next($request);
    }

    public static function person(Request $request): Person
    {
        $person = $request->attributes->get(Person::class);

        return $person instanceof Person ? $person : abort(401);
    }
}
