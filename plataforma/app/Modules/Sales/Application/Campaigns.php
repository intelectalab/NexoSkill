<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use App\Shared\Leads\LeadBook;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\MailText;
use App\Shared\Text\Marks;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;
use stdClass;

/**
 * Publicidad a muchos interesados a la vez. Solo a quien aceptó y no pidió que lo dejen: la regla está aquí, no en el cuidado de
 * quien la usa. Por correo sale de aquí; por WhatsApp se lleva la lista a la herramienta de mensajería y después se trae lo que pasó.
 */
final readonly class Campaigns
{
    public function __construct(private InstitutionLeads $leads, private TenantContext $context, private AuditTrail $audit, private TextFiles $files) {}

    /** @return array{total: int, can: int, without: array{refused: int, unasked: int, address: int}} a cuántos se les puede escribir y por qué no a los demás */
    public function audience(Request $request, string $channel): array
    {
        $found = (new LeadBook($this->leads))->audience($request, self::channel($channel));

        return [...$found, 'can' => count($found['can'])];
    }

    /** Un correo a cada uno, con su enlace para darse de baja. */
    public function mail(Request $request, string $subject, string $body): int
    {
        $this->files->share(MailText::images($body));

        return $this->keep($request, 'EMAIL', $subject, $body, function (stdClass $lead, string $send) use ($subject, $body): void {
            $fill = fn (string $text, bool $marked): string => str_replace('{nombre}', $marked ? MailText::literal((string) $lead->first_name) : (string) $lead->first_name, $text);
            $this->leads->advertise((string) $lead->email, $fill($subject, false), $fill($body, true), $this->leaving($lead->id, $send));
        });
    }

    /** @return array{id: string, count: int} la lista para la herramienta de WhatsApp queda anotada como enviada */
    public function hand(Request $request, string $name): array
    {
        $id = null;
        $count = $this->keep($request, 'WHATSAPP', $name, null, function (stdClass $lead, string $send) use (&$id): void {
            $id = $send;
        });

        return ['id' => (string) $id, 'count' => $count];
    }

    /** @return list<array<string, mixed>> lo que se envió, de lo último a lo primero */
    public function all(): array
    {
        return array_values(DB::table('sales_leads_sends as s')->leftJoin('sales_leads_sent as p', 'p.send_id', '=', 's.id')->groupBy('s.id')->orderByDesc('s.created_at')->limit(200)
            ->selectRaw("s.id, s.name, s.channel, s.author, s.created_at, count(p.lead_id) as people, count(*) filter (where p.result = 'ANSWERED') as answered, count(*) filter (where p.result = 'FAILED') as failed, count(p.left_at) as gone")->get()
            ->map(fn (stdClass $s): array => ['id' => $s->id, 'name' => $s->name, 'channel' => $s->channel, 'author' => $s->author, 'at' => $s->created_at, 'people' => (int) $s->people, 'answered' => (int) $s->answered, 'failed' => (int) $s->failed, 'gone' => (int) $s->gone])->all());
    }

    /** La lista de un envío, en un Excel: a quién, a qué dirección, cuándo y qué pasó. Es también lo que lee la herramienta de mensajería. */
    public function sheet(string $id): string
    {
        $send = DB::table('sales_leads_sends')->where('id', $id)->first() ?? abort(404);
        $path = (string) tempnam(sys_get_temp_dir(), 'envio');
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues([$send->channel === 'EMAIL' ? 'Correo' : 'Teléfono', 'Nombres', 'Apellidos', 'Qué le interesa', 'Empresa', 'Campaña de origen', 'Resultado', 'Se dio de baja']));
        $rows = DB::table('sales_leads_sent as p')->join('sales_leads as l', 'l.id', '=', 'p.lead_id')->where('p.send_id', $id)->orderBy('l.name')->orderBy('l.id')->get(['p.to_text', 'l.first_name', 'l.last_name', 'l.interest', 'l.company', 'l.utm_campaign', 'p.result', 'p.left_at']);
        foreach ($rows as $r) {
            $writer->addRow(Row::fromValues(array_map(self::safe(...), [$r->to_text, $r->first_name, $r->last_name ?? '', $r->interest ?? '', $r->company ?? '', $r->utm_campaign ?? '', ['DELIVERED' => 'Entregado', 'ANSWERED' => 'Respondió', 'FAILED' => 'No llegó'][$r->result] ?? '', $r->left_at === null ? '' : 'Sí'])));
        }
        $writer->close();

        return $path;
    }

    /**
     * Lo que dice la herramienta de mensajería: una columna con el teléfono y otra con el resultado. Queda en la actividad de cada uno.
     *
     * @return array{matched: int, unknown: int}
     *
     * @throws UnreadableFile
     */
    public function results(string $id, string $path, string $extension): array
    {
        $send = DB::table('sales_leads_sends')->where('id', $id)->first() ?? abort(404);
        $people = DB::table('sales_leads_sent')->where('send_id', $id)->pluck('lead_id', 'to_text');
        [$to, $what, $matched, $unknown] = [null, null, 0, 0];
        $author = $this->leads->me()['name'];
        DB::transaction(function () use ($id, $path, $extension, $send, $people, $author, &$to, &$what, &$matched, &$unknown): void {
            foreach (SheetReader::rows($path, $extension) as $number => $cells) {
                $cells = array_map(trim(...), $cells);
                if ($to === null) {
                    foreach ($cells as $i => $cell) {
                        $name = SheetReader::plain($cell);
                        $to ??= in_array($name, ['telefono', 'celular', 'whatsapp', 'numero', 'correo', 'email'], true) ? $i : null;
                        $what ??= in_array($name, ['resultado', 'estado', 'respuesta', 'status'], true) ? $i : null;
                    }
                    if ($to === null || $what === null) {
                        throw new UnreadableFile('La primera fila lleva los títulos. Hacen falta «Teléfono» y «Resultado».');
                    }

                    continue;
                }
                if ($number > 10001) {
                    throw new UnreadableFile('Sube hasta 10 000 filas por archivo.');
                }
                $address = $cells[$to] ?? '';
                $lead = $people[mb_strtolower($address)] ?? $people[(string) preg_replace('/\D/', '', $address)] ?? null;
                $result = self::result($cells[$what] ?? '');
                if ($lead === null || $result === null) {
                    $address === '' || $unknown++;

                    continue;
                }
                $changed = DB::table('sales_leads_sent')->where('send_id', $id)->where('lead_id', $lead)->whereRaw('result is distinct from ?', [$result])->update(['result' => $result]);
                $matched++;
                // Subir dos veces el mismo archivo no lo repite en la ficha
                $changed === 1 && DB::table('sales_leads_notes')->insert(['tenant_id' => $this->context->tenantId(), 'lead_id' => $lead, 'author' => mb_substr($author, 0, 160), 'kind' => $send->channel, 'body' => "Campaña «{$send->name}»: ".['DELIVERED' => 'le llegó.', 'ANSWERED' => 'respondió.', 'FAILED' => 'no le llegó.'][$result]]);
            }
        });

        return ['matched' => $matched, 'unknown' => $unknown];
    }

    /** Alguien tocó «Darme de baja» en un correo. Tocarlo dos veces no cambia nada. */
    public function leave(string $leadId, string $sendId): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($leadId, $sendId): void {
            $lead = DB::table('sales_leads')->where('id', $leadId)->lockForUpdate()->first(['id', 'no_contact']);
            if ($lead === null) {
                return;
            }
            DB::table('sales_leads_sent')->where('send_id', $sendId)->where('lead_id', $leadId)->whereNull('left_at')->update(['left_at' => now()]);
            if (! $lead->no_contact) {
                DB::table('sales_leads')->where('id', $leadId)->update(['no_contact' => true]);
                DB::table('sales_leads_notes')->insert(['tenant_id' => $this->context->tenantId(), 'lead_id' => $leadId, 'author' => 'El interesado', 'kind' => 'SYSTEM', 'body' => 'Se dio de baja desde un correo: ya no recibe publicidad.']);
            }
        }));
    }

    /** @param callable(stdClass, string): void $each */
    private function keep(Request $request, string $channel, string $name, ?string $body, callable $each): int
    {
        $people = (new LeadBook($this->leads))->audience($request, self::channel($channel))['can'];
        if ($people === []) {
            throw ValidationException::withMessages(['name' => 'Con estos filtros no hay a quién escribirle.']);
        }
        $filters = array_filter($request->only(array_keys(LeadBook::filterRules())));

        return DB::transaction(function () use ($people, $channel, $name, $body, $each, $filters): int {
            $tenant = $this->context->tenantId();
            $id = (string) Str::uuid();
            $author = mb_substr($this->leads->me()['name'], 0, 160);
            DB::table('sales_leads_sends')->insert(['id' => $id, 'tenant_id' => $tenant, 'name' => $name, 'channel' => $channel, 'body' => $body, 'filters_json' => json_encode((object) $filters, JSON_THROW_ON_ERROR), 'author' => $author]);
            foreach (array_chunk($people, 500) as $some) {
                DB::table('sales_leads_sent')->insert(array_map(fn (stdClass $l): array => ['tenant_id' => $tenant, 'send_id' => $id, 'lead_id' => $l->id, 'to_text' => $channel === 'EMAIL' ? $l->email : $l->phone_full], $some));
                DB::table('sales_leads_notes')->insert(array_map(fn (stdClass $l): array => ['tenant_id' => $tenant, 'lead_id' => $l->id, 'author' => $author, 'kind' => $channel, 'body' => mb_substr("Campaña **{$name}**".($body === null ? '' : "\n\n".Marks::plain($body)), 0, 4000)], $some));
                foreach ($some as $l) {
                    $each($l, $id);
                }
            }
            $this->audit->note('sale.campaign_sent', 'campaign', $id, ['name' => $name, 'count' => (string) count($people)]);

            return count($people);
        });
    }

    private function leaving(string $lead, string $send): string
    {
        return MailBrand::now()->home.URL::signedRoute('leads.leave', ['lead' => $lead, 'send' => $send], absolute: false);
    }

    /** @return 'EMAIL'|'WHATSAPP' */
    private static function channel(string $channel): string
    {
        return $channel === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL';
    }

    /** @return 'DELIVERED'|'ANSWERED'|'FAILED'|null */
    private static function result(string $said): ?string
    {
        $said = SheetReader::plain($said);

        return match (true) {
            $said === '' => null,
            preg_match('/^(no |fall|error|rechaz|invalid|fail|undeliver)/', $said) === 1 => 'FAILED',
            preg_match('/respond|contest|answer|repl/', $said) === 1 => 'ANSWERED',
            preg_match('/entreg|enviad|leid|visto|deliver|sent|read|llego/', $said) === 1 => 'DELIVERED',
            default => null,
        };
    }

    /** Un texto que empieza con «=» no es una fórmula. */
    private static function safe(string $value): string
    {
        return preg_match('/^[=+\-@\t\r]/', $value) === 1 ? "'$value" : $value;
    }
}
