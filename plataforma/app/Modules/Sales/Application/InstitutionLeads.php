<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\LeadNeedsStaff;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Leads\LeadSide;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Los prospectos de una institución. NexoSkill no los ve. */
final readonly class InstitutionLeads implements LeadSide
{
    public function __construct(private TenantContext $context, private StudentDirectory $people, private Outbox $outbox, private OwnFields $fields, private TextFiles $files, private AuditTrail $audit) {}

    public function db(): Connection
    {
        return DB::connection(TenantContext::CONNECTION);
    }

    public function table(): string
    {
        return 'sales_leads';
    }

    public function tenantId(): ?string
    {
        return $this->context->tenantId();
    }

    public function me(): array
    {
        $id = $this->context->userId();

        return ['id' => $id, 'name' => $id === null ? 'La página de cursos' : ($this->names([$id])[$id] ?? 'Administración')];
    }

    public function staff(): array
    {
        return $this->names($this->context->elevate(fn (): array => $this->people->administratorsWho('sales.manage')));
    }

    public function zone(): string
    {
        $zone = $this->context->elevate(fn (): mixed => DB::table('tenant_settings')->value('timezone'));

        return is_string($zone) ? $zone : 'America/Lima';
    }

    public function firstStages(): array
    {
        return [
            ['name' => 'Nuevo', 'kind' => 'NEW', 'chance' => 10], ['name' => 'En conversación', 'kind' => 'OPEN', 'chance' => 30], ['name' => 'Por matricularse', 'kind' => 'OPEN', 'chance' => 70],
            ['name' => 'Se matriculó', 'kind' => 'WON', 'chance' => 100], ['name' => 'No se matriculó', 'kind' => 'LOST', 'chance' => 0],
        ];
    }

    public function tell(array $to, string $why, string $leadId, string $lead): void
    {
        DB::afterCommit(fn () => event(new LeadNeedsStaff($leadId, $lead, $to, $why)));
    }

    public function own(): OwnFields
    {
        return $this->fields;
    }

    public function country(): string
    {
        return $this->context->elevate(LocalMoney::country(...));
    }

    public function products(): array
    {
        return array_values(DB::table('courses')->where('status', '<>', 'ARCHIVED')->selectRaw('id, title, false as bundle')->unionAll(DB::table('course_bundles')->selectRaw('id, title, true'))
            ->orderBy('title')->limit(1000)->get()->map(fn (stdClass $p): array => ['id' => $p->id, 'title' => $p->title, 'bundle' => $p->bundle])->all());
    }

    public function advertise(string $email, string $subject, string $body, string $leave): void
    {
        $this->send($email, $subject, $body, ['leave' => $leave]);
    }

    public function share(array $images): void
    {
        $this->files->share($images);
    }

    public function home(): string
    {
        return MailBrand::now()->home;
    }

    public function leaving(): string
    {
        return 'leads.leave';
    }

    public function campaignSent(string $id, string $name, int $count): void
    {
        $this->audit->note('sale.campaign_sent', 'campaign', $id, ['name' => $name, 'count' => (string) $count]);
    }

    public function mail(string $email, string $subject, string $body): void
    {
        $this->send($email, $subject, $body, []);
    }

    /** @param array<string, string> $more */
    private function send(string $email, string $subject, string $body, array $more): void
    {
        $id = (string) $this->context->userId();
        $this->outbox->add(LeadMail::TOPIC, ['lead:'.Str::uuid() => [...$more, 'email' => $email, 'subject' => $subject, 'body' => $body, 'author' => $this->me()['name'], 'answer_to' => $this->context->elevate(fn (): ?string => $this->people->describe([$id])[$id]['email'] ?? null)]]);
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    private function names(array $ids): array
    {
        $names = $this->context->elevate(fn (): array => array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe($ids)));
        asort($names);

        return $names;
    }
}
