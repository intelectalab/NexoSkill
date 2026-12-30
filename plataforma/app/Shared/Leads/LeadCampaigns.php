<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use App\Shared\Text\MailText;
use App\Shared\Text\Marks;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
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
final readonly class LeadCampaigns
{
    /** Cómo se llama esa columna: su herramienta la usa como un dato más del mensaje. */
    private const string LEAVE = 'Enlace de baja';

    public function __construct(private LeadSide $side) {}

    /** @return array{total: int, can: int, without: array{refused: int, unasked: int, address: int}} a cuántos se les puede escribir y por qué no a los demás */
    public function audience(Request $request, string $channel): array
    {
        $found = (new LeadBook($this->side))->audience($request, self::channel($channel));

        return [...$found, 'can' => count($found['can'])];
    }

    /** Un correo a cada uno, con su enlace para darse de baja. */
    public function mail(Request $request, string $subject, string $body): int
    {
        $this->side->share(MailText::images($body));
        $home = $this->side->home();

        return $this->keep($request, 'EMAIL', $subject, $body, function (stdClass $lead, string $send) use ($subject, $body, $home): void {
            $fill = fn (string $text, bool $marked): string => str_replace('{nombre}', $marked ? MailText::literal($lead->first_name ?? $lead->name) : ($lead->first_name ?? $lead->name), $text);
            $this->side->advertise((string) $lead->email, $fill($subject, false), $fill($body, true), self::leaving($home, $this->side->leaving(), $lead->id, $send));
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
        return array_values($this->of('sends', 's')->leftJoin("{$this->side->table()}_sent as p", 'p.send_id', '=', 's.id')->groupBy('s.id')->orderByDesc('s.created_at')->limit(200)
            ->selectRaw("s.id, s.name, s.channel, s.author, s.created_at, count(p.lead_id) as people, count(*) filter (where p.result = 'ANSWERED') as answered, count(*) filter (where p.result = 'FAILED') as failed, count(p.left_at) as gone")->get()
            ->map(fn (stdClass $s): array => ['id' => $s->id, 'name' => $s->name, 'channel' => $s->channel, 'author' => $s->author, 'at' => $s->created_at, 'people' => (int) $s->people, 'answered' => (int) $s->answered, 'failed' => (int) $s->failed, 'gone' => (int) $s->gone])->all());
    }

    /** La lista de un envío, en un Excel: a quién, a qué dirección, cuándo y qué pasó. Es también lo que lee la herramienta de mensajería. */
    public function sheet(string $id): string
    {
        $send = $this->of('sends')->where('id', $id)->first() ?? abort(404);
        $more = $this->side->tenantId() === null ? 'l.plan' : 'l.company';
        $path = (string) tempnam(sys_get_temp_dir(), 'envio');
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues([$send->channel === 'EMAIL' ? 'Correo' : 'Teléfono', 'Nombres', 'Apellidos', ...($more === 'l.plan' ? ['Institución', 'Plan'] : ['Qué le interesa', 'Empresa']), 'Campaña de origen', 'Resultado', 'Se dio de baja', ...($send->channel === 'WHATSAPP' ? [self::LEAVE] : [])]));
        $home = $this->side->home();
        $rows = $this->of('sent', 'p')->join("{$this->side->table()} as l", 'l.id', '=', 'p.lead_id')->where('p.send_id', $id)->orderBy('l.name')->orderBy('l.id')->get(['l.id', 'p.to_text', 'l.name', 'l.first_name', 'l.last_name', 'l.interest', $more, 'l.utm_campaign', 'p.result', 'p.left_at']);
        foreach ($rows as $r) {
            $writer->addRow(Row::fromValues(array_map(self::safe(...), [$r->to_text, $r->first_name ?? $r->name, $r->last_name ?? '', $r->interest ?? '', ($more === 'l.plan' ? $r->plan : $r->company) ?? '', $r->utm_campaign ?? '', ['DELIVERED' => 'Entregado', 'ANSWERED' => 'Respondió', 'FAILED' => 'No llegó'][$r->result] ?? '', $r->left_at === null ? '' : 'Sí', ...($send->channel === 'WHATSAPP' ? [self::leaving($home, $this->side->leaving(), $r->id, $id)] : [])])));
        }
        $writer->close();

        return $path;
    }

    /**
     * Lo que dice la herramienta de mensajería: una columna con el teléfono y otra con el resultado. Queda en la actividad de cada uno.
     *
     * @return array{matched: int, unknown: int, gone: int} `gone`: los que pidieron que no les escriban más
     *
     * @throws UnreadableFile
     */
    public function results(string $id, string $path, string $extension): array
    {
        $send = $this->of('sends')->where('id', $id)->first() ?? abort(404);
        $people = $this->of('sent')->where('send_id', $id)->pluck('lead_id', 'to_text');
        [$to, $what, $matched, $unknown, $gone] = [null, [], 0, 0, 0];
        $author = $this->side->me()['name'];
        $this->side->db()->transaction(function () use ($id, $path, $extension, $send, $people, $author, &$to, &$what, &$matched, &$unknown, &$gone): void {
            foreach (SheetReader::rows($path, $extension) as $number => $cells) {
                $cells = array_map(trim(...), $cells);
                if ($to === null) {
                    foreach ($cells as $i => $cell) {
                        $name = SheetReader::plain($cell);
                        $to ??= in_array($name, ['telefono', 'celular', 'whatsapp', 'numero', 'correo', 'email'], true) ? $i : null;
                        in_array($name, ['resultado', 'estado', 'respuesta', 'status'], true) && $what[] = $i;
                    }
                    if ($to === null || $what === []) {
                        throw new UnreadableFile('La primera fila lleva los títulos. Hacen falta «Teléfono» y «Resultado».');
                    }

                    continue;
                }
                if ($number > 10001) {
                    throw new UnreadableFile('Sube hasta 10 000 filas por archivo.');
                }
                $address = $cells[$to] ?? '';
                $lead = $people[mb_strtolower($address)] ?? $people[(string) preg_replace('/\D/', '', $address)] ?? null;
                // Unas herramientas ponen en una columna si llegó y en otra lo que respondió
                $said = array_map(fn (int $i): string => SheetReader::plain($cells[$i] ?? ''), $what);
                $leaves = array_any($said, self::asksToLeave(...));
                $result = $leaves ? 'ANSWERED' : array_find(array_map(self::result(...), $said), fn (?string $r): bool => $r !== null);
                if ($lead === null || $result === null) {
                    $address === '' || $unknown++;

                    continue;
                }
                $changed = $this->of('sent')->where('send_id', $id)->where('lead_id', $lead)->whereRaw('result is distinct from ?', [$result])->update(['result' => $result]);
                $matched++;
                // Subir dos veces el mismo archivo no lo repite en la ficha
                $changed === 1 && $this->of('notes')->insert([...$this->owner(), 'lead_id' => $lead, 'author' => mb_substr($author, 0, 160), 'kind' => $send->channel, 'body' => "Campaña «{$send->name}»: ".['DELIVERED' => 'le llegó.', 'ANSWERED' => 'respondió.', 'FAILED' => 'no le llegó.'][$result]]);
                if ($leaves) {
                    $gone++;
                    $this->gone($lead, $id, $author, 'Respondió a un mensaje de WhatsApp que no le escriban: ya no recibe publicidad.');
                }
            }
        });

        return ['matched' => $matched, 'unknown' => $unknown, 'gone' => $gone];
    }

    /** Alguien abrió su enlace para darse de baja. Tocarlo dos veces no cambia nada. */
    public function leave(string $leadId, string $sendId): void
    {
        $this->side->db()->transaction(function () use ($leadId, $sendId): void {
            $from = $this->of('sends')->where('id', $sendId)->value('channel') === 'WHATSAPP' ? 'un mensaje de WhatsApp' : 'un correo';
            $this->gone($leadId, $sendId, 'El interesado', "Se dio de baja desde $from: ya no recibe publicidad.");
        });
    }

    /** Desde aquí no se le vuelve a escribir. */
    private function gone(string $leadId, string $sendId, string $author, string $why): void
    {
        $lead = $this->of()->where('id', $leadId)->lockForUpdate()->first(['id', 'no_contact']);
        if ($lead === null) {
            return;
        }
        $this->of('sent')->where('send_id', $sendId)->where('lead_id', $leadId)->whereNull('left_at')->update(['left_at' => now()]);
        if (! $lead->no_contact) {
            $this->of()->where('id', $leadId)->update(['no_contact' => true]);
            $this->of('notes')->insert([...$this->owner(), 'lead_id' => $leadId, 'author' => mb_substr($author, 0, 160), 'kind' => 'SYSTEM', 'body' => $why]);
        }
    }

    /** @param callable(stdClass, string): void $each */
    private function keep(Request $request, string $channel, string $name, ?string $body, callable $each): int
    {
        $people = (new LeadBook($this->side))->audience($request, self::channel($channel))['can'];
        if ($people === []) {
            throw ValidationException::withMessages(['name' => 'Con estos filtros no hay a quién escribirle.']);
        }
        $filters = array_filter($request->only(array_keys(LeadBook::filterRules())));

        return $this->side->db()->transaction(function () use ($people, $channel, $name, $body, $each, $filters): int {
            $owner = $this->owner();
            $id = (string) Str::uuid();
            $author = mb_substr($this->side->me()['name'], 0, 160);
            $this->of('sends')->insert(['id' => $id, ...$owner, 'name' => $name, 'channel' => $channel, 'body' => $body, 'filters_json' => json_encode((object) $filters, JSON_THROW_ON_ERROR), 'author' => $author]);
            foreach (array_chunk($people, 500) as $some) {
                $this->of('sent')->insert(array_map(fn (stdClass $l): array => [...$owner, 'send_id' => $id, 'lead_id' => $l->id, 'to_text' => $channel === 'EMAIL' ? $l->email : $l->phone_full], $some));
                $this->of('notes')->insert(array_map(fn (stdClass $l): array => [...$owner, 'lead_id' => $l->id, 'author' => $author, 'kind' => $channel, 'body' => mb_substr("Campaña **{$name}**".($body === null ? '' : "\n\n".Marks::plain($body)), 0, 4000)], $some));
                foreach ($some as $l) {
                    $each($l, $id);
                }
            }
            $this->side->campaignSent($id, $name, count($people));

            return count($people);
        });
    }

    private static function leaving(string $home, string $route, string $lead, string $send): string
    {
        return $home.URL::signedRoute($route, ['lead' => $lead, 'send' => $send], absolute: false);
    }

    /** @return array{tenant_id?: string} */
    private function owner(): array
    {
        $tenant = $this->side->tenantId();

        return $tenant === null ? [] : ['tenant_id' => $tenant];
    }

    /** Las tablas de quien envía: los interesados o, con su nombre, lo que cuelga de ellos. */
    private function of(string $what = '', string $as = ''): Builder
    {
        $tenant = $this->side->tenantId();
        $table = $this->side->table().($what === '' ? '' : "_$what");

        return $this->side->db()->table($as === '' ? $table : "$table as $as")->when($tenant !== null, fn (Builder $q) => $q->where(($as === '' ? '' : "$as.").'tenant_id', $tenant));
    }

    /** @return 'EMAIL'|'WHATSAPP' */
    private static function channel(string $channel): string
    {
        return $channel === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL';
    }

    /** «Baja», «STOP», «No contactar»… Escrito en minúsculas y sin tildes. «No contactado» no lo es: es que no le llegó. */
    private static function asksToLeave(string $said): bool
    {
        return preg_match('/\b(baja|stop|unsubscribed?|opt ?out|no (contactar|molestar|escribir|enviar|llamar)|no (me )?(escriban|contacten|molesten|envien|manden|escribas)|no quier[oe] (mas )?(recibir|mensajes|que me))\b/', $said) === 1;
    }

    /** @return 'DELIVERED'|'ANSWERED'|'FAILED'|null */
    private static function result(string $said): ?string
    {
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
