<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\PersonAccess;
use App\Modules\Identity\Application\SendForgottenPassword;
use App\Modules\Identity\Application\SignUp;
use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\AccessTokens;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Modules\Identity\Infrastructure\GoogleAccounts;
use App\Modules\Identity\Infrastructure\KidDevices;
use App\Modules\Identity\Infrastructure\MicrosoftAccounts;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Modules\Identity\Infrastructure\SupportVisits;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Security\Passwords;
use App\Shared\Security\WeakPassword;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final readonly class SessionController
{
    /** Quien demostró tener una clave temporal y todavía no elige su contraseña. */
    private const string PENDING = 'choose_password';

    /** El equipo autorizado para el ingreso con dibujos. */
    private const string DEVICE = 'nexo_salon';

    /** PostgreSQL corta el texto en un carácter nulo: «ana@x.pe\0a» y «ana@x.pe\0b» serían la misma cuenta con dos límites. */
    private const string NO_CONTROL = 'not_regex:/[\x00-\x1F\x7F]/';

    public function __construct(
        private SignedInPerson $signedIn,
        private PersonFinder $people,
        private AccessTokens $tokens,
        private PersonAccess $access,
        private TenantContext $context,
        private Plan $plan,
        private SecondStep $secondStep,
        private ClassroomDoors $doors,
        private ChildClassrooms $classrooms,
        private Features $features,
        private SupportVisits $visits,
        private KidDevices $devices,
        private AuditLog $audit,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $person = $this->signedIn->get($request->session());

        return new JsonResponse(['data' => $person === null ? null : $this->present($request, $person)]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['identifier' => ['required', 'string', 'max:254', self::NO_CONTROL], 'password' => ['required', 'string', 'max:255']],
            ['identifier.*' => 'Escribe tu correo o tu código.', 'password.*' => 'Escribe tu contraseña.']);
        $identifier = trim($request->string('identifier')->value());
        $password = $request->string('password')->value();

        // Por cuenta y equipo, y además por cuenta: así un salón entero puede ingresar desde la misma red.
        $account = 'login:'.hash('sha256', $this->context->tenantId().'|'.PersonFinder::normalize($identifier));
        $limits = ["$account|{$request->ip()}" => [6, 300], $account => [30, 900]];
        // Muchas cuentas distintas desde un mismo lugar. Alcanza para el primer día de un colegio grande
        $network = 'login-net:'.$this->context->tenantId()."|{$request->ip()}";
        self::stopIfLimited([$network => [1000, 600]], 'identifier');
        // Se cuenta antes de comprobar: cien intentos a la vez no pasan antes del primero
        self::count($limits, 'identifier');

        $person = $this->people->byIdentifier($identifier);
        $valid = Passwords::matches($password, $person?->passwordHash);
        $token = $valid || $person === null || $person->passwordHash !== null ? null : $this->tokens->findKey($person->id, $password);

        if ($person === null || (! $valid && $token === null)) {
            RateLimiter::hit($network, 600);
            // Lo mismo exista o no la cuenta, y sin guardar entero lo que se escribió: a veces es la contraseña
            $this->audit->note('session.failed', 'person', null, ['as' => self::hinted($identifier)]);

            throw ValidationException::withMessages(['identifier' => 'Los datos de ingreso no son correctos.']);
        }

        array_map(RateLimiter::clear(...), array_keys($limits));

        if (($refusal = self::refusal($person)) !== null) {
            return $refusal;
        }

        if ($token !== null) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            $request->session()->put(self::PENDING, ['tenant' => $this->context->tenantId(), 'token' => $token->id]);

            return new JsonResponse(['data' => ['choose_password' => true, ...self::welcome($person)]]);
        }

        return $this->proceed($request, $person);
    }

    /** El segundo paso: los 6 números del teléfono. */
    public function confirm(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'digits:6']], ['code.*' => 'Escribe los 6 números.']);
        $person = $this->secondStep->person($request->session());

        if ($person === null) {
            return self::startOver('Pasó mucho tiempo. Vuelve a escribir tu contraseña.');
        }

        // Por persona y no por dirección: son solo un millón de códigos
        $limit = "login-code:{$person->id}";
        self::count([$limit => [5, 300]], 'code');
        $confirmed = $this->secondStep->confirm($request->session(), $person, $request->string('code')->value());

        if ($confirmed === false) {
            throw ValidationException::withMessages(['code' => 'El código no es correcto o ya se usó. Espera el siguiente.']);
        }
        if ($confirmed === null) {
            return self::startOver('Tu teléfono ya estaba vinculado. Ingresa de nuevo.');
        }

        RateLimiter::clear($limit);

        return $this->enter($request, $this->people->byId($person->id) ?? $person);
    }

    /** Quien tiene dos roles pasa de uno al otro. Solo entre los que ya tiene. */
    public function turn(Request $request): JsonResponse
    {
        $request->validate(['role' => ['required', Rule::enum(Role::class)]]);
        if ($this->signedIn->get($request->session()) === null) {
            return new JsonResponse(['code' => 'UNAUTHENTICATED', 'message' => 'Ingresa de nuevo.'], 401);
        }
        $person = $this->signedIn->turn($request->session(), Role::from($request->string('role')->value()));

        return $person === null
            ? new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Tu cuenta no tiene ese rol.'], 403)
            : new JsonResponse(['data' => $this->present($request, $person)]);
    }

    /** Los cursos que dicta y los que lleva quien hace las dos cosas. */
    public function places(Request $request, CourseDirectory $courses): JsonResponse
    {
        $person = Authenticate::person($request);
        $list = fn (array $titles): array => array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title], array_keys($titles), array_values($titles));

        return new JsonResponse(['data' => $this->context->elevate(fn (): array => [
            'teaches' => $person->has(Role::Teacher) || $person->has(Role::Administrator) ? $list($courses->taught($person->id)) : [],
            'studies' => $person->has(Role::Student) ? $list($courses->attended($person->id)) : [],
        ])]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $person = $this->signedIn->get($request->session());
        $person === null || $this->audit->record('session.ended', [$person->id], actor: $person->id);
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        // Un invitado que sale no vuelve a entrar solo: el equipo puede ser de otra persona
        return (new JsonResponse(null, 204))->withCookie(cookie()->forget(GuestController::MARK, config()->string('session.path')));
    }

    /** Los dibujos de la sección, si este equipo está autorizado y sigue abierta. */
    public function classroom(Request $request): JsonResponse
    {
        $door = $this->deviceDoor($request);

        return new JsonResponse(['data' => $door === null ? null : $this->doors->faces($door)]);
    }

    /** Autoriza este equipo con el código que muestra quien enseña. */
    public function enterClassroom(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:100']]);
        $limit = 'door:'.$this->context->tenantId()."|{$request->ip()}";
        // Seis números se adivinan probando: el límite también cuenta a toda la institución
        $all = 'door:'.$this->context->tenantId();
        self::stopIfLimited([$limit => [30, 600], $all => [300, 600]], 'code');
        $door = $this->doors->authorize($request->string('code')->value());

        if ($door === null) {
            RateLimiter::hit($limit, 600);
            RateLimiter::hit($all, 600);

            return new JsonResponse(['code' => 'DOOR_EXPIRED', 'message' => 'Ese código no sirve o ya venció. Pide a tu docente que muestre otro.'], 410);
        }

        // Quien estuviera dentro en este equipo sale
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $cookie = cookie(self::DEVICE, "{$this->context->tenantId()}|{$door->id}", (int) ceil(now()->diffInMinutes($door->closes_at)), config()->string('session.path'), null, null, true, false, 'lax');

        return (new JsonResponse(['data' => $this->doors->faces($door->id)]))->withCookie($cookie);
    }

    /** Un niño toca su dibujo y, donde se piden, sus dos dibujos secretos. */
    public function touchDrawing(Request $request): JsonResponse
    {
        $request->validate(['drawing' => ['required', 'string', 'max:40'], 'secret' => ['nullable', 'array', 'size:2'], 'secret.*' => ['string', 'max:40']]);
        $door = $this->deviceDoor($request);
        $secret = $request->filled('secret');
        if (! $this->devices->allows($secret ? 'SECRET' : 'FACES')) {
            return new JsonResponse(['code' => 'WAY_CLOSED', 'message' => 'Así ya no se entra. Avisa a tu docente.'], 410);
        }
        $id = $door === null ? null : $this->doors->childWith($door, $request->string('drawing')->value());
        if ($secret && $door !== null && $id !== null && ($wrong = $this->wrongSecret($request, $door, $id)) !== null) {
            return $wrong;
        }
        $person = $id === null ? null : $this->people->byId($id);

        return $person?->canEnterByDrawing()
            ? $this->enter($request, $person, $door)
            : new JsonResponse(['code' => 'DOOR_EXPIRED', 'message' => 'El ingreso con dibujos se cerró. Avisa a tu docente.'], 410);
    }

    /** Son pocas combinaciones: tras diez fallos hay que esperar o pedir ayuda. */
    private function wrongSecret(Request $request, string $door, string $student): ?JsonResponse
    {
        $limit = "secret:$door|$student";
        $help = new JsonResponse(['code' => 'SECRET_HELP', 'message' => 'Pide ayuda a tu maestra.'], 422);
        if (RateLimiter::tooManyAttempts($limit, 10)) {
            return $help;
        }
        if ($this->doors->knowsSecret($door, $student, $request->string('secret.0')->value(), $request->string('secret.1')->value())) {
            RateLimiter::clear($limit);

            return null;
        }

        return RateLimiter::hit($limit, 600) > 2 ? $help : new JsonResponse(['code' => 'SECRET_WRONG', 'message' => 'Casi. Prueba otra vez.'], 422);
    }

    /** Un niño muestra su tarjeta a la cámara de un equipo autorizado. */
    public function showCard(Request $request): JsonResponse
    {
        $request->validate(['card' => ['required', 'string', 'max:80']]);
        if (! $this->devices->allows('CARD')) {
            return new JsonResponse(['code' => 'WAY_CLOSED', 'message' => 'Aquí no se entra con tarjeta. Avisa a tu docente.'], 410);
        }
        $door = $this->deviceDoor($request);
        $id = $door === null ? null : $this->doors->childWithCard($door, $request->string('card')->value());
        $person = $id === null ? null : $this->people->byId($id);

        return $person?->canEnterByDrawing()
            ? $this->enter($request, $person, $door)
            : new JsonResponse($door === null ? ['code' => 'DOOR_CLOSED', 'message' => 'Primero abre esta tablet.'] : ['code' => 'CARD_UNKNOWN', 'message' => 'Esta tarjeta no es de esta aula o ya no sirve.'], 410);
    }

    /** La familia abre en casa el espacio de su hijo. Para volver a la cuenta de la familia hay que ingresar otra vez. */
    public function enterChild(Request $request, Guardianship $family): JsonResponse
    {
        $request->validate(['student_id' => ['required', 'uuid']]);
        $child = $this->people->byId($family->child($request->string('student_id')->value())['id']);
        if ($child === null || ! $this->devices->allows('FAMILY') || ! $child->canEnterByDrawing() || ! $this->classrooms->isChild($child->id)) {
            return new JsonResponse(['code' => 'CHILD_CLOSED', 'message' => 'Su espacio de juegos no está abierto. Consulta con su institución.'], 409);
        }

        return $this->enter($request, $child, guardian: Authenticate::person($request));
    }

    /** Responde siempre igual, exista o no el correo. */
    public function forgot(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'string', 'email', 'max:254']], ['email.*' => 'Escribe un correo válido.']);
        $email = mb_strtolower($request->string('email')->value());

        $tenant = (string) $this->context->tenantId();
        $limits = ['forgot:'.hash('sha256', "$tenant|$email") => [3, 3600]];
        self::stopIfLimited($limits, 'email');
        RateLimiter::hit(array_key_first($limits), 3600);

        SendForgottenPassword::dispatch($tenant, $email);

        return new JsonResponse(null, 202);
    }

    /** Alguien crea su cuenta de alumno. Responde igual si el correo ya tenía una: a esa persona le llega cómo volver a entrar. */
    public function signUp(Request $request): JsonResponse
    {
        abort_unless($this->features->opensSignup(), 404);
        $name = ['required', 'string', 'max:80', "regex:/^[\\p{L}\\p{M}' .-]+$/uD"];
        $clean = $request->validate(['first_name' => $name, 'last_name' => $name, 'email' => ['required', 'string', 'email', 'max:254', self::NO_CONTROL], 'birth_date' => ['required', 'date_format:Y-m-d', 'before:today', 'after:1900-01-01']], [
            'first_name.*' => 'Escribe tus nombres, solo con letras.', 'last_name.*' => 'Escribe tus apellidos, solo con letras.',
            'email.*' => 'Escribe un correo válido.', 'birth_date.*' => 'Escribe tu fecha de nacimiento.',
        ]);
        $email = mb_strtolower($request->string('email')->value());
        $tenant = (string) $this->context->tenantId();
        // Nadie usa esto para llenar de correos a otra persona ni la institución de cuentas
        self::count(['signup:'.hash('sha256', "$tenant|$email") => [3, 3600], "signup-net:$tenant|{$request->ip()}" => [60, 3600], "signup-all:$tenant" => [600, 3600]], 'email');
        // Corre después y en silencio: si no hay lugar, se dice antes, sea quien sea
        if (! $this->plan->fits('STUDENTS')) {
            return new JsonResponse(['code' => 'UNAVAILABLE', 'message' => 'Por ahora no se reciben cuentas nuevas. Escríbele a la institución.'], 409);
        }
        SignUp::dispatch($tenant, [...$clean, 'email' => $email]);

        return new JsonResponse(null, 202);
    }

    /** A dónde ir para elegir la cuenta de Google. */
    public function google(Request $request, GoogleAccounts $google): JsonResponse
    {
        abort_unless($this->features->entersWithGoogle(), 404);
        $request->validate(['from' => ['required', 'string', 'max:300']]);

        return new JsonResponse(['data' => ['url' => $google->begin($request->session(), $request->getHost(), $request->string('from')->value())]]);
    }

    /** Volvió de Google. Entra quien ya tiene una cuenta con ese correo; quien administra confirma además con su teléfono. */
    public function enterWithGoogle(Request $request, GoogleAccounts $google): JsonResponse
    {
        abort_unless($this->features->entersWithGoogle(), 404);
        $request->validate(['code' => ['required', 'string', 'max:2000'], 'state' => ['required', 'string', 'max:4000']]);
        self::count(['google:'.$this->context->tenantId()."|{$request->ip()}" => [300, 600]], 'code');
        $email = $google->finish($request->session(), $request->string('code')->value(), $request->string('state')->value());
        if ($email === null) {
            return new JsonResponse(['code' => 'GOOGLE_FAILED', 'message' => 'Google no confirmó tu cuenta. Prueba otra vez o entra con tu contraseña.'], 409);
        }

        return $this->enterAs($request, $email, 'Google');
    }

    /** A dónde ir para elegir la cuenta de Microsoft. */
    public function microsoft(Request $request, MicrosoftAccounts $microsoft): JsonResponse
    {
        $tenant = $this->features->microsoftTenant() ?? abort(404);
        $request->validate(['from' => ['required', 'string', 'max:300']]);

        return new JsonResponse(['data' => ['url' => $microsoft->begin($request->session(), $tenant, $request->getHost(), $request->string('from')->value())]]);
    }

    public function enterWithMicrosoft(Request $request, MicrosoftAccounts $microsoft): JsonResponse
    {
        $tenant = $this->features->microsoftTenant() ?? abort(404);
        $request->validate(['code' => ['required', 'string', 'max:4000'], 'state' => ['required', 'string', 'max:4000']]);
        self::count(['microsoft:'.$this->context->tenantId()."|{$request->ip()}" => [300, 600]], 'code');
        $email = $microsoft->finish($request->session(), $tenant, $request->string('code')->value(), $request->string('state')->value());
        if ($email === null) {
            return new JsonResponse(['code' => 'GOOGLE_FAILED', 'message' => 'Microsoft no confirmó tu cuenta. Prueba otra vez o entra con tu contraseña.'], 409);
        }

        return $this->enterAs($request, $email, 'Microsoft');
    }

    /** Ya se sabe de quién es el correo: entra si tiene una cuenta aquí. */
    private function enterAs(Request $request, string $email, string $with): JsonResponse
    {
        $person = $this->people->byIdentifier($email);
        if ($person === null) {
            return new JsonResponse(['code' => 'GOOGLE_UNKNOWN', 'message' => "Ese correo de $with no tiene una cuenta aquí. Entra con otro o consulta con tu institución."], 404);
        }
        if (($refusal = self::refusal($person)) !== null) {
            return $refusal;
        }
        if ($person->status !== 'ACTIVE') {
            return new JsonResponse(['code' => 'GOOGLE_INVITED', 'message' => "Primero crea tu contraseña con el enlace que te llegó al correo. Después podrás entrar con $with."], 409);
        }

        return $this->proceed($request, $person);
    }

    /** Viene de elegir su contraseña en el sitio principal, con un permiso de un solo uso. */
    public function enterWithLink(Request $request): JsonResponse
    {
        [$person, $tokenId] = $this->fromLink($request, AccessTokens::ENTRY);
        if ($person === null || $tokenId === null || self::refusal($person) !== null || ! $this->tokens->consume($tokenId)) {
            return new JsonResponse(['code' => 'ACCESS_EXPIRED', 'message' => 'Tu cuenta está lista. Ingresa con tu correo y la contraseña que elegiste.'], 410);
        }

        return $this->proceed($request, $person);
    }

    /** Alguien de NexoSkill entra a mirar, con el permiso que le dio esta institución. */
    public function enterVisit(Request $request): JsonResponse
    {
        $request->validate(['link' => ['required', 'string', 'max:100']]);
        self::count(['visit:'.$this->context->tenantId()."|{$request->ip()}" => [30, 600]], 'link');
        $entered = $this->visits->enter($request->string('link')->value());
        $person = $entered === null ? null : $this->people->byId($entered['person']);
        if ($entered === null || $person === null || ! $person->canUseAccount()) {
            return new JsonResponse(['code' => 'ACCESS_EXPIRED', 'message' => 'Este paso ya se usó o venció. Vuelve al ticket y ábrelo otra vez.'], 410);
        }
        $this->signedIn->open($request->session(), $person, visit: $entered['visit']);

        return new JsonResponse(['data' => $this->present($request, $person)]);
    }

    /** Antes de mostrar el formulario: ¿el enlace todavía sirve?, ¿de quién es? */
    public function checkLink(Request $request): JsonResponse
    {
        [$person] = $this->fromLink($request);

        return $person === null ? self::expired() : self::refusal($person) ?? new JsonResponse(['data' => self::welcome($person)]);
    }

    /** Elige la contraseña con un enlace o, sin él, con la clave temporal que se escribió al ingresar. */
    public function choosePassword(Request $request): JsonResponse
    {
        [$person, $tokenId] = $request->has('link') ? $this->fromLink($request) : $this->fromKey($request);

        if ($person === null || $tokenId === null) {
            return self::expired();
        }

        if (($refusal = self::refusal($person)) !== null) {
            return $refusal;
        }

        $this->validatePassword($request, $person);

        if (! $this->access->choosePassword($person, $tokenId, $request->string('password')->value())) {
            return self::expired();
        }

        return $this->proceed($request, $this->people->byId($person->id) ?? $person);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $person = Authenticate::person($request);
        $limits = ["change-password:{$person->id}" => [6, 300]];
        self::stopIfLimited($limits, 'current');

        if (! Passwords::matches($request->string('current')->value(), $person->passwordHash)) {
            RateLimiter::hit(array_key_first($limits), 300);

            throw ValidationException::withMessages(['current' => 'La contraseña actual no es correcta.']);
        }

        $this->validatePassword($request, $person);
        $this->access->changePassword($person, $request->string('password')->value());

        // Cierra las demás sesiones y conserva esta
        return $this->enter($request, $this->people->byId($person->id) ?? $person);
    }

    /** La contraseña ya está bien. Un administrador todavía no entra: falta el código de su teléfono. */
    private function proceed(Request $request, Person $person): JsonResponse
    {
        return $person->needsPhone()
            ? new JsonResponse(['data' => ['second_step' => true, 'setup' => $this->secondStep->begin($request->session(), $person)]])
            : $this->enter($request, $person);
    }

    /** «ma…@colegio.edu.pe»: lo justo para reconocer de quién hablan. */
    private static function hinted(string $identifier): string
    {
        $at = mb_strrpos($identifier, '@');

        return mb_substr($identifier, 0, 2).'…'.($at === false ? '' : mb_substr($identifier, $at, 60));
    }

    private static function startOver(string $message): JsonResponse
    {
        return new JsonResponse(['code' => 'LOGIN_EXPIRED', 'message' => $message], 409);
    }

    public function enter(Request $request, Person $person, ?string $door = null, ?Person $guardian = null, ?string $device = null): JsonResponse
    {
        $this->signedIn->open($request->session(), $person, $door, $guardian, device: $device);
        $this->context->elevate(fn () => DB::table('users')->where('id', $person->id)->update(['last_login_at' => now()]));
        $this->audit->record('session.started', [$person->id], actor: $person->id);

        return new JsonResponse(['data' => $this->present($request, $person)]);
    }

    /** @return array{Person|null, string|null} */
    private function fromLink(Request $request, ?string $purpose = null): array
    {
        $link = $request->input('link');
        $token = is_string($link) && strlen($link) <= 100 ? $this->tokens->findLink($link) : null;

        return $token === null || ($token->purpose === AccessTokens::ENTRY) !== ($purpose === AccessTokens::ENTRY) ? [null, null] : [$this->people->byId($token->user_id), $token->id];
    }

    /** @return array{Person|null, string|null} */
    private function fromKey(Request $request): array
    {
        /** @var array{tenant: string, token: string}|null $pending */
        $pending = $request->session()->get(self::PENDING);
        $token = $pending !== null && $pending['tenant'] === $this->context->tenantId() ? $this->tokens->findById($pending['token']) : null;

        return $token === null ? [null, null] : [$this->people->byId($token->user_id), $token->id];
    }

    private function validatePassword(Request $request, Person $person): void
    {
        $min = $person->minPasswordLength();
        $request->validate(['password' => ['required', 'string', "min:$min", 'max:255']], ['password.*' => "Usa $min letras o números como mínimo."]);
        if (WeakPassword::is($request->string('password')->value(), $this->people->known($person))) {
            throw ValidationException::withMessages(['password' => 'Esa contraseña es muy fácil de adivinar. Elige otra.']);
        }
    }

    /** La puerta que abre este equipo, si es de esta institución. La cookie va cifrada: nadie puede inventar otra. */
    private function deviceDoor(Request $request): ?string
    {
        $cookie = $request->cookie(self::DEVICE);
        [$tenant, $door] = [...explode('|', is_string($cookie) ? $cookie : ''), ''];

        return $tenant === $this->context->tenantId() && Str::isUuid($door) ? $door : null;
    }

    /** Solo se dice a quien ya demostró que la cuenta es suya. */
    private static function refusal(Person $person): ?JsonResponse
    {
        return match (true) {
            $person->isSuspended() => new JsonResponse(['code' => 'ACCOUNT_SUSPENDED', 'message' => 'Tu cuenta está suspendida. Consulta con tu institución.'], 403),
            $person->needsAuthorization => new JsonResponse(['code' => 'NEEDS_AUTHORIZATION', 'message' => 'Falta la autorización de tu madre, padre o tutor. Tu institución tiene que registrarla.'], 403),
            default => null,
        };
    }

    private static function expired(): JsonResponse
    {
        return new JsonResponse(['code' => 'ACCESS_EXPIRED', 'message' => 'Este enlace ya se usó o venció. Pide uno nuevo.'], 410);
    }

    /** @param array<string, array{int, int}> $limits */
    private static function count(array $limits, string $field): void
    {
        self::stopIfLimited($limits, $field);
        foreach ($limits as $key => [$attempts, $seconds]) {
            if (RateLimiter::hit($key, $seconds) > $attempts) {
                self::stopIfLimited([$key => [0, 0]], $field);
            }
        }
    }

    /** @param array<string, array{int, int}> $limits */
    private static function stopIfLimited(array $limits, string $field): void
    {
        foreach ($limits as $key => [$attempts]) {
            if (RateLimiter::tooManyAttempts($key, $attempts)) {
                $minutes = max(1, (int) ceil(RateLimiter::availableIn($key) / 60));

                throw ValidationException::withMessages([$field => "Demasiados intentos. Prueba de nuevo en $minutes min."])->status(429);
            }
        }
    }

    /** @return array{first_name: string, min_password: int} */
    private static function welcome(Person $person): array
    {
        return ['first_name' => $person->firstName, 'min_password' => $person->minPasswordLength()];
    }

    /** @return array{id: string, first_name: string, last_name: string, email: string|null, visit: array{until: string|null}|null} */
    private function describe(Person $person, ?string $visit): array
    {
        return $visit === null
            ? ['id' => $person->id, 'first_name' => $person->firstName, 'last_name' => $person->lastName, 'email' => $person->email, 'visit' => null]
            : ['id' => $person->id, 'first_name' => $this->visits->who($visit), 'last_name' => '', 'email' => null, 'visit' => ['until' => $this->visits->until($visit)]];
    }

    /** @return array<string, mixed> */
    private function present(Request $request, Person $person): array
    {
        $drawing = $this->signedIn->drawing($request->session());
        $entrance = SignedInPerson::entrance($request->session());
        $visit = SignedInPerson::visit($request->session());

        return [
            // Quien mira para ayudar no es esa persona: se usa su menú, no su nombre
            ...$this->describe($person, $visit),
            // Los niños ven otra pantalla. Quien toca su dibujo siempre es uno
            'child' => $entrance !== null || ($person->role === Role::Student && ! $person->hasSeveralRoles() && $this->classrooms->isChild($person->id)),
            'drawing' => $drawing, 'entrance' => $entrance,
            'role' => $person->role->value, 'min_password' => $person->minPasswordLength(),
            'guest' => SignedInPerson::asGuest($request->session()),
            'moodle' => SignedInPerson::fromMoodle($request->session()),
            'role_name' => $person->roleName, 'permissions' => $person->permissions,
            // Solo quien tiene dos los recibe: los demás no ven ninguna diferencia
            ...($person->hasSeveralRoles() ? ['roles' => array_map(fn (array $r): array => ['role' => $r['role']->value, 'name' => $r['name'], 'permissions' => $r['permissions']], $person->roles)] : []),
        ];
    }
}
