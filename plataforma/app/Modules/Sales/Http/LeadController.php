<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Sales\Application\InstitutionLeads;
use App\Shared\Leads\AnswersLeads;
use App\Shared\Leads\LeadSide;
use App\Shared\Text\Marks;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response as Sent;

/** Los prospectos de la institución. */
final readonly class LeadController
{
    use AnswersLeads;

    public function __construct(private InstitutionLeads $leads, private AuditTrail $audit) {}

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
}
