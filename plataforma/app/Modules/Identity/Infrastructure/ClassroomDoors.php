<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El ingreso con dibujos. Quien enseña lo abre para su sección: sale un código que dura unos minutos y autoriza
 * equipos, y cada equipo sirve hasta que termina el día o hasta que lo cierra. Los niños no usan contraseña.
 */
final readonly class ClassroomDoors
{
    public const int CODE_MINUTES = 10;

    /** Los primeros que se reparten: fáciles de distinguir. Después de estos los elige quien enseña. */
    private const array DRAWINGS = ['dog', 'cat', 'rabbit', 'bear', 'cow', 'pig', 'llama', 'frog', 'chick', 'fish', 'butterfly', 'turtle', 'bee', 'snail',
        'sun', 'moon', 'star', 'flower', 'tree', 'apple', 'banana', 'strawberry', 'carrot', 'grapes', 'ball', 'balloon', 'car', 'bus', 'house', 'heart',
        'cloud', 'rainbow', 'umbrella', 'hat', 'gift', 'key', 'clock', 'book', 'backpack', 'corn', 'orange', 'bird', 'leaf', 'mountain', 'milk', 'egg', 'bread', 'pencil'];

    /** Con los que se arman los dibujos secretos: seis muy distintos, para que un niño los recuerde. */
    public const array SECRETS = ['sun', 'fish', 'flower', 'house', 'moon', 'apple'];

    /** Las formas de entrar que sirven en un equipo del aula. */
    private const array IN_ROOM = ['FACES', 'CARD', 'SECRET'];

    public function __construct(private TenantContext $context, private KidDevices $devices) {}

    /**
     * Las que están abiertas ahora.
     *
     * @return array<string, array{closes_at: string, devices: int}> por sección
     */
    public function open(): array
    {
        return $this->context->elevate(fn (): array => DB::table('classroom_doors')->where('closes_at', '>', now())->get(['group_id', 'closes_at', 'devices'])
            ->mapWithKeys(fn (stdClass $d): array => [$d->group_id => ['closes_at' => now()->parse($d->closes_at)->toIso8601String(), 'devices' => $d->devices]])->all());
    }

    /**
     * Los niños de una sección, con su dibujo. A quien le falta uno se le da el primero libre.
     *
     * @return list<array{id: string, name: string, drawing: string|null, problem: 'AUTHORIZATION'|'SUSPENDED'|null, secret: array{string, string}|null, devices: int}>
     */
    public function children(string $groupId): array
    {
        return $this->context->elevate(function () use ($groupId): array {
            $children = $this->members($groupId);
            if ($children->contains(fn (stdClass $c): bool => $c->drawing === null || $c->secret_one === null)) {
                $children = DB::transaction(function () use ($groupId): Collection {
                    // Dos personas miran a la vez: la segunda espera y ya los encuentra repartidos
                    DB::table('groups')->where('id', $groupId)->lockForUpdate()->value('id');
                    $children = $this->members($groupId);
                    $free = array_diff(self::DRAWINGS, $children->pluck('drawing')->all());
                    foreach ($children->whereNull('drawing') as $child) {
                        $child->drawing = array_shift($free);
                        DB::table('group_members')->where('group_id', $groupId)->where('user_id', $child->id)->update(['drawing' => $child->drawing]);
                    }

                    foreach ($children->whereNull('secret_one') as $child) {
                        [$child->secret_one, $child->secret_two] = $this->giveSecret($groupId, $child->id);
                    }

                    return $children;
                });
            }

            $devices = $this->devices->count(array_values($children->pluck('id')->all()));

            /** @var list<array{id: string, name: string, drawing: string|null, problem: 'AUTHORIZATION'|'SUSPENDED'|null, secret: array{string, string}|null, devices: int}> */
            return array_values($children->map(fn (stdClass $c): array => ['id' => $c->id, 'name' => trim("{$c->first_name} {$c->last_name}"), 'drawing' => $c->drawing, 'problem' => self::problem($c),
                'secret' => $c->secret_one === null ? null : [$c->secret_one, $c->secret_two], 'devices' => $devices[$c->id] ?? 0])->all());
        });
    }

    /** Otros dos dibujos secretos para ese niño. */
    public function newSecret(string $groupId, string $studentId): void
    {
        $this->context->elevate(function () use ($groupId, $studentId): void {
            abort_unless(DB::table('group_members')->where('group_id', $groupId)->where('user_id', $studentId)->exists(), 404);
            $this->giveSecret($groupId, $studentId);
        });
    }

    /** ¿Son los dos de ese niño, y en su orden? */
    public function knowsSecret(string $doorId, string $studentId, string $one, string $two): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('group_members')->where('group_id', $this->door($doorId)->group_id ?? null)->where('user_id', $studentId)->where('secret_one', $one)->where('secret_two', $two)->exists());
    }

    /** @return array{string, string} */
    private function giveSecret(string $groupId, string $studentId): array
    {
        $now = DB::table('group_members')->where('group_id', $groupId)->where('user_id', $studentId)->first(['secret_one', 'secret_two']);
        do {
            [$one, $two] = Arr::shuffle(self::SECRETS);
        } while ($now !== null && $now->secret_one === $one && $now->secret_two === $two);
        DB::table('group_members')->where('group_id', $groupId)->where('user_id', $studentId)->update(['secret_one' => $one, 'secret_two' => $two]);

        return [$one, $two];
    }

    /** Si otro niño ya lo tenía, se lo cambian. */
    public function draw(string $groupId, string $studentId, string $drawing): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($groupId, $studentId, $drawing): void {
            DB::table('groups')->where('id', $groupId)->lockForUpdate()->value('id');
            $rows = DB::table('group_members')->where('group_id', $groupId)->get(['user_id', 'drawing']);
            $mine = $rows->firstWhere('user_id', $studentId) ?? abort(404);
            $other = $rows->firstWhere('drawing', $drawing);
            $set = fn (string $user, ?string $to): int => DB::table('group_members')->where('group_id', $groupId)->where('user_id', $user)->update(['drawing' => $to]);
            $set($studentId, null);
            if ($other !== null && $other->user_id !== $studentId) {
                $set($other->user_id, $mine->drawing);
            }
            $set($studentId, $drawing);
        }));
    }

    /**
     * Un código nuevo. Si ya estaba abierta, los equipos de antes siguen sirviendo y el código anterior no.
     *
     * @return array{code: string, pin: string} pin: seis números, para el equipo que no puede leer el QR
     */
    public function show(string $groupId, string $openedBy): array
    {
        if (array_intersect(self::IN_ROOM, $this->devices->ways()) === []) {
            throw ValidationException::withMessages(['door' => 'Tu institución no tiene activa ninguna forma de entrar en el aula.']);
        }
        if ($this->children($groupId) === []) {
            throw ValidationException::withMessages(['door' => 'Esta sección todavía no tiene alumnos.']);
        }
        $code = Str::random(40);
        $pin = '';

        $this->context->elevate(function () use ($groupId, $openedBy, $code, &$pin): void {
            DB::table('classroom_doors')->where('closes_at', '<=', now())->delete();
            // Dos aulas abiertas a la vez no muestran los mismos números
            do {
                $pin = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
            } while (DB::table('classroom_doors')->where('pin_hash', self::hash($pin))->exists());
            $zone = DB::table('tenant_settings')->value('timezone');
            DB::table('classroom_doors')->upsert([
                'id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'group_id' => $groupId, 'opened_by' => $openedBy,
                'token_hash' => self::hash($code), 'pin_hash' => self::hash($pin), 'token_expires_at' => now()->addMinutes(self::CODE_MINUTES), 'closes_at' => now(is_string($zone) ? $zone : 'America/Lima')->endOfDay()->utc(),
            ], ['tenant_id', 'group_id'], ['token_hash', 'pin_hash', 'token_expires_at']);
        });

        return ['code' => $code, 'pin' => $pin];
    }

    /** Los niños que estaban dentro salen, y los equipos dejan de servir. */
    public function close(string $groupId): void
    {
        $this->context->elevate(fn () => DB::table('classroom_doors')->where('group_id', $groupId)->delete());
    }

    /** Autoriza un equipo. Devuelve qué puerta abre y hasta cuándo, o null si el código no sirve. */
    public function authorize(string $code): ?stdClass
    {
        /** @var stdClass|null */
        return $this->context->elevate(fn (): ?object => DB::selectOne(
            'update classroom_doors set devices = devices + 1 where (token_hash = ? or pin_hash = ?) and token_expires_at > ? and closes_at > ? returning id, closes_at', [self::hash($code), self::hash($code), now(), now()],
        ));
    }

    /**
     * Lo que ve un equipo autorizado: el nombre de la sección, cómo se entra y, si se entra tocando, el nombre de cada
     * niño y su dibujo. Nada más.
     *
     * @return array{name: string, ways: list<string>, children: list<array{name: string, drawing: string}>}|null
     */
    public function faces(string $doorId): ?array
    {
        return $this->context->elevate(function () use ($doorId): ?array {
            $door = $this->door($doorId);
            if ($door === null) {
                return null;
            }
            $children = $this->members($door->group_id)->filter(fn (stdClass $c): bool => $c->drawing !== null && self::problem($c) === null);
            $repeated = $children->countBy('first_name');
            $ways = array_values(array_intersect(self::IN_ROOM, $this->devices->ways()));
            if (array_diff($ways, ['CARD']) === []) {
                return ['name' => $door->name, 'ways' => $ways, 'children' => []];
            }

            return ['name' => $door->name, 'ways' => $ways, 'children' => array_values($children->map(fn (stdClass $c): array => [
                // La inicial, solo si hay dos con el mismo nombre
                'name' => $c->first_name.($repeated[$c->first_name] > 1 ? ' '.mb_substr($c->last_name, 0, 1).'.' : ''), 'drawing' => $c->drawing,
            ])->all())];
        });
    }

    /**
     * Las tarjetas de ingreso de una sección: el código de cada una se arma con la llave del servidor, no se guarda.
     *
     * @return list<array{id: string, name: string, drawing: string|null, code: string}>
     */
    public function cards(string $groupId): array
    {
        $children = $this->children($groupId);
        $numbers = $this->context->elevate(fn (): array => DB::table('group_members')->where('group_id', $groupId)->pluck('card_number', 'user_id')->all());

        return array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['name'], 'drawing' => $c['drawing'], 'code' => $this->card($groupId, $c['id'], (int) ($numbers[$c['id']] ?? 1))], $children);
    }

    /** La tarjeta de ese niño deja de servir: hay que imprimir otra. */
    public function newCard(string $groupId, string $studentId): void
    {
        abort_if($this->context->elevate(fn (): int => DB::table('group_members')->where('group_id', $groupId)->where('user_id', $studentId)->update(['card_number' => DB::raw('card_number % 30000 + 1')])) === 0, 404);
    }

    /** De quién es la tarjeta, si es de la sección de esa puerta y sigue sirviendo. */
    public function childWithCard(string $doorId, string $code): ?string
    {
        $student = substr($code, 0, 36);
        if (! Str::isUuid($student)) {
            return null;
        }

        return $this->context->elevate(function () use ($doorId, $student, $code): ?string {
            $group = $this->door($doorId)->group_id ?? null;
            $number = $group === null ? null : DB::table('group_members')->where('group_id', $group)->where('user_id', $student)->value('card_number');

            return is_int($number) && hash_equals($this->card((string) $group, $student, $number), $code) ? $student : null;
        });
    }

    private function card(string $groupId, string $studentId, int $number): string
    {
        return $studentId.substr(hash_hmac('sha256', "card|{$this->context->tenantId()}|$groupId|$studentId|$number", config()->string('app.key')), 0, 32);
    }

    /** Quién es el del dibujo en esa puerta. */
    public function childWith(string $doorId, string $drawing): ?string
    {
        /** @var string|null */
        return $this->context->elevate(fn (): mixed => DB::table('group_members')->where('group_id', $this->door($doorId)->group_id ?? null)->where('drawing', $drawing)->value('user_id'));
    }

    /** El dibujo con el que entró, o null si la puerta se cerró o ya no está en la sección. */
    public function drawingOf(string $doorId, string $studentId): ?string
    {
        /** @var string|null */
        return $this->context->elevate(fn (): mixed => DB::table('group_members')->where('group_id', $this->door($doorId)->group_id ?? null)->where('user_id', $studentId)->value('drawing'));
    }

    /** Su dibujo en cualquiera de sus secciones, o null si nadie se lo dio todavía. */
    public function anyDrawingOf(string $studentId): ?string
    {
        /** @var string|null */
        return $this->context->elevate(fn (): mixed => DB::table('group_members')->where('user_id', $studentId)->whereNotNull('drawing')->orderBy('group_id')->value('drawing'));
    }

    private function door(string $id): ?stdClass
    {
        /** @var stdClass|null */
        return DB::table('classroom_doors as d')->join('groups as g', 'g.id', '=', 'd.group_id')->where('d.id', $id)->where('d.closes_at', '>', now())->first(['d.group_id', 'g.name']);
    }

    /** @return Collection<int, stdClass> */
    private function members(string $groupId): Collection
    {
        return DB::table('group_members as m')->join('users as u', 'u.id', '=', 'm.user_id')->where('m.group_id', $groupId)->orderBy('u.first_name')->orderBy('u.last_name')->orderBy('u.id')
            ->get(['u.id', 'u.first_name', 'u.last_name', 'u.status', 'm.drawing', 'm.secret_one', 'm.secret_two', DB::raw('app.needs_authorization(u.id) as needs_authorization')]);
    }

    /** @return 'AUTHORIZATION'|'SUSPENDED'|null */
    private static function problem(stdClass $child): ?string
    {
        return match (true) {
            ! in_array($child->status, ['ACTIVE', 'INVITED'], true) => 'SUSPENDED',
            $child->needs_authorization => 'AUTHORIZATION',
            default => null,
        };
    }

    private static function hash(string $code): string
    {
        return hash('sha256', "door|$code");
    }
}
