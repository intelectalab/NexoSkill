<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los invitados de una cuenta de docente. De cada uno se guarda un apodo y nada más: ni correo, ni documento, ni fecha de nacimiento.
 * Vuelven con una marca que queda en su equipo o con un código que les da su docente.
 */
final readonly class GuestBook
{
    public const int CODE_HOURS = 24;

    /** Sin letras ni números que se confundan al copiarlos de la pizarra. */
    private const string LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    public function __construct(private TenantContext $context) {}

    /** @return (stdClass&object{id: string, course_id: string, closes_at: string, max_guests: int, created_by: string})|null solo si está abierto */
    public function link(string $token): ?stdClass
    {
        /** @var (stdClass&object{id: string, course_id: string, closes_at: string, max_guests: int, created_by: string})|null */
        return $this->context->elevate(fn (): ?object => DB::table('guest_links')->where('token_hash', self::hash('link', $token))->where('closes_at', '>', now())->first(['id', 'course_id', 'closes_at', 'max_guests', 'created_by']));
    }

    public function isOpen(string $linkId): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('guest_links')->where('id', $linkId)->where('closes_at', '>', now())->exists());
    }

    /**
     * @return array{id: string, mark: string} quién es y la marca que queda en su equipo
     *
     * @throws ValidationException
     */
    public function add(stdClass $link, string $nickname): array
    {
        $id = (string) Str::uuid7();
        $mark = Str::random(48);
        try {
            $this->context->elevate(fn () => DB::transaction(function () use ($link, $nickname, $id, $mark): void {
                // Un salón entero entra a la vez: con el enlace bloqueado, nadie pasa del tope
                DB::table('guest_links')->where('id', $link->id)->lockForUpdate()->value('id');
                if (DB::table('guests')->where('link_id', $link->id)->count() >= $link->max_guests) {
                    throw ValidationException::withMessages(['nickname' => 'Ya entraron todos los que caben. Avisa a tu docente.']);
                }
                $tenant = $this->context->tenantId();
                DB::table('users')->insert(['id' => $id, 'tenant_id' => $tenant, 'first_name' => $nickname, 'last_name' => '', 'email' => null, 'status' => 'ACTIVE']);
                DB::table('guests')->insert(['tenant_id' => $tenant, 'user_id' => $id, 'link_id' => $link->id, 'nickname' => $nickname, 'session_hash' => self::hash('mark', $mark)]);
                DB::table('user_roles')->insert(['tenant_id' => $tenant, 'user_id' => $id, 'role_id' => DB::table('roles')->where('base_role', 'STUDENT')->where('is_system', true)->value('id')]);
            }));
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['nickname' => 'Ese apodo ya lo usa alguien. Elige otro o, si eres tú, pide tu código a tu docente.']);
        }

        return ['id' => $id, 'mark' => $mark];
    }

    /** Quién usa ese equipo, si su enlace sigue abierto. @return (stdClass&object{user_id: string, link_id: string, nickname: string})|null */
    public function byMark(string $mark): ?stdClass
    {
        return $this->guest('g.session_hash', self::hash('mark', $mark));
    }

    /** Entra en otro equipo con el código de su docente. El código sirve una vez y el equipo anterior deja de recordarlo. */
    public function byCode(stdClass $link, string $code): ?stdClass
    {
        $guest = $this->guest('g.code_hash', self::codeHash($link->id, $code));
        if ($guest === null || $guest->link_id !== $link->id) {
            return null;
        }
        $mark = Str::random(48);
        $used = $this->context->elevate(fn (): int => DB::table('guests')->where('user_id', $guest->user_id)->where('code_hash', self::codeHash($link->id, $code))->where('code_expires_at', '>', now())
            ->update(['session_hash' => self::hash('mark', $mark), 'code_hash' => null, 'code_expires_at' => null]));
        $guest->mark = $mark;

        return $used === 1 ? $guest : null;
    }

    /** Un código nuevo para alguien de ese enlace. El anterior deja de servir. */
    public function newCode(string $linkId, string $guestId): ?string
    {
        $code = '';
        for ($i = 0; $i < 8; $i++) {
            $code .= self::LETTERS[random_int(0, strlen(self::LETTERS) - 1)];
        }
        $found = DB::table('guests')->where('link_id', $linkId)->where('user_id', $guestId)->update(['code_hash' => self::codeHash($linkId, $code), 'code_expires_at' => now()->addHours(self::CODE_HOURS)]);

        return $found === 1 ? substr($code, 0, 4).'-'.substr($code, 4) : null;
    }

    public static function linkHash(string $token): string
    {
        return self::hash('link', $token);
    }

    private function guest(string $column, string $hash): ?stdClass
    {
        /** @var stdClass|null */
        return $this->context->elevate(fn (): ?object => DB::table('guests as g')->join('guest_links as l', 'l.id', '=', 'g.link_id')->where($column, $hash)->where('l.closes_at', '>', now())->first(['g.user_id', 'g.link_id', 'g.nickname', 'l.closes_at']));
    }

    private static function codeHash(string $linkId, string $code): string
    {
        return self::hash('code', $linkId.'|'.preg_replace('/[^A-Z0-9]/', '', mb_strtoupper($code)));
    }

    private static function hash(string $what, string $text): string
    {
        return hash('sha256', "guest-$what|$text");
    }
}
