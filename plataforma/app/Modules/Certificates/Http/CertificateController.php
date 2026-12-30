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
        ], ['name.*' => 'Hasta 60 letras.', 'pass_grade.*' => 'Escribe una nota del curso, o déjalo vacío.', 'hours.*' => 'De 1 a 5000 horas, o déjalo vacío.', 'valid_months.*' => 'De 1 a 120 meses, o déjalo vacío.', 'signer_name.*' => 'Hasta 120 letras.', 'signer_role.*' => 'Hasta 120 letras.', 'template_id.*' => 'Elige una plantilla.']);
        $text = fn (string $key): ?string => trim($request->string($key)->value()) ?: null;
        $this->certificates->configure($course, $setting, ['name' => $text('name') ?? 'Certificado',
            'is_enabled' => $request->boolean('is_enabled'), 'needs_pass' => $request->boolean('needs_pass'), 'hours' => $request->integer('hours') ?: null, 'valid_months' => $request->integer('valid_months') ?: null,
            'signer_name' => $text('signer_name'), 'signer_role' => $text('signer_name') === null ? null : $text('signer_role'), 'template_id' => $text('template_id'),
        ], $text('pass_grade'));

        return $this->index($course);
    }

    public function configureFirst(Request $request, string $course): JsonResponse
    {
        return $this->configure($request, $course, $this->certificates->first($course));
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
