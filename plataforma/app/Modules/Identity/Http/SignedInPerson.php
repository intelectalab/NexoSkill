<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Modules\Identity\Infrastructure\GuestBook;
use App\Modules\Identity\Infrastructure\KidDevices;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Modules\Identity\Infrastructure\SupportVisits;
use App\Modules\Lti\Application\Contracts\MoodleDoor;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\DB;

/** Quién tiene la sesión abierta. */
final readonly class SignedInPerson
{
    public const string KEY = 'person';

    public function __construct(private PersonFinder $people, private ClassroomDoors $doors, private GuestBook $guests, private SupportVisits $visits, private TenantContext $context, private MoodleDoor $moodle, private KidDevices $devices) {}

    /**
     * @param  string|null  $door  la puerta por la que entró un niño, si tocó su dibujo
     * @param  Person|null  $guardian  quien le abrió su espacio en casa
     * @param  string|null  $guestOf  el enlace por el que entró un invitado, con su apodo
     * @param  string|null  $moodle  el Moodle desde el que llegó un alumno, sin nombre ni contraseña
     * @param  string|null  $device  el equipo de su casa que lo recuerda
     * @param  string|null  $visit  la visita de soporte: alguien de NexoSkill mira con los permisos de esta persona
     */
    public function open(Session $session, Person $person, ?string $door = null, ?Person $guardian = null, ?string $guestOf = null, ?string $visit = null, ?string $moodle = null, ?string $device = null): void
    {
        $session->invalidate();
        $session->regenerateToken();
        $session->put(self::KEY, ['tenant' => $this->context->tenantId(), 'id' => $person->id, 'stamp' => $person->sessionStamp, 'door' => $door,
            'guardian' => $guardian?->id, 'guardian_stamp' => $guardian?->sessionStamp, 'guest' => $guestOf, 'visit' => $visit, 'moodle' => $moodle, 'device' => $device]);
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

        $allowed = match (true) {
            isset($saved['door']) => $person?->canEnterByDrawing() && $this->doors->drawingOf($saved['door'], $person->id) !== null,
            isset($saved['guardian']) => $person?->canEnterByDrawing() && $this->stillGuardian($saved),
            // Al olvidar el equipo, sale
            isset($saved['device']) => $person?->canEnterByDrawing() && $this->devices->childOf($saved['device']) === $person->id,
            // Al cerrarse el enlace, sale
            isset($saved['guest']) => $person?->canUseAccount() && $this->guests->isOpen($saved['guest']),
            // Al cortarse la conexión con ese Moodle, sale
            isset($saved['moodle']) => $person?->canUseAccount() && $this->moodle->isOpen($saved['moodle']),
            // La cortaron o se cumplieron los 60 minutos: sale
            isset($saved['visit']) => $person?->canUseAccount() && $this->visits->until($saved['visit']) !== null,
            default => $person?->canUseAccount(),
        };

        return $person !== null && $allowed && hash_equals($person->sessionStamp, $saved['stamp']) ? self::acting($person, $saved) : null;
    }

    /**
     * Con cuál de sus roles actúa. Si le quitaron el que estaba usando, sigue con el que le queda. Quien entró sin su contraseña
     * no llega a sus otros roles: un dibujo, un enlace o Moodle abren solo lo de alumno.
     *
     * @param  array{view?: string|null, door?: string|null, guardian?: string|null, device?: string|null, guest?: string|null, moodle?: string|null, visit?: string|null}  $saved
     */
    private static function acting(Person $person, array $saved): Person
    {
        return match (true) {
            isset($saved['door']) || isset($saved['guardian']) || isset($saved['device']) || isset($saved['guest']) || isset($saved['moodle']) => ($person->as(Role::Student) ?? $person)->alone(),
            isset($saved['visit']) => $person->alone(),
            default => $person->as(Role::tryFrom($saved['view'] ?? '') ?? $person->role) ?? $person,
        };
    }

    /** Pasa a otro de sus roles sin volver a entrar. Null si no lo tiene o si esta sesión no puede cambiar. */
    public function turn(Session $session, Role $role): ?Person
    {
        $person = $this->get($session)?->as($role);
        if ($person !== null) {
            $session->put(self::KEY, [...self::saved($session) ?? [], 'view' => $role->value]);
        }

        return $person;
    }

    /** Entró sin contraseña propia: tocando su dibujo o desde la cuenta de su familia. */
    public static function asChild(Session $session): bool
    {
        return self::entrance($session) !== null;
    }

    /** @return 'DOOR'|'HOME'|null */
    public static function entrance(Session $session): ?string
    {
        $saved = self::saved($session);

        return isset($saved['door']) ? 'DOOR' : (isset($saved['guardian']) || isset($saved['device']) ? 'HOME' : null);
    }

    /** Entró con un apodo, por el enlace de un docente. */
    public static function asGuest(Session $session): bool
    {
        return isset(self::saved($session)['guest']);
    }

    /** Llegó desde un curso de Moodle. */
    public static function fromMoodle(Session $session): bool
    {
        return isset(self::saved($session)['moodle']);
    }

    /** La visita de soporte por la que se está mirando el aula. */
    public static function visit(Session $session): ?string
    {
        return self::saved($session)['visit'] ?? null;
    }

    /** El dibujo de quien entró como niño. */
    public function drawing(Session $session): ?string
    {
        $saved = self::saved($session);

        return match (true) {
            isset($saved['door']) => $this->doors->drawingOf($saved['door'], $saved['id']),
            isset($saved['guardian']) || isset($saved['device']) => $this->doors->anyDrawingOf($saved['id']),
            default => null,
        };
    }

    /** @param array{id: string, guardian?: string|null, guardian_stamp?: string|null} $saved */
    private function stillGuardian(array $saved): bool
    {
        $guardian = $this->people->byId($saved['guardian'] ?? '');

        return $guardian !== null && $guardian->canUseAccount() && hash_equals($guardian->sessionStamp, $saved['guardian_stamp'] ?? '')
            && $this->context->elevate(fn (): bool => DB::table('guardian_links')->where('guardian_user_id', $guardian->id)->where('student_user_id', $saved['id'])->whereNotNull('verified_at')->exists());
    }

    /** @return array{tenant: string, id: string, stamp: string, door?: string|null, guardian?: string|null, guardian_stamp?: string|null, guest?: string|null, visit?: string|null, moodle?: string|null, device?: string|null, view?: string|null}|null */
    private static function saved(Session $session): ?array
    {
        /** @var array{tenant: string, id: string, stamp: string, door?: string|null, guardian?: string|null, guardian_stamp?: string|null, guest?: string|null, visit?: string|null, moodle?: string|null, device?: string|null, view?: string|null}|null */
        return $session->get(self::KEY);
    }
}
