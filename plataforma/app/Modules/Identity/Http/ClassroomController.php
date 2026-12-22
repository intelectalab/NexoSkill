<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Infrastructure\ClassroomDoors;
use App\Shared\Security\Qr;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Quien enseña en kinder prepara y abre el ingreso con dibujos de sus secciones. */
final readonly class ClassroomController
{
    public function __construct(private ChildClassrooms $classrooms, private ClassroomDoors $doors, private TenantContext $context) {}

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
        $code = $this->doors->show($classroom, Authenticate::person($request)->id);
        $this->audit($request, $classroom, 'classroom.opened');
        $slug = DB::table('tenants')->where('id', $this->context->tenantId())->value('slug');
        // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro
        $link = str_replace('{slug}', is_string($slug) ? $slug : '', config()->string('tenancy.institution_url'))."/aula#$code";

        return new JsonResponse(['data' => ['link' => $link, 'qr' => Qr::svg($link), 'minutes' => ClassroomDoors::CODE_MINUTES, 'open' => $this->doors->open()[$classroom] ?? null]]);
    }

    public function close(Request $request, string $classroom): JsonResponse
    {
        $this->authorize($classroom);
        $this->doors->close($classroom);
        $this->audit($request, $classroom, 'classroom.closed');

        return new JsonResponse(null, 204);
    }

    private function respond(string $classroom): JsonResponse
    {
        return new JsonResponse(['data' => ['open' => $this->doors->open()[$classroom] ?? null, 'children' => $this->doors->children($classroom)]]);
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
