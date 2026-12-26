<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Infrastructure\GuestBook;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Entrar con un apodo por el enlace que repartió un docente. */
final readonly class GuestController
{
    /** Lo que recuerda a un invitado en su equipo. Va cifrada y no sirve cuando el enlace se cierra. */
    public const string MARK = 'nexo_invitado';

    public function __construct(private GuestBook $book, private PersonFinder $people, private SignedInPerson $signedIn, private TenantContext $context, private CourseDirectory $courses, private CourseSeats $seats) {}

    /** Antes de pedir el apodo: a qué curso entra y quién lo dicta. Si este equipo ya entró, con qué apodo. */
    public function look(Request $request): JsonResponse
    {
        $link = $this->link($request);
        if ($link === null) {
            return self::closed();
        }
        $known = $this->known($request);

        return new JsonResponse(['data' => [
            'course' => $this->context->elevate(fn (): string => (string) ($this->courses->published($link->course_id)['course']['title'] ?? '')),
            'teacher' => $this->context->elevate(fn (): string => trim((string) DB::table('users')->where('id', $link->created_by)->selectRaw("first_name || ' ' || last_name as name")->value('name'))),
            'nickname' => $known !== null && $known->link_id === $link->id ? $known->nickname : null,
        ]]);
    }

    public function enter(Request $request): JsonResponse
    {
        $request->merge(['nickname' => $request->string('nickname')->squish()->value()]);
        $request->validate(['nickname' => ['required', 'string', 'min:2', 'max:30', "regex:/^[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} _.'-]*$/uD", 'not_regex:/[0-9]{6,}/']],
            ['nickname.not_regex' => 'No escribas tu documento ni tu teléfono. Basta un apodo.', 'nickname.*' => 'Escribe un apodo de 2 a 30 letras o números. Sin tu correo.']);
        $link = $this->link($request);
        if ($link === null) {
            return self::closed();
        }
        $problem = $this->context->elevate(fn (): ?string => $this->seats->closed([$link->course_id])[$link->course_id] ?? null);
        if ($problem !== null) {
            throw ValidationException::withMessages(['nickname' => $problem]);
        }
        $guest = $this->context->elevate(fn (): array => DB::transaction(function () use ($link, $request): array {
            $guest = $this->book->add($link, $request->string('nickname')->value());
            $this->seats->enroll($link->course_id, [$guest['id']], 'guest');

            return $guest;
        }));

        return $this->open($request, $guest['id'], $link->id, $guest['mark'], $link->closes_at);
    }

    /** En el mismo equipo, sin escribir nada. */
    public function back(Request $request): JsonResponse
    {
        $known = $this->known($request);

        return $known === null ? self::closed() : $this->open($request, $known->user_id, $known->link_id);
    }

    public function enterWithCode(Request $request): JsonResponse
    {
        $request->validate(['code' => ['required', 'string', 'max:20']], ['code.*' => 'Escribe el código que te dio tu docente.']);
        $link = $this->link($request);
        if ($link === null) {
            return self::closed();
        }
        $guest = $this->book->byCode($link, $request->string('code')->value());
        if ($guest === null) {
            throw ValidationException::withMessages(['code' => 'Ese código no sirve o ya se usó. Pide otro a tu docente.']);
        }

        return $this->open($request, $guest->user_id, $guest->link_id, $guest->mark, $link->closes_at);
    }

    private function open(Request $request, string $userId, string $linkId, ?string $mark = null, ?string $until = null): JsonResponse
    {
        $person = $this->people->byId($userId);
        if ($person === null || ! $person->canUseAccount()) {
            return self::closed();
        }
        $this->signedIn->open($request->session(), $person, guestOf: $linkId);
        $response = new JsonResponse(['data' => ['course_id' => $this->context->elevate(fn (): mixed => DB::table('guest_links')->where('id', $linkId)->value('course_id'))]]);

        return $mark === null || $until === null ? $response
            : $response->withCookie(cookie(self::MARK, "{$this->context->tenantId()}|$mark", max(1, (int) ceil(now()->diffInMinutes($until))), config()->string('session.path'), null, null, true, false, 'lax'));
    }

    private function known(Request $request): ?stdClass
    {
        $cookie = $request->cookie(self::MARK);
        [$tenant, $mark] = [...explode('|', is_string($cookie) ? $cookie : ''), ''];

        return $tenant === $this->context->tenantId() && $mark !== '' ? $this->book->byMark($mark) : null;
    }

    private function link(Request $request): ?stdClass
    {
        $request->validate(['link' => ['required', 'string', 'max:100']], ['link.*' => 'Ese enlace no sirve.']);
        // Un salón entero entra por la misma red: el límite es para quien prueba enlaces o códigos
        $key = 'guest:'.$this->context->tenantId()."|{$request->ip()}";
        if (RateLimiter::hit($key, 600) > 600) {
            throw ValidationException::withMessages(['nickname' => 'Demasiados intentos. Prueba de nuevo en unos minutos.', 'code' => 'Demasiados intentos. Prueba de nuevo en unos minutos.'])->status(429);
        }

        return $this->book->link($request->string('link')->value());
    }

    private static function closed(): JsonResponse
    {
        return new JsonResponse(['code' => 'GUEST_CLOSED', 'message' => 'Este enlace ya se cerró. Pide a tu docente que comparta otro.'], 410);
    }
}
