<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Sales\Application\InstitutionLeads;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Leads\AnswersLeads;
use App\Shared\Leads\LeadSide;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response as Sent;

/** Los prospectos de la institución, y la página por donde llegan. */
final readonly class LeadController
{
    use AnswersLeads;

    public function __construct(private TenantContext $context, private InstitutionLeads $leads, private AuditTrail $audit, private Features $features) {}

    /** Lo que muestra una nota o una propuesta, y ningún otro archivo de la institución. */
    public function textFile(TextFiles $files, string $file): Sent
    {
        $shown = DB::table('sales_leads_notes')->where('body', 'like', "%$file%")->pluck('body')->merge(DB::table('sales_leads_proposals')->where('note', 'like', "%$file%")->pluck('note'))->contains(fn (mixed $text): bool => is_string($text) && Marks::shows($text, $file));
        abort_unless($shown, 404);

        return $files->open($file) ?? abort(404);
    }

    protected function side(): LeadSide
    {
        return $this->leads;
    }

    /** Sin su nombre: pidió que se borren sus datos. */
    protected function deleted(string $lead): void
    {
        $this->audit->note('sale.lead_deleted', 'lead', $lead, []);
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
}
