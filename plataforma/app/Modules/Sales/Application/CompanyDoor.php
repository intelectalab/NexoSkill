<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Outbox\Outbox;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Por dónde mira la empresa cómo va su gente: un enlace de 30 días que solo llega al correo registrado. Ve avance y
 * quién terminó, nunca respuestas ni notas, y solo de quien fue informado.
 */
final readonly class CompanyDoor
{
    private const int DAYS = 30;

    public function __construct(private TenantContext $context, private Companies $companies, private Outbox $outbox, private AuditTrail $audit) {}

    /** Manda un enlace nuevo; el anterior deja de servir. */
    public function send(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $company = DB::table('sales_companies')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($company->email === null) {
                throw ValidationException::withMessages(['email' => 'Escribe primero el correo de la empresa.']);
            }
            $this->mail($company);
            $this->audit->note('sale.company_access_sent', 'company', $id, ['name' => $company->name]);
        });
    }

    public function close(string $id): void
    {
        $name = DB::table('sales_companies')->where('id', $id)->value('name') ?? abort(404);
        DB::table('sales_companies')->where('id', $id)->update(['access_hash' => null, 'access_until' => null, 'access_seen_at' => null]);
        $this->audit->note('sale.company_access_closed', 'company', $id, ['name' => $name]);
    }

    /** La empresa ya informó a esas personas de que verá su avance. */
    public function informed(string $id, string $dealId): void
    {
        DB::transaction(function () use ($id, $dealId): void {
            $deal = DB::table('sales_company_deals as d')->join('sales_companies as c', 'c.id', '=', 'd.company_id')->where('d.id', $dealId)->where('d.company_id', $id)->first(['d.title', 'c.name']) ?? abort(404);
            DB::table('sales_company_seats')->where('deal_id', $dealId)->update(['informed' => true]);
            $this->audit->note('sale.company_informed', 'company', $id, ['company' => $deal->name, 'name' => $deal->title]);
        });
    }

    /** @return array<string, mixed>|null lo que ve la empresa; null: el enlace no sirve */
    public function open(string $token): ?array
    {
        return $this->context->elevate(function () use ($token): ?array {
            $id = DB::table('sales_companies')->where('access_hash', self::hash($token))->where('access_until', '>', now())->value('id');
            if (! is_string($id)) {
                return null;
            }
            DB::table('sales_companies')->where('id', $id)->update(['access_seen_at' => now()]);
            $company = $this->companies->find($id);
            $deals = [];
            foreach ($company['deals'] as $deal) {
                if ($deal['status'] !== 'ANNULLED') {
                    $shown = array_filter($deal['workers'], fn (array $w): bool => $w['informed'] && $w['left_on'] === null);
                    $deals[] = ['id' => $deal['id'], 'title' => $deal['title'], 'courses' => $deal['courses'], 'hidden' => count(array_filter($deal['workers'], fn (array $w): bool => ! $w['informed'] && $w['left_on'] === null)),
                        'workers' => array_values(array_map(fn (array $w): array => ['id' => $w['id'], 'name' => trim("{$w['first_name']} {$w['last_name']}"), 'percent' => $w['percent'], 'last_seen' => $w['last_seen']], $shown))];
                }
            }

            return ['company' => $company['name'], 'institution' => (string) DB::table('tenants')->value('name'), 'until' => $company['access']['until'], 'deals' => $deals];
        });
    }

    /** Con un enlace vencido se pide otro. Llega al correo registrado, no a quien lo pide. */
    public function again(string $token): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($token): void {
            /** @var stdClass|null $company */
            $company = DB::table('sales_companies')->where('access_hash', self::hash($token))->where('access_until', '<=', now())->lockForUpdate()->first();
            $company === null || $company->email === null || $this->mail($company);
        }));
    }

    private function mail(stdClass $company): void
    {
        $token = Str::lower(Str::random(40));
        $until = now()->addDays(self::DAYS);
        DB::table('sales_companies')->where('id', $company->id)->update(['access_hash' => self::hash($token), 'access_until' => $until, 'access_seen_at' => null]);
        $tenant = DB::table('tenants')->sole(['name', 'slug']);
        $url = str_replace('{slug}', (string) $tenant->slug, config()->string('tenancy.institution_url'))."/empresa#$token";
        $local = Carbon::parse($until)->setTimezone('America/Lima');
        $local->locale('es');
        $day = $local->isoFormat('D [de] MMMM');
        $body = "{$company->name}: con este enlace puedes ver cómo va tu personal en los cursos que contrataste.\n\n$url\n\nSirve hasta el $day. Es solo para ti: quien lo tenga puede ver el avance. Cuando venza, ábrelo y pide otro.";
        $this->outbox->add(LeadMail::TOPIC, ['company-access:'.self::hash($token) => ['email' => $company->email, 'subject' => 'Cómo va tu personal en sus cursos', 'body' => $body, 'author' => (string) $tenant->name, 'answer_to' => null]]);
    }

    private static function hash(string $token): string
    {
        return hash('sha256', "company|$token");
    }
}
