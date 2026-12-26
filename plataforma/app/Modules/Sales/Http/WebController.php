<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Sales\Application\InstitutionLeads;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\Plans;
use App\Modules\Sales\Domain\Events\LeadArrived;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Leads\LeadBook;
use App\Shared\Leads\LeadWork;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** La página de cursos y precios que cualquiera abre, sin cuenta. Solo si la institución la encendió. */
final readonly class WebController
{
    public function __construct(private InstitutionLeads $leads, private Offers $offers, private Features $features, private TenantContext $context, private Plans $plans) {}

    public function show(): JsonResponse
    {
        abort_unless($this->features->showsWeb(), 404);

        return new JsonResponse(['data' => $this->context->elevate(function (): array {
            $settings = DB::table('sales_settings')->first(['web_intro', 'web_whatsapp']);
            $photo = DB::table('tenant_settings')->value('web_photo_id');
            $catalog = $this->offers->catalog([], [], open: true);
            $clean = fn (array $offer): array => array_diff_key($offer, ['enrolled' => 0, 'order' => 0, 'trial' => 0]);

            return ['photo' => is_string($photo) ? "/api/v1/web/photo?v=$photo" : null, 'intro' => $settings?->web_intro, 'whatsapp' => $settings?->web_whatsapp, 'courses' => array_map($clean, $catalog['data']), 'bundles' => array_map($clean, $catalog['bundles']), 'plans' => $this->plans->listed()];
        })]);
    }

    /** Las fotos de las portadas de lo que está en venta, y ninguna otra de la biblioteca. */
    public function picture(string $picture, FileCatalog $files): Response
    {
        abort_unless($this->features->showsWeb(), 404);

        return $this->context->elevate(function () use ($picture, $files): Response {
            $covers = json_encode(array_column($this->offers->catalog([], [], open: true)['data'], 'cover'), JSON_THROW_ON_ERROR);
            abort_unless(str_contains($covers, "\"id\":\"$picture\""), 404);

            return $files->openPicture($picture) ?? abort(404);
        });
    }

    /** Lo que muestra el texto de presentación de la página, y ningún otro archivo de la institución. */
    public function textFile(string $file, TextFiles $files): Response
    {
        abort_unless($this->features->showsWeb(), 404);

        return $this->context->elevate(function () use ($file, $files): Response {
            abort_unless(Marks::shows((string) DB::table('sales_settings')->value('web_intro'), $file), 404);

            return $files->open($file) ?? abort(404);
        });
    }

    public function store(Request $request): Response
    {
        abort_unless($this->features->showsWeb(), 404);
        $request->validate(['product_id' => ['nullable', 'uuid'], 'bundle' => ['nullable', 'boolean']]);
        // Lo que le interesa sale del catálogo, no de lo que escriba
        $request->merge(['interest' => null, 'size' => null, 'source' => null]);
        $lead = LeadWork::read($request, fromWeb: true);
        $this->context->elevate(fn () => DB::transaction(function () use ($request, $lead): void {
            $wanted = $request->string('product_id')->value();
            $title = $wanted === '' ? null : ($this->offers->listed($wanted, $request->boolean('bundle'))->title ?? array_column($this->plans->listed(), 'title', 'id')[$wanted] ?? null);
            $lead['interest'] = $title === null ? null : mb_substr($title, 0, 160);
            $id = (new LeadWork(new LeadBook($this->leads)))->add($lead);
            DB::afterCommit(fn () => event(new LeadArrived($id, (string) $lead['name'], $lead['interest'])));
        }));

        return new Response('', 204);
    }
}
