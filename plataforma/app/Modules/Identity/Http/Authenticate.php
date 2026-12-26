<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\SupportVisits;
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
    public function __construct(private SignedInPerson $signedIn, private TenantContext $context, private SupportVisits $visits) {}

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

        // Un invitado estudia y nada más: no compra, no recibe certificados, no escribe donde lo lean otros ni sube archivos
        if (SignedInPerson::asGuest($request->session()) && ! self::forGuests($request)) {
            return new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Esto no está disponible para quien entra como invitado.'], 403);
        }

        // Quien llegó desde Moodle estudia y entrega. Su cuenta, sus compras y sus certificados no son de aquí
        if (SignedInPerson::fromMoodle($request->session()) && self::ofAnAccount($request)) {
            return new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Esto no está disponible para quien entra desde Moodle.'], 403);
        }

        $this->context->setActor($person->id, $person->role->value);
        $request->attributes->set(Person::class, $person);

        $visit = SignedInPerson::visit($request->session());
        if ($visit !== null) {
            return $this->visiting($visit, $request, $next);
        }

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

    /**
     * Quien ayuda desde NexoSkill mira y no cambia nada: aunque una consulta intentara escribir, la base la rechaza.
     *
     * @param  Closure(Request): Response  $next
     */
    private function visiting(string $visit, Request $request, Closure $next): Response
    {
        $what = VisitScreens::of($request);
        if ($what === false) {
            return new JsonResponse(['code' => 'FORBIDDEN', 'message' => $request->isMethodSafe() ? 'Esto no se muestra al equipo de NexoSkill.' : 'Estás mirando para ayudar: aquí no puedes cambiar nada.'], 403);
        }
        $what === null || $this->visits->saw($visit, $what);
        DB::statement('set default_transaction_read_only = on');
        try {
            return self::withoutMails($request, $next($request));
        } finally {
            DB::statement('set default_transaction_read_only = off');
        }
    }

    /** De quien dicta un curso se ve el nombre, no cómo escribirle. */
    private static function withoutMails(Request $request, Response $response): Response
    {
        if ($response instanceof JsonResponse && $request->is('api/v1/courses', 'api/v1/courses/*')) {
            // Dentro de un texto las comillas van escapadas: esto solo encuentra el dato, no lo que alguien escribió
            $response->setJson((string) preg_replace('/"email":"(?:[^"\\\\]|\\\\.)*+"/', '"email":null', (string) $response->getContent()));
        }

        return $response;
    }

    /** Lo que pide tener una cuenta propia. */
    private static function ofAnAccount(Request $request): bool
    {
        return $request->is('api/v1/learn/courses/join', 'api/v1/learn/certificates', 'api/v1/catalog', 'api/v1/catalog/*', 'api/v1/purchases', 'api/v1/purchases/*', 'api/v1/plan/*', 'api/v1/training/*', 'api/v1/support', 'api/v1/support/*', 'api/v1/calendar/link', 'api/v1/me/*');
    }

    private static function forGuests(Request $request): bool
    {
        if (self::ofAnAccount($request)) {
            return false;
        }

        return $request->isMethodSafe() || ($request->is(
            'api/v1/learn/courses/*', 'api/v1/practice/*', 'api/v1/quiz-attempts/*', 'api/v1/mock-attempts/*', 'api/v1/mocks/*', 'api/v1/challenges/*', 'api/v1/challenge-attempts/*',
            'api/v1/courses/*/choice/*', 'api/v1/courses/*/survey/*', 'api/v1/courses/*/video/*', 'api/v1/formulas/line', 'api/v1/notices/read',
            // Un archivo y una voz grabada dicen más de alguien que un apodo
        ) && ! $request->is('*/files', '*/recording', '*/home'));
    }

    public static function person(Request $request): Person
    {
        $person = $request->attributes->get(Person::class);

        return $person instanceof Person ? $person : abort(401);
    }
}
