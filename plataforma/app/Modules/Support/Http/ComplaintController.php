<?php

declare(strict_types=1);

namespace App\Modules\Support\Http;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Support\Application\ComplaintMail;
use App\Modules\Support\Domain\Events\ComplaintFiled;
use App\Shared\Complaints\ComplaintBook;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** El Libro de Reclamaciones de la institución. Escribir en él no pide cuenta. */
final readonly class ComplaintController
{
    public function __construct(private TenantContext $context, private Outbox $outbox) {}

    public function store(Request $request): JsonResponse
    {
        $clean = ComplaintBook::read($request);
        $sheet = $this->context->elevate(fn (): array => DB::transaction(function () use ($clean): array {
            $zone = DB::table('tenant_settings')->value('timezone');
            $sheet = $this->book()->record($clean, is_string($zone) ? $zone : 'America/Lima');
            $this->outbox->add(ComplaintMail::TOPIC, ["complaint:{$sheet['id']}" => ['sheet' => $sheet, 'email' => $sheet['email']]]);
            DB::afterCommit(fn () => event(new ComplaintFiled((string) $sheet['code'], (string) $sheet['due_on'])));

            return $sheet;
        }));

        return new JsonResponse(['data' => $sheet], 201);
    }

    public function index(Request $request): JsonResponse
    {
        return new JsonResponse($this->book()->page($request->boolean('answered')));
    }

    public function answer(Request $request, CurrentPerson $person, AuditTrail $audit, string $complaint): JsonResponse
    {
        $answer = ComplaintBook::readAnswer($request);
        $sheet = DB::transaction(function () use ($complaint, $answer, $person, $audit): array {
            $sheet = $this->book()->answer($complaint, $answer, $person->id());
            $this->outbox->add(ComplaintMail::TOPIC, ["complaint-answer:{$sheet['id']}" => ['sheet' => $sheet, 'email' => $sheet['email']]]);
            $audit->note('complaint.answered', 'complaint', $complaint, ['name' => $sheet['code']]);

            return $sheet;
        });

        return new JsonResponse(['data' => $sheet]);
    }

    private function book(): ComplaintBook
    {
        return new ComplaintBook(DB::connection(), 'complaints', $this->context->tenantId());
    }
}
