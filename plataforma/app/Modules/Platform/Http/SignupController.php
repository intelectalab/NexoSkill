<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Application\PrepareSignup;
use App\Modules\Platform\Domain\InstitutionAddress;
use App\Modules\Platform\Domain\ThrowawayMail;
use App\Modules\Platform\Infrastructure\LandingStore;
use App\Modules\Platform\Infrastructure\Signups;
use App\Shared\Leads\LeadWork;
use App\Shared\Tenancy\Level;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Registrarse desde el sitio de ventas: la cuenta personal de un docente o la prueba de una institución.
 * Está abierto cuando el equipo lo activa en su página y ya hay términos y política de privacidad.
 */
final readonly class SignupController
{
    /** A los más pequeños los registra su institución: entran con dibujos. */
    private const array TEACHER_LEVELS = ['PRIMARY', 'SCHOOL', 'HIGHER', 'ACADEMY', 'CENTER', 'COMPANY'];

    public function __construct(private Signups $signups, private LandingStore $landing) {}

    public function ask(Request $request): JsonResponse
    {
        $teacher = $request->input('kind') === 'TEACHER';
        $terms = $this->open($teacher ? 'teachers' : 'trial');
        $request->merge(['email' => mb_strtolower($request->string('email')->trim()->value()), 'slug' => mb_strtolower($request->string('slug')->trim()->value())]);
        $name = ['required', 'string', 'max:80', "regex:/^[\\p{L}\\p{M}' .-]+$/uD"];
        $request->validate([
            'kind' => ['required', Rule::in(['TEACHER', 'INSTITUTION'])], 'first_name' => $name, 'last_name' => $name,
            'email' => ['required', 'string', 'email', 'max:254', 'not_regex:/[\x00-\x1F\x7F]/'], 'accept' => ['accepted'],
            ...($teacher ? ['level' => ['required', Rule::in(self::TEACHER_LEVELS)], 'teaches' => ['required', 'string', 'max:120']] : [
                'level' => ['required', Rule::enum(Level::class)], 'name' => ['required', 'string', 'max:150'],
                'slug' => ['required', 'regex:'.InstitutionAddress::PATTERN],
            ]),
        ], [
            'first_name.*' => 'Escribe tus nombres, solo con letras.', 'last_name.*' => 'Escribe tus apellidos, solo con letras.', 'email.*' => 'Escribe un correo válido.',
            'accept.*' => 'Para abrir tu cuenta tienes que aceptar los términos y la política de privacidad.', 'level.*' => $teacher ? 'Elige el nivel en que enseñas.' : 'Elige un tipo de institución.',
            'teaches.*' => 'Escribe qué enseñas, en hasta 120 letras.', 'name.*' => 'Escribe el nombre de tu institución, en hasta 150 letras.',
            'slug.*' => 'Usa de 3 a 63 letras sin tilde, números o guiones. No puede empezar ni terminar con guion.',
        ]);
        $email = $request->string('email')->value();
        if (ThrowawayMail::is($email)) {
            throw ValidationException::withMessages(['email' => 'Usa un correo que conserves: ahí te llega el enlace y con él recuperas tu cuenta.']);
        }
        if (! $teacher && $this->signups->taken($request->string('slug')->value())) {
            throw ValidationException::withMessages(['slug' => 'Esa dirección ya está en uso. Elige otra.']);
        }
        foreach (['signup:'.hash('sha256', $email) => 3, "signup-net:{$request->ip()}" => 10] as $key => $most) {
            if (RateLimiter::hit($key, 3600) > $most) {
                throw ValidationException::withMessages(['email' => 'Ya se hicieron varios pedidos. Revisa tu correo, también en no deseados, o vuelve a intentar en una hora.'])->status(429);
            }
        }
        $data = [];
        foreach (['first_name', 'last_name', 'level', ...($teacher ? ['teaches'] : ['name', 'slug'])] as $field) {
            $data[$field] = $request->string($field)->squish()->value();
        }
        // La campaña espera con el pedido: el aula se crea al confirmar el correo
        $data += $teacher ? [] : LeadWork::utm($request);
        PrepareSignup::dispatch($teacher ? 'TEACHER' : 'INSTITUTION', $email, $data, $terms);

        return new JsonResponse(null, 202);
    }

    /** Lo que muestra la página donde se elige la contraseña. */
    public function check(Request $request): JsonResponse
    {
        $signup = $this->signups->find($this->link($request));
        if ($signup === null || ($signup->tenant_id !== null && ! $this->signups->isEmpty($signup->tenant_id))) {
            return self::expired();
        }
        $data = json_decode($signup->data_json, true, flags: JSON_THROW_ON_ERROR);

        return new JsonResponse(['data' => ['kind' => $signup->kind, 'first_name' => $data['first_name'], 'institution' => $data['name'] ?? null, 'slug' => $data['slug'] ?? null, 'min_password' => 10]]);
    }

    public function confirm(Request $request): JsonResponse
    {
        $link = $this->link($request);
        $request->validate(['password' => ['required', 'string', 'max:255'], 'slug' => ['nullable', 'string', 'regex:'.InstitutionAddress::PATTERN]],
            ['password.*' => 'Escribe tu contraseña.', 'slug.*' => 'Usa de 3 a 63 letras sin tilde, números o guiones. No puede empezar ni terminar con guion.']);
        $url = $this->signups->confirm($link, $request->string('password')->value(), $request->string('slug')->value() ?: null);

        return $url === null ? self::expired() : new JsonResponse(['data' => ['url' => $url]], 201);
    }

    private function link(Request $request): string
    {
        $request->validate(['link' => ['required', 'string', 'max:100']], ['link.*' => 'Ese enlace no sirve.']);

        return $request->string('link')->value();
    }

    /** @return string la versión de los términos que acepta quien se registra: la del día en que se cambiaron */
    private function open(string $what): string
    {
        $page = $this->landing->content();
        abort_unless(in_array($what, $page['ready'], true) && $page['terms'] !== null && $page['privacy'] !== null, 404);

        return substr(hash('sha256', $page['terms'].'|'.$page['privacy']), 0, 20);
    }

    private static function expired(): JsonResponse
    {
        return new JsonResponse(['code' => 'SIGNUP_EXPIRED', 'message' => 'Este enlace ya se usó o venció. Si ya elegiste tu contraseña, entra a tu aula; si no, vuelve a registrarte.'], 410);
    }
}
