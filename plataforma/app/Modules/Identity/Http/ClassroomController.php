<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Modules\Identity\Infrastructure\KidDevices;
use App\Shared\Security\Qr;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Quien enseña en kinder prepara y abre el ingreso con dibujos de sus secciones. */
final readonly class ClassroomController
{
    public function __construct(private ChildClassrooms $classrooms, private ClassroomDoors $doors, private KidDevices $devices, private TenantContext $context) {}

    public function index(): JsonResponse
    {
        $open = $this->doors->open();
        $classrooms = $this->classrooms->manageable();

        return new JsonResponse(['data' => array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name, 'open' => $open[$id] ?? null], array_keys($classrooms), $classrooms)]);
    }

    public function show(string $classroom): JsonResponse
    {
        $this->authorize($classroom);

        return $this->respond($classroom);
    }

    /** Cambia el dibujo de un niño. */
    public function draw(Request $request, string $classroom): JsonResponse
    {
        $this->authorize($classroom);
        $request->validate(['student_id' => ['required', 'uuid'], 'drawing' => ['required', 'string', 'max:40', 'regex:/^[a-z][a-z-]*$/D']], ['drawing.*' => 'Elige un dibujo.']);
        $this->doors->draw($classroom, $request->string('student_id')->value(), $request->string('drawing')->value());

        return $this->respond($classroom);
    }

    /** Muestra un código para autorizar equipos. */
    public function open(Request $request, string $classroom): JsonResponse
    {
        $this->authorize($classroom);
        ['code' => $code, 'pin' => $pin] = $this->doors->show($classroom, Authenticate::person($request)->id);
        $this->audit($request, $classroom, 'classroom.opened');
        // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro
        $link = $this->place()."/aula#$code";

        return new JsonResponse(['data' => ['link' => $link, 'qr' => Qr::svg($link), 'pin' => $pin, 'minutes' => ClassroomDoors::CODE_MINUTES, 'open' => $this->doors->open()[$classroom] ?? null]]);
    }

    public function close(Request $request, string $classroom): JsonResponse
    {
        $this->authorize($classroom);
        $this->doors->close($classroom);
        $this->audit($request, $classroom, 'classroom.closed');

        return new JsonResponse(null, 204);
    }

    /** Una tarjeta por niño, para imprimir. Solo abre su espacio en un equipo que ya está autorizado. */
    public function cards(string $classroom): JsonResponse
    {
        $this->authorize($classroom);
        $place = $this->place();

        return new JsonResponse(['data' => array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['name'], 'drawing' => $c['drawing'], 'qr' => Qr::svg("$place/aula#tarjeta-{$c['code']}")], $this->doors->cards($classroom))]);
    }

    public function newCard(Request $request, string $classroom, string $student): JsonResponse
    {
        $this->authorize($classroom);
        $this->doors->newCard($classroom, $student);
        $this->audit($request, $classroom, 'classroom.card_changed');

        return $this->cards($classroom);
    }

    /** Otros dos dibujos secretos para un niño. */
    public function newSecret(Request $request, string $classroom, string $student): JsonResponse
    {
        $this->authorize($classroom);
        $this->doors->newSecret($classroom, $student);
        $this->audit($request, $classroom, 'classroom.secret_changed');

        return $this->respond($classroom);
    }

    /** El enlace para el equipo de su casa. */
    public function invite(Request $request, string $classroom, string $student): JsonResponse
    {
        $this->authorizeChild($classroom, $student);
        abort_unless($this->devices->allows('REMEMBERED'), 409, 'Tu institución no tiene activa esta forma de entrar.');
        $link = $this->place().'/hola#'.$this->devices->invite($student, Authenticate::person($request)->id);
        $this->audit($request, $classroom, 'classroom.home_link');

        return new JsonResponse(['data' => ['link' => $link, 'hours' => KidDevices::LINK_HOURS]]);
    }

    public function forgetDevices(Request $request, string $classroom, string $student): JsonResponse
    {
        $this->authorizeChild($classroom, $student);
        $this->devices->forget($student);
        $this->audit($request, $classroom, 'classroom.home_forgotten');

        return $this->respond($classroom);
    }

    private function authorizeChild(string $classroom, string $student): void
    {
        $this->authorize($classroom);
        abort_unless(in_array($student, array_column($this->doors->children($classroom), 'id'), true), 404);
    }

    private function place(): string
    {
        $slug = DB::table('tenants')->where('id', $this->context->tenantId())->value('slug');

        return str_replace('{slug}', is_string($slug) ? $slug : '', config()->string('tenancy.institution_url'));
    }

    private function respond(string $classroom): JsonResponse
    {
        return new JsonResponse(['data' => ['open' => $this->doors->open()[$classroom] ?? null, 'ways' => $this->devices->ways(), 'children' => $this->doors->children($classroom)]]);
    }

    private function authorize(string $classroom): void
    {
        abort_unless(array_key_exists($classroom, $this->classrooms->manageable()), 404);
    }

    private function audit(Request $request, string $classroom, string $action): void
    {
        DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => $action,
            'subject_type' => 'group', 'subject_id' => $classroom, 'ip_address' => $request->ip()]);
    }
}
