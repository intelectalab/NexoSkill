<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Modules\Identity\Infrastructure\KidDevices;
use App\Modules\Identity\Infrastructure\PersonFinder;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** El equipo de la casa: se abre una vez con un enlace y desde entonces saluda al niño por su nombre. */
final readonly class KidDeviceController
{
    /** Su contenido va cifrado: nadie lo escribe a mano. */
    private const string COOKIE = 'nexo_casa';

    public function __construct(private KidDevices $devices, private ClassroomDoors $doors, private PersonFinder $people, private TenantContext $context) {}

    /** A quién recuerda este equipo. */
    public function show(Request $request): JsonResponse
    {
        $child = $this->child($this->device($request));

        return new JsonResponse(['data' => $child === null ? null : $this->greet($child)]);
    }

    /** Abre el enlace que mandó la maestra. */
    public function store(Request $request): JsonResponse
    {
        $request->validate(['link' => ['required', 'string', 'max:100']]);
        $device = $this->devices->allows('REMEMBERED') ? $this->devices->open($request->string('link')->value()) : null;
        $child = $this->child($device);
        if ($device === null || $child === null) {
            return new JsonResponse(['code' => 'DEVICE_EXPIRED', 'message' => 'Este enlace ya se usó o venció. Pide otro a su maestra.'], 410);
        }
        // Quien estuviera dentro en este equipo sale
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $cookie = cookie(self::COOKIE, "{$this->context->tenantId()}|$device", KidDevices::DAYS * 1440, config()->string('session.path'), null, null, true, false, 'lax');

        return (new JsonResponse(['data' => $this->greet($child)]))->withCookie($cookie);
    }

    /** El niño toca «Entrar». */
    public function enter(Request $request, SessionController $session): JsonResponse
    {
        $device = $this->device($request);
        $child = $this->child($device);
        if ($device === null || $child === null) {
            return new JsonResponse(['code' => 'DEVICE_EXPIRED', 'message' => 'Este equipo ya no te recuerda. Pide ayuda a tu familia.'], 410);
        }
        $this->devices->used($device);

        return $session->enter($request, $child, device: $device);
    }

    /** «Este equipo no es de…». */
    public function destroy(Request $request): JsonResponse
    {
        $device = $this->device($request);
        $child = $device === null ? null : $this->devices->childOf($device);
        if ($child !== null) {
            $this->devices->forget($child, $device);
        }

        return (new JsonResponse(null, 204))->withCookie(cookie()->forget(self::COOKIE, config()->string('session.path')));
    }

    /** Lo que ve su familia: si puede abrir su espacio aquí y qué equipos lo recuerdan. */
    public function ofChild(string $student, Guardianship $family): JsonResponse
    {
        $child = $family->child($student)['id'];

        return new JsonResponse(['data' => ['home' => $this->devices->allows('FAMILY'), 'devices' => $this->devices->allows('REMEMBERED') ? $this->devices->of($child) : []]]);
    }

    public function forget(string $student, string $device, Guardianship $family): JsonResponse
    {
        $this->devices->forget($family->child($student)['id'], $device);

        return $this->ofChild($student, $family);
    }

    private function child(?string $device): ?Person
    {
        $id = $device === null ? null : $this->devices->childOf($device);
        $child = $id === null ? null : $this->people->byId($id);

        return $child?->canEnterByDrawing() ? $child : null;
    }

    /** @return array{name: string, drawing: string|null} */
    private function greet(Person $child): array
    {
        return ['name' => $child->firstName, 'drawing' => $this->doors->anyDrawingOf($child->id)];
    }

    private function device(Request $request): ?string
    {
        $cookie = $request->cookie(self::COOKIE);
        [$tenant, $device] = [...explode('|', is_string($cookie) ? $cookie : '', 2), ''];

        return $tenant === $this->context->tenantId() && $device !== '' ? $device : null;
    }
}
