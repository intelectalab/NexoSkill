<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Http;

use App\Modules\Teachers\Application\Presentations;
use App\Modules\Teachers\Domain\Events\PresentationAnswered;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use stdClass;

/** «Presentar a mi institución». El docente la arma y la envía; quien la recibe la abre sin cuenta. */
final readonly class PresentationController
{
    public function __construct(private Presentations $presentations, private TenantContext $context) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => ['courses' => $this->presentations->ready(), 'least' => Presentations::LEAST_ANSWERS, 'days' => Presentations::DAYS, 'sent' => $this->presentations->all(), 'total' => $this->presentations->count()]]);
    }

    public function preview(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->presentations->draft($course)]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->merge(['institution' => $request->string('institution')->squish()->value()]);
        $request->validate(['course_id' => ['required', 'uuid'], 'institution' => ['required', 'string', 'max:160'], 'message' => ['nullable', 'string', 'max:600']],
            ['course_id.*' => 'Elige un curso.', 'institution.*' => 'Escribe el nombre de tu institución, en hasta 160 letras.', 'message.*' => 'El mensaje admite hasta 600 letras.']);

        return new JsonResponse(['data' => $this->presentations->create($request->string('course_id')->value(), $request->string('institution')->value(), $request->string('message')->trim()->value() ?: null)], 201);
    }

    public function destroy(string $presentation): JsonResponse
    {
        $this->presentations->revoke($presentation);

        return new JsonResponse(['data' => $this->presentations->all()]);
    }

    /** Sin cuenta: basta el enlace. */
    public function look(Request $request): JsonResponse
    {
        $page = $this->find($request);
        if ($page === null) {
            return self::closed();
        }

        return new JsonResponse(['data' => ['institution' => $page->institution, 'message' => $page->message, ...json_decode($page->summary_json, true, flags: JSON_THROW_ON_ERROR),
            // Los planes de hoy, no los del día en que se armó
            'plans' => json_decode((string) DB::scalar("select app.offered_plans('INSTITUTION')"), true) ?? [], 'asked' => $page->asked_at !== null]]);
    }

    public function answer(Request $request): JsonResponse
    {
        $request->validate(['wants' => ['required', Rule::in(['DEMO', 'TRIAL'])], 'name' => ['required', 'string', 'max:120'], 'email' => ['required', 'string', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'], 'message' => ['nullable', 'string', 'max:800'], 'consent' => ['accepted']],
            ['wants.*' => 'Elige qué prefieres.', 'name.*' => 'Escribe tu nombre.', 'email.*' => 'Escribe un correo válido.', 'phone.*' => 'Escribe solo números, hasta 20.', 'message.*' => 'El mensaje admite hasta 800 letras.', 'consent.*' => 'Marca esta casilla para que podamos escribirte.']);
        $page = $this->find($request);
        if ($page === null) {
            return self::closed();
        }
        $text = fn (string $field): ?string => $request->string($field)->trim()->value() ?: null;
        $this->presentations->asked($page->id);
        $summary = json_decode($page->summary_json, true, flags: JSON_THROW_ON_ERROR);
        event(new PresentationAnswered($page->id, (string) $this->context->tenantId(), $page->created_by, $summary['teacher'], $page->institution, $request->string('wants')->value() === 'TRIAL' ? 'TRIAL' : 'DEMO',
            (string) $text('name'), mb_strtolower((string) $text('email')), $text('phone'), $text('message')));

        return new JsonResponse(null, 202);
    }

    private function find(Request $request): ?stdClass
    {
        $request->validate(['link' => ['required', 'string', 'max:100']], ['link.*' => 'Ese enlace no sirve.']);

        return $this->presentations->open($request->string('link')->value());
    }

    private static function closed(): JsonResponse
    {
        return new JsonResponse(['code' => 'PRESENTATION_CLOSED', 'message' => 'Esta presentación venció o se retiró. Pide un enlace nuevo a quien te la envió.'], 410);
    }
}
