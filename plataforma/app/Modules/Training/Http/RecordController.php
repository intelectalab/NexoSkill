<?php

declare(strict_types=1);

namespace App\Modules\Training\Http;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Training\Application\RecordSheet;
use App\Modules\Training\Application\TrainingRecord;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** El registro de capacitación que pide una inspección, para verlo, imprimirlo o llevárselo en Excel. */
final readonly class RecordController
{
    public function __construct(private TrainingRecord $record, private AuditTrail $audit, private TenantContext $context) {}

    public function show(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->record->of(...$this->asked($request))])->header('Cache-Control', 'no-store, private');
    }

    public function file(Request $request, RecordSheet $sheet): BinaryFileResponse
    {
        $asked = $this->asked($request);
        $record = $this->record->of(...$asked);
        $path = (string) tempnam(sys_get_temp_dir(), 'registro');
        $sheet->write($path, $record, RecordSheet::KINDS[$request->string('kind')->value()] ?? RecordSheet::KINDS['TRAINING']);
        $this->audit->note('training.record_downloaded', 'institution', (string) $this->context->tenantId(), ['people' => array_sum(array_map(fn (array $s): int => count($s['attendees']) + count($s['missing']), $record['sessions']))]);

        return response()->download($path, "registro-de-capacitacion-{$asked[0]}-a-{$asked[1]}.xlsx", ['Cache-Control' => 'private, no-store'])->deleteFileAfterSend();
    }

    /** @return array{string, string, string|null, string|null} */
    private function asked(Request $request): array
    {
        $request->validate([
            'from' => ['required', 'date_format:Y-m-d'], 'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'area' => ['nullable', 'uuid'], 'course' => ['nullable', 'uuid'],
        ], ['from.*' => 'Elige desde qué día.', 'to.*' => 'Elige hasta qué día, igual o después del primero.', 'area.*' => 'Elige un área.', 'course.*' => 'Elige un curso.']);

        return [$request->string('from')->value(), $request->string('to')->value(), $request->filled('area') ? $request->string('area')->value() : null, $request->filled('course') ? $request->string('course')->value() : null];
    }
}
