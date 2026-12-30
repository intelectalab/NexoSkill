<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Http;

use App\Modules\Certificates\Application\Certificates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final readonly class CertificateController
{
    public function __construct(private Certificates $certificates) {}

    public function verify(string $code): JsonResponse
    {
        // Que un buscador no liste los nombres
        return new JsonResponse(['data' => $this->certificates->verify($code)], headers: ['X-Robots-Tag' => 'noindex']);
    }

    public function picture(string $code, string $picture): Response
    {
        return $this->certificates->picture($code, $picture);
    }

    public function mine(): JsonResponse
    {
        return new JsonResponse(['data' => $this->certificates->mine()]);
    }

    public function index(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->certificates->ofCourse($course)]);
    }

    public function issued(Request $request): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']]);

        return new JsonResponse($this->certificates->issued($request->string('q')->squish()->value()));
    }

    public function configure(Request $request, string $course, ?string $setting = null): JsonResponse
    {
        $request->validate(['name' => ['nullable', 'string', 'max:60'],
            'is_enabled' => ['required', 'boolean'], 'needs_pass' => ['required', 'boolean'], 'pass_grade' => ['nullable', 'string', 'max:20'], 'hours' => ['nullable', 'integer', 'between:1,5000'], 'valid_months' => ['nullable', 'integer', 'between:1,120'],
            'signer_name' => ['nullable', 'string', 'max:120'], 'signer_role' => ['nullable', 'string', 'max:120'], 'template_id' => ['nullable', 'uuid'],
            'audience' => ['sometimes', 'in:ALL,STUDENTS,STAFF,GROUP'], 'group_id' => ['nullable', 'uuid', 'required_if:audience,GROUP'], 'delivery' => ['sometimes', 'in:FINISH,DATE,HAND'], 'give_on' => ['nullable', 'date_format:Y-m-d', 'required_if:delivery,DATE'],
        ], ['audience.*' => 'Elige para quién es.', 'group_id.*' => 'Elige una sección.', 'delivery.*' => 'Elige cuándo se entrega.', 'give_on.*' => 'Elige una fecha.', 'name.*' => 'Hasta 60 letras.', 'pass_grade.*' => 'Escribe una nota del curso, o déjalo vacío.', 'hours.*' => 'De 1 a 5000 horas, o déjalo vacío.', 'valid_months.*' => 'De 1 a 120 meses, o déjalo vacío.', 'signer_name.*' => 'Hasta 120 letras.', 'signer_role.*' => 'Hasta 120 letras.', 'template_id.*' => 'Elige una plantilla.']);
        $text = fn (string $key): ?string => trim($request->string($key)->value()) ?: null;
        $this->certificates->configure($course, $setting, ['name' => $text('name') ?? 'Certificado',
            'is_enabled' => $request->boolean('is_enabled'), 'needs_pass' => $request->boolean('needs_pass'), 'hours' => $request->integer('hours') ?: null, 'valid_months' => $request->integer('valid_months') ?: null,
            'signer_name' => $text('signer_name'), 'signer_role' => $text('signer_name') === null ? null : $text('signer_role'), 'template_id' => $text('template_id'),
        ], $text('pass_grade'), $request->has('audience') || $request->has('delivery') ? [
            'audience' => $text('audience') ?? 'ALL', 'group_id' => $text('audience') === 'GROUP' ? $text('group_id') : null,
            'delivery' => $text('delivery') ?? 'FINISH', 'give_on' => $text('delivery') === 'DATE' ? $text('give_on') : null,
        ] : null);

        return $this->index($course);
    }

    public function configureFirst(Request $request, string $course): JsonResponse
    {
        return $this->configure($request, $course, $this->certificates->first($course));
    }

    public function putFirst(string $course, string $setting): JsonResponse
    {
        $this->certificates->putFirst($course, $setting);

        return $this->index($course);
    }

    public function give(Request $request, string $course, string $setting): JsonResponse
    {
        $request->validate(['people' => ['required', 'array', 'max:2000'], 'people.*' => ['uuid']], ['people*' => 'Elige a quién se lo entregas.']);
        /** @var list<string> $people */
        $people = array_values($request->array('people'));
        $this->certificates->give($course, $setting, $people);

        return $this->index($course);
    }

    public function drop(string $course, string $setting): JsonResponse
    {
        $this->certificates->drop($course, $setting);

        return $this->index($course);
    }

    public function revoke(Request $request, string $certificate): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:300']], ['reason.*' => 'Escribe por qué lo anulas, en hasta 300 letras.']);

        return $this->index($this->certificates->revoke($certificate, trim($request->string('reason')->value())));
    }

    public function reissue(string $certificate): JsonResponse
    {
        return $this->index($this->certificates->reissue($certificate));
    }
}
