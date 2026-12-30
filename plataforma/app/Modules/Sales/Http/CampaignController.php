<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\InstitutionLeads;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Leads\AnswersCampaigns;
use App\Shared\Leads\LeadSide;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Response;

/** Las campañas de una institución, los teléfonos que esperan su país y la baja de quien ya no quiere recibirlas. */
final readonly class CampaignController
{
    use AnswersCampaigns;

    public function __construct(private InstitutionLeads $leads) {}

    /** Solo pregunta: los programas de correo abren los enlaces por su cuenta para revisarlos. */
    public function leaving(TenantContext $context): Response
    {
        return self::page($context->elevate(MailBrand::now(...)), done: false, teaches: true);
    }

    public function leave(string $lead, string $send, TenantContext $context): Response
    {
        $context->elevate(fn () => $this->campaigns()->leave($lead, $send));

        return self::page($context->elevate(MailBrand::now(...)), done: true, teaches: true);
    }

    protected function side(): LeadSide
    {
        return $this->leads;
    }
}
