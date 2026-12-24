<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Domain\Events\LeadArrived;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Leads\LeadBook;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/** La página de cursos y precios que cualquiera abre, sin cuenta. Solo si la institución la encendió. */
final readonly class WebController
{
    public function __construct(private Offers $offers, private Features $features, private TenantContext $context) {}

    public function show(): JsonResponse
    {
        abort_unless($this->features->showsWeb(), 404);

        return new JsonResponse(['data' => $this->context->elevate(function (): array {
            $settings = DB::table('sales_settings')->first(['web_intro', 'web_whatsapp']);
            $catalog = $this->offers->catalog([], [], covers: false);
            $clean = fn (array $offer): array => array_diff_key($offer, ['enrolled' => 0, 'order' => 0, 'trial' => 0]);

            return ['intro' => $settings?->web_intro, 'whatsapp' => $settings?->web_whatsapp, 'courses' => array_map($clean, $catalog['data']), 'bundles' => array_map($clean, $catalog['bundles'])];
        })]);
    }

    public function store(Request $request): Response
    {
        abort_unless($this->features->showsWeb(), 404);
        $request->validate(['product_id' => ['nullable', 'uuid'], 'bundle' => ['nullable', 'boolean']]);
        // Lo que le interesa sale del catálogo, no de lo que escriba
        $request->merge(['interest' => null, 'size' => null]);
        $lead = LeadBook::read($request, fromWeb: true);
        $this->context->elevate(fn () => DB::transaction(function () use ($request, $lead): void {
            $product = $request->filled('product_id') ? $this->offers->listed($request->string('product_id')->value(), $request->boolean('bundle')) : null;
            $lead['interest'] = $product === null ? null : mb_substr($product->title, 0, 160);
            $id = (new LeadBook(DB::connection(), 'sales_leads', $this->context->tenantId()))->add($lead);
            DB::afterCommit(fn () => event(new LeadArrived($id, (string) $lead['name'], $lead['interest'])));
        }));

        return new Response(status: 204);
    }
}
