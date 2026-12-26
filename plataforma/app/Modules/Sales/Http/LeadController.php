<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Leads\LeadBook;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/** Los prospectos de la institución, y la página por donde llegan. */
final readonly class LeadController
{
    private const array NAMES = ['NEW' => 'Nuevo', 'TALKING' => 'En conversación', 'PROPOSAL' => 'Por matricularse', 'WON' => 'Se matriculó', 'LOST' => 'No se matriculó'];

    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $people, private AuditTrail $audit, private Features $features) {}

    public function index(Request $request): JsonResponse
    {
        return new JsonResponse($this->book()->page($request));
    }

    public function store(Request $request): JsonResponse
    {
        return $this->show($this->book()->add(LeadBook::read($request, fromWeb: false)))->setStatusCode(201);
    }

    public function show(string $lead): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->find($lead)]);
    }

    public function update(Request $request, string $lead): JsonResponse
    {
        $this->book()->change($request, $lead, $this->author(), self::NAMES);

        return $this->show($lead);
    }

    public function note(Request $request, string $lead): JsonResponse
    {
        $this->book()->note($request, $lead, $this->author());

        return $this->show($lead);
    }

    public function destroy(string $lead): Response
    {
        DB::transaction(function () use ($lead): void {
            $this->book()->delete($lead);
            // Sin su nombre: pidió que se borren sus datos
            $this->audit->note('sale.lead_deleted', 'lead', $lead, []);
        });

        return new Response(status: 204);
    }

    public function web(): JsonResponse
    {
        $settings = DB::table('sales_settings')->first(['web_intro', 'web_whatsapp']);
        $photo = DB::table('tenant_settings')->value('web_photo_id');

        return new JsonResponse(['data' => ['open' => $this->features->showsWeb(), 'photo' => is_string($photo) ? "/api/v1/web/photo?v=$photo" : null, 'intro' => $settings?->web_intro, 'whatsapp' => $settings?->web_whatsapp]]);
    }

    public function openWeb(Request $request): JsonResponse
    {
        $request->merge(['whatsapp' => preg_replace('/[^0-9A-Za-z]/', '', $request->string('whatsapp')->value()) ?: null]);
        $request->validate(['open' => ['required', 'boolean'], 'intro' => ['nullable', 'string', 'max:10000'], 'whatsapp' => ['nullable', 'regex:/^[0-9]{8,15}$/D']],
            ['intro.*' => 'Admite hasta 10 000 letras.', 'whatsapp.*' => 'Escribe el número con el código del país, por ejemplo 51 999 888 777.']);
        abort_unless($this->features->sells(), 404);
        $open = $request->boolean('open');
        DB::transaction(function () use ($request, $open): void {
            DB::table('sales_settings')->upsert([['tenant_id' => $this->context->tenantId(), 'web_intro' => $request->string('intro')->trim()->value() ?: null, 'web_whatsapp' => $request->string('whatsapp')->value() ?: null]], ['tenant_id'], ['web_intro', 'web_whatsapp']);
            $this->features->openWeb($open);
            $this->audit->note($open ? 'sale.web_opened' : 'sale.web_closed', 'sale', $this->context->tenantId(), []);
        });

        return $this->web();
    }

    public function webPhoto(Request $request, ImageStore $images): JsonResponse
    {
        $request->validate(['photo' => ['required', 'file', 'max:10240']], ['photo.*' => 'Sube una imagen de hasta 10 MB.']);
        $upload = $request->file('photo');
        assert($upload instanceof UploadedFile);
        DB::transaction(fn () => $this->savePhoto($images->storeEntrancePhoto($upload)));

        return $this->web();
    }

    public function removeWebPhoto(): JsonResponse
    {
        DB::transaction(fn () => $this->savePhoto(null));

        return $this->web();
    }

    private function savePhoto(?string $fileId): void
    {
        $this->context->elevate(fn () => DB::table('tenant_settings')->update(['web_photo_id' => $fileId, 'updated_at' => now()]));
        $this->audit->note($fileId === null ? 'institution.web_photo_removed' : 'institution.web_photo_changed', 'institution', $this->context->tenantId(), []);
    }

    private function author(): string
    {
        $id = $this->person->id();
        $p = $this->people->describe([$id])[$id] ?? null;

        return $p === null ? 'Administración' : mb_substr("{$p['first_name']} {$p['last_name']}", 0, 160);
    }

    private function book(): LeadBook
    {
        return new LeadBook(DB::connection(), 'sales_leads', $this->context->tenantId());
    }
}
