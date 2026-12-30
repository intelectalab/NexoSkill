<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamLeads;
use App\Shared\Leads\AnswersCampaigns;
use App\Shared\Leads\LeadSide;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

/** Las campañas de NexoSkill a las instituciones interesadas. */
final readonly class LeadCampaignController
{
    use AnswersCampaigns;

    /** Solo pregunta: los programas de correo abren los enlaces por su cuenta para revisarlos. */
    public function leaving(): Response
    {
        return self::page(TeamLeads::brand(), done: false, teaches: false);
    }

    public function leave(string $lead, string $send): Response
    {
        $this->campaigns()->leave($lead, $send);

        return self::page(TeamLeads::brand(), done: true, teaches: false);
    }

    /** Quien se da de baja no tiene cuenta. */
    protected function side(): LeadSide
    {
        $admin = Auth::guard('platform')->user();

        return new TeamLeads($admin instanceof PlatformAdmin ? $admin : null);
    }
}
