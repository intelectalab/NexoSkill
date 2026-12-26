<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Domain\Role;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * Exige sesión y, si se indica, un rol: «Authenticate::class.':COORDINATOR'». Desde aquí la base sabe quién es.
 * Sin roles entran los de la institución: una familia, solo a las rutas que la nombran.
 */
final readonly class Authenticate
{
    public function __construct(private SignedInPerson $signedIn, private TenantContext $context) {}

    private const array INSTITUTION = ['STUDENT', 'TEACHER', 'COORDINATOR'];

    /** Cada cuánto se anota que alguien sigue aquí: una escritura por petición sería demasiado. */
    private const int SEEN_EVERY = 900;

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $person = $this->signedIn->get($request->session());

        if ($person === null) {
            return new JsonResponse(['code' => 'UNAUTHENTICATED', 'message' => 'Ingresa de nuevo.'], 401);
        }

        if (! in_array($person->role->value, $roles === [] ? self::INSTITUTION : $roles, true)) {
            return new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Tu cuenta no tiene acceso a esta parte.'], 403);
        }

        // Quien tocó un dibujo, o entró desde la cuenta de su familia, no demostró más que eso: llega a sus clases, sus juegos y sus muros, y a nada más de su cuenta
        if (SignedInPerson::asChild($request->session()) && ! ($request->is('api/v1/learn/courses', 'api/v1/learn/courses/*', 'api/v1/learn/games', 'api/v1/learn/games/time', 'api/v1/courses/*/wall/*', 'api/v1/files/*', 'api/v1/text-files/*') && ! $request->is('*/quizzes/*', '*/attendance'))) {
            return new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Para ver esto, ingresa con tu contraseña.'], 403);
        }

        $this->context->setActor($person->id, $person->role->value);
        $request->attributes->set(Person::class, $person);

        if ((int) $request->session()->get('seen', 0) < time() - self::SEEN_EVERY) {
            $this->context->elevate(function () use ($person): void {
                DB::table('users')->where('id', $person->id)->update(['last_seen_at' => now()]);
                if ($person->role === Role::Student) {
                    $here = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'));
                    DB::table('visit_hours')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'user_id' => $person->id, 'visited_on' => $here->toDateString(), 'hour' => $here->hour]);
                }
            });
            $request->session()->put('seen', time());
        }

        return $next($request);
    }

    public static function person(Request $request): Person
    {
        $person = $request->attributes->get(Person::class);

        return $person instanceof Person ? $person : abort(401);
    }
}
