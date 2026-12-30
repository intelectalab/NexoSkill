<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Shared\Desk\TicketFlow;
use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use App\Shared\Money\Country;
use App\Shared\Text\Marks;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Todo lo que cambia un prospecto. Lo que importa queda en su actividad, con quién lo hizo. */
final readonly class LeadWork
{
    private const array TEXTS = [
        'name.*' => 'Escribe el nombre, en hasta 120 letras.', 'email.*' => 'Escribe un correo válido.', 'phone.*' => 'Escribe solo números, hasta 20.', 'interest.*' => 'Admite hasta 160 letras.',
        'size.*' => 'Escribe un número.', 'message.*' => 'Admite hasta 1000 letras.', 'consent.*' => 'Marca esta casilla para que podamos escribirte.', 'kind.*' => 'Elige una de la lista.', 'source.*' => 'Elige de dónde llegó.',
        'stage_id.*' => 'Elige una etapa.', 'owner_id.*' => 'Elige a alguien que atienda.', 'amount.*' => 'Escribe el monto en números, como 590 o 590.50.', 'close_on.*' => 'Elige una fecha.', 'plan.*' => 'Admite hasta 60 letras.', 'ruc.*' => 'Escribe el documento completo. En el Perú, el RUC lleva 11 números y el DNI, 8.',
        'city.*' => 'Admite hasta 80 letras.', 'uses_now.*' => 'Admite hasta 80 letras.', 'tags.*' => 'Hasta 10 etiquetas, de hasta 30 letras.', 'lost_reason.*' => 'Escribe por qué se perdió, en hasta 200 letras.',
        'body.*' => 'Escribe el texto, en hasta 4000 letras.', 'minutes.*' => 'Escribe los minutos, entre 1 y 600.', 'subject.*' => 'Escribe el asunto, en hasta 150 letras.', 'tell.*' => 'Elige a quién avisar.',
        'title.*' => 'Escribe qué harás, en hasta 160 letras.', 'on.*' => 'Elige qué día.', 'time.*' => 'Elige una hora.', 'url.*' => 'Pega un enlace que empiece con https://', 'job.*' => 'Admite hasta 80 letras.',
        'sent_on.*' => 'Elige qué día se envió.', 'valid_until.*' => 'Tiene que ser después de enviarla.', 'status.*' => 'Elige un estado.', 'note.*' => 'Admite hasta 4000 letras.',
        'ids.*' => 'Elige entre 1 y 200 interesados.', 'filters.*' => 'Ese filtro no se puede guardar.',
    ];

    public function __construct(private LeadBook $book) {}

    /** @return array<string, string|int|null> lo que se anota de quien se interesa */
    public static function read(Request $request, bool $fromWeb): array
    {
        $request->validate([
            'name' => ['required', 'string', 'max:120'], 'email' => ['nullable', 'string', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'], 'interest' => ['nullable', 'string', 'max:160'],
            'size' => ['nullable', 'integer', 'between:1,1000000'], 'message' => ['nullable', 'string', 'max:1000'], 'consent' => $fromWeb ? ['accepted'] : ['nullable', 'boolean'],
            'source' => ['nullable', Rule::in(array_keys(LeadBook::SOURCES))],
        ], self::TEXTS);
        $clean = [];
        foreach (['name', 'email', 'phone', 'interest', 'message'] as $field) {
            $clean[$field] = $request->string($field)->trim()->value() ?: null;
        }
        if ($clean['email'] === null && $clean['phone'] === null) {
            throw ValidationException::withMessages(['email' => 'Falta un correo o un teléfono.']);
        }

        return [...$clean, ...($fromWeb ? self::utm($request) : []), 'email' => $clean['email'] === null ? null : mb_strtolower($clean['email']), 'size' => $request->integer('size') ?: null,
            'source' => $fromWeb ? 'WEB' : ($request->string('source')->value() ?: 'MANUAL'), 'consented_at' => $request->boolean('consent') ? now()->toIso8601String() : null];
    }

    /** @return array<string, string> de qué anuncio llegó, con el nombre de su columna */
    public static function utm(Request $request): array
    {
        $utm = [];
        foreach (['source', 'medium', 'campaign', 'content', 'term'] as $part) {
            $value = $request->input("utm.$part");
            // Lo escribe quien armó el anuncio: se recorta, no se rechaza a la persona por eso
            is_string($value) && trim($value) !== '' && $utm["utm_$part"] = mb_substr(Str::squish($value), 0, 150);
        }

        return $utm;
    }

    /**
     * Nombres y apellidos por separado. Si llega el nombre completo se parte en el primer espacio, y no se inventa nada.
     *
     * @return array{name: string, first_name: string, last_name: string|null}
     */
    private function named(string $name, ?string $last = null): array
    {
        $name = Str::squish($name);
        $last = Str::squish((string) $last);
        [$first, $rest] = $last !== '' ? [$name, $last] : [...explode(' ', $name, 2), ''];

        return ['name' => mb_substr(trim("$first $rest"), 0, 120), 'first_name' => $first, 'last_name' => $rest === '' ? null : $rest];
    }

    /**
     * Lo que le interesa: un curso o un paquete de los que hay, o un texto si todavía no se ofrece. Un texto que se llama
     * igual que un curso es ese curso. En NexoSkill, lo mismo con sus planes: ahí `interest` es la institución.
     *
     * @return array<string, string|null>
     */
    private function wants(?string $product, ?string $text): array
    {
        $plain = fn (string $title): string => Str::of($title)->ascii()->lower()->squish()->value();
        $found = array_values(array_filter($this->book->side->products(), fn (array $p): bool => $product !== null ? $p['id'] === $product : $text !== null && $plain($p['title']) === $plain($text)));
        if ($product !== null && $found === []) {
            throw ValidationException::withMessages(['product' => 'Elige uno de la lista.']);
        }
        $one = count($found) === 1 ? $found[0] : null;
        if ($this->book->side->tenantId() === null) {
            return ['plan' => $one === null ? $text : mb_substr($one['title'], 0, 60), 'plan_id' => $one['id'] ?? null];
        }

        return ['interest' => $one === null ? $text : mb_substr($one['title'], 0, 160), 'course_id' => $one !== null && ! $one['bundle'] ? $one['id'] : null, 'bundle_id' => $one !== null && $one['bundle'] ? $one['id'] : null];
    }

    /**
     * @param  array<string, string|int|null>  $lead
     * @param  array{last_name?: string|null, product?: string|null, own?: array<string, string|null>, contacts?: list<array<string, string|null>>, company?: string|null, country?: string|null}  $more  `company` y `own`, solo en una institución
     */
    public function add(array $lead, array $more = []): string
    {
        $country = $this->book->side->country();
        $wanted = $lead[$this->book->side->tenantId() === null ? 'plan' : 'interest'] ?? null;
        $lead = [...$lead, 'phone_full' => $this->full($lead['phone'] ?? null, $more['country'] ?? $country), ...(($more['company'] ?? null) === null ? [] : ['company' => $more['company']]), ...$this->named((string) $lead['name'], $more['last_name'] ?? null), ...$this->wants($more['product'] ?? null, $wanted === null ? null : (string) $wanted)];
        $id = (string) Str::uuid();
        $stage = $this->book->stages->first();
        $this->book->side->db()->transaction(function () use ($lead, $more, $id, $stage): void {
            $this->leads()->insert([...$lead, ...$this->owner(), 'id' => $id, 'stage_id' => $stage, 'created_at' => now(), 'stage_at' => now()]);
            $this->book->side->own()?->save('LEAD', [$id => $more['own'] ?? []]);
            foreach ($more['contacts'] ?? [] as $contact) {
                $this->of('contacts')->insert([...$this->owner(), ...$contact, 'lead_id' => $id]);
            }
            $this->of('moves')->insert([...$this->owner(), 'lead_id' => $id, 'stage_id' => $stage, 'entered_at' => now()]);
        });

        return $id;
    }

    /** El teléfono con su país, para poder escribirle. Null: con ese país no es un número posible. */
    private function full(string|int|null $phone, string $country): ?string
    {
        return $phone === null ? null : Country::phone((string) $phone, $country);
    }

    /**
     * Pone el país a los teléfonos que no lo tenían.
     *
     * @return array{done: int, wrong: int}
     */
    public function confirmPhones(Request $request): array
    {
        $request->validate(['country' => ['required', Rule::in(Country::codes())], 'ids' => ['required', 'array', 'min:1', 'max:500'], 'ids.*' => ['uuid', 'distinct']], ['country.*' => 'Elige un país.', 'ids.*' => 'Elige al menos uno.']);

        return $this->book->side->db()->transaction(function () use ($request): array {
            $done = $wrong = 0;
            foreach ($this->leads()->whereIn('id', $request->array('ids'))->whereNotNull('phone')->whereNull('phone_full')->orderBy('id')->lockForUpdate()->get(['id', 'phone']) as $lead) {
                $full = $this->full($lead->phone, $request->string('country')->value());
                $full === null ? $wrong++ : $done += $this->leads()->where('id', $lead->id)->update(['phone_full' => $full]);
            }

            return ['done' => $done, 'wrong' => $wrong];
        });
    }

    /** Solo cambia lo que se envía. */
    public function change(Request $request, string $id): void
    {
        $platform = $this->book->side->tenantId() === null;
        $peru = $this->book->side->country() === 'PE';
        $peru || $request->merge($request->has('ruc') ? ['ruc' => LeadSheet::document($request->string('ruc')->value()) ?: null] : []);
        $rules = [
            'name' => ['required', 'string', 'max:120'], 'email' => ['nullable', 'string', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'], 'interest' => ['nullable', 'string', 'max:160'],
            'size' => ['nullable', 'integer', 'between:1,1000000'], 'source' => ['required', Rule::in(array_keys(LeadBook::SOURCES))], 'plan' => ['nullable', 'string', 'max:60'], 'amount' => ['nullable', 'decimal:0,2', 'between:0,9999999'],
            'close_on' => ['nullable', 'date_format:Y-m-d'], 'ruc' => ['nullable', $peru ? 'regex:/^([0-9]{8}|[0-9]{11})$/D' : 'regex:'.LeadSheet::DOCUMENT], 'city' => ['nullable', 'string', 'max:80'], 'uses_now' => ['nullable', 'string', 'max:80'], 'no_contact' => ['required', 'boolean'],
            'owner_id' => ['nullable', 'uuid', Rule::in(array_keys($this->book->side->staff()))], ...($platform ? ['kind' => ['nullable', Rule::in(array_keys(LeadBook::KINDS))]] : []),
        ];
        $request->validate([...array_map(fn (array $r): array => ['sometimes', ...$r], $rules), ...self::tagRules(), 'last_name' => ['nullable', 'string', 'max:120'], 'company' => ['nullable', 'string', 'max:160'], 'phone_country' => ['nullable', Rule::in(Country::codes())], 'product' => ['nullable', 'uuid'], 'stage_id' => ['sometimes', 'required', 'uuid'], 'lost_reason' => ['nullable', 'string', 'max:200']], self::TEXTS);
        $this->book->side->db()->transaction(function () use ($request, $id, $rules, $platform): void {
            $lead = $this->locked($id);
            $changes = [];
            foreach (array_keys($rules) as $field) {
                if ($request->has($field)) {
                    $value = $request->input($field);
                    $changes[$field] = is_string($value) ? (trim($value) === '' ? null : trim($value)) : $value;
                }
            }
            if (isset($changes['name']) || $request->has('last_name')) {
                $changes = [...$changes, ...$this->named((string) ($changes['name'] ?? $lead->first_name ?? $lead->name), $request->string('last_name')->value())];
            }
            $wish = $platform ? 'plan' : 'interest';
            if ($request->has($wish) || $request->has('product')) {
                $changes = [...$changes, ...$this->wants($request->string('product')->value() ?: null, isset($changes[$wish]) ? (string) $changes[$wish] : null)];
            }
            $this->own($request, false, fn (array $own) => $this->book->side->own()?->save('LEAD', [$id => $own]));
            if (isset($changes['email']) && is_string($changes['email'])) {
                $changes['email'] = mb_strtolower($changes['email']);
            }
            if ((array_key_exists('email', $changes) ? $changes['email'] : $lead->email) === null && (array_key_exists('phone', $changes) ? $changes['phone'] : $lead->phone) === null) {
                throw ValidationException::withMessages(['email' => 'Falta un correo o un teléfono.']);
            }
            $country = $this->book->side->country();
            if (! $platform && $request->has('company')) {
                $changes['company'] = $request->string('company')->squish()->value() ?: null;
            }
            if (array_key_exists('phone', $changes) && ($changes['phone'] !== $lead->phone || $request->filled('phone_country'))) {
                $changes['phone_full'] = $this->full(is_string($changes['phone']) ? $changes['phone'] : null, $request->string('phone_country')->value() ?: $country);
            }
            if ($request->has('tags')) {
                $changes['tags'] = TicketFlow::toArray(self::tags($request));
            }
            $changes === [] || $this->leads()->where('id', $id)->update($changes);
            if (($changes['no_contact'] ?? $lead->no_contact) !== $lead->no_contact) {
                $this->write($id, 'SYSTEM', $request->boolean('no_contact') ? 'Pidió que no lo contacten.' : 'Ya se le puede contactar.');
            }
            if (array_key_exists('owner_id', $changes)) {
                $this->assign($lead, is_string($changes['owner_id']) ? $changes['owner_id'] : null);
            }
            $request->has('stage_id') && $this->move($lead, $request->string('stage_id')->value(), $request->string('lost_reason')->squish()->value());
        });
    }

    /**
     * Lo que se hace con varios a la vez.
     *
     * @return array{done: int, skipped: int}
     */
    public function several(Request $request): array
    {
        $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'], 'ids.*' => ['uuid', 'distinct'], 'do' => ['required', Rule::in(['owner', 'tag', 'stage', 'mail'])],
            'owner_id' => ['nullable', 'uuid', Rule::in(array_keys($this->book->side->staff()))], 'stage_id' => ['required_if:do,stage', 'uuid'], 'lost_reason' => ['nullable', 'string', 'max:200'],
            'tag' => ['required_if:do,tag', 'string', 'max:30'], 'subject' => ['required_if:do,mail', 'string', 'max:150'], 'body' => ['required_if:do,mail', 'string', 'max:4000'],
        ], ['tag.*' => 'Escribe la etiqueta, en hasta 30 letras.', ...self::TEXTS]);
        $do = $request->string('do')->value();

        return $this->book->side->db()->transaction(function () use ($request, $do): array {
            $leads = $this->leads()->whereIn('id', $request->array('ids'))->orderBy('id')->lockForUpdate()->get();
            $done = 0;
            foreach ($leads as $lead) {
                $tags = TicketFlow::words($lead->tags);
                $tag = mb_strtolower($request->string('tag')->squish()->value());
                // Una publicidad solo le llega a quien aceptó que le escriban
                if (($do === 'mail' && ($lead->email === null || $lead->no_contact || $lead->consented_at === null)) || ($do === 'tag' && (count($tags) >= 10 || in_array($tag, $tags, true)))) {
                    continue;
                }
                match ($do) {
                    'owner' => $this->give($lead, $request->string('owner_id')->value() ?: null),
                    'stage' => $this->move($lead, $request->string('stage_id')->value(), $request->string('lost_reason')->squish()->value()),
                    'tag' => $this->leads()->where('id', $lead->id)->update(['tags' => TicketFlow::toArray([...$tags, $tag])]),
                    default => $this->send($lead, $request->string('subject')->trim()->value(), $request->string('body')->trim()->value()),
                };
                $done++;
            }

            return ['done' => $done, 'skipped' => count($request->array('ids')) - $done];
        });
    }

    public function note(Request $request, string $id): void
    {
        $request->validate(['body' => ['required', 'string', 'max:4000'], 'kind' => ['nullable', Rule::in(['NOTE', 'CALL', 'WHATSAPP', 'EMAIL', 'MEETING'])], 'minutes' => ['nullable', 'integer', 'between:1,600'], 'tell' => ['nullable', 'array', 'max:20'], 'tell.*' => ['uuid', Rule::in(array_keys($this->book->side->staff()))]], self::TEXTS);
        $lead = $this->row($id);
        $this->book->side->db()->transaction(function () use ($request, $lead): void {
            $kind = $request->string('kind')->value() ?: 'NOTE';
            $this->write($lead->id, $kind, $request->string('body')->trim()->value(), in_array($kind, ['CALL', 'MEETING'], true) ? ($request->integer('minutes') ?: null) : null);
            /** @var list<string> $to */
            $to = array_values(array_diff(array_unique($request->array('tell')), [$this->book->side->me()['id']]));
            $to === [] || $this->book->side->tell($to, 'MENTION', $lead->id, self::called($lead));
        });
    }

    public function mail(Request $request, string $id): void
    {
        $request->validate(['subject' => ['required', 'string', 'max:150'], 'body' => ['required', 'string', 'max:4000']], self::TEXTS);
        $lead = $this->row($id);
        if ($lead->email === null || $lead->no_contact) {
            throw ValidationException::withMessages(['subject' => $lead->no_contact ? 'Pidió que no lo contacten.' : 'No tiene correo.']);
        }
        $this->book->side->db()->transaction(fn () => $this->send($lead, $request->string('subject')->trim()->value(), $request->string('body')->trim()->value()));
    }

    public function task(Request $request, string $id, ?string $task): void
    {
        $lead = $this->row($id);
        if ($task !== null && $request->has('done')) {
            $request->validate(['done' => ['required', 'boolean']]);
            $was = $this->of('tasks')->where('lead_id', $id)->where('id', $task)->first() ?? abort(404);
            $this->book->side->db()->transaction(function () use ($request, $id, $was): void {
                $this->of('tasks')->where('id', $was->id)->update(['done_at' => $request->boolean('done') ? now() : null]);
                $request->boolean('done') && $was->done_at === null && $this->write($id, 'SYSTEM', "Hecho: {$was->title}.");
            });

            return;
        }
        $request->validate(['title' => ['required', 'string', 'max:160'], 'kind' => ['nullable', Rule::in(['TASK', 'CALL', 'WHATSAPP', 'EMAIL', 'MEETING'])], 'on' => ['required', 'date_format:Y-m-d'], 'time' => ['nullable', 'date_format:H:i', 'required_if:kind,MEETING'],
            'url' => ['nullable', 'string', 'max:300', 'url:https'], 'invite' => ['nullable', 'boolean']], ['time.required_if' => 'Elige a qué hora es.', ...self::TEXTS]);
        $values = ['title' => $request->string('title')->squish()->value(), 'kind' => $request->string('kind')->value() ?: 'TASK', 'due_on' => $request->string('on')->value(), 'due_time' => $request->string('time')->value() ?: null, 'url' => $request->string('url')->value() ?: null];
        if ($request->boolean('invite') && ($lead->email === null || $lead->no_contact)) {
            throw ValidationException::withMessages(['invite' => $lead->no_contact ? 'Pidió que no lo contacten.' : 'No tiene correo.']);
        }
        $this->book->side->db()->transaction(function () use ($request, $id, $task, $values, $lead): void {
            if ($task === null) {
                $this->of('tasks')->insert([...$this->owner(), ...$values, 'lead_id' => $id]);
            } else {
                $this->of('tasks')->where('lead_id', $id)->where('id', $task)->update($values) === 1 || abort(404);
            }
            if ($request->boolean('invite')) {
                $day = Carbon::parse($values['due_on'])->settings(['locale' => 'es'])->isoFormat('dddd D [de] MMMM');
                $this->send($lead, $values['title'], "Hola, {$lead->name}:\n\nTe esperamos el $day".($values['due_time'] === null ? '' : " a las {$values['due_time']}").'.'.($values['url'] === null ? '' : "\n\nEntra con este enlace: {$values['url']}")."\n\nSi no puedes ese día, responde este correo.");
            }
        });
    }

    public function contact(Request $request, string $id, ?string $contact): void
    {
        $request->validate(['part' => ['nullable', Rule::in(['DECIDES', 'HANDLES'])], 'phone_country' => ['nullable', Rule::in(Country::codes())], 'name' => ['required', 'string', 'max:120'], 'job' => ['nullable', 'string', 'max:80'], 'email' => ['nullable', 'string', 'email', 'max:254'], 'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D']], self::TEXTS);
        $country = $this->book->side->country();
        $phone = $request->string('phone')->trim()->value() ?: null;
        $before = $contact === null ? null : $this->of('contacts')->where('lead_id', $id)->where('id', $contact)->first(['phone', 'phone_full']);
        $this->put('contacts', $id, $contact, ['part' => $request->string('part')->value() ?: null, 'phone_full' => Country::kept($phone, $request->string('phone_country')->value(), $country, $before?->phone, $before?->phone_full), 'name' => $request->string('name')->squish()->value(), 'job' => $request->string('job')->squish()->value() ?: null, 'email' => $request->string('email')->lower()->value() ?: null, 'phone' => $phone]);
    }

    public function proposal(Request $request, string $id, ?string $proposal): void
    {
        $request->validate(['title' => ['required', 'string', 'max:160'], 'amount' => ['nullable', 'decimal:0,2', 'between:0,9999999'], 'sent_on' => ['required', 'date_format:Y-m-d'], 'valid_until' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:sent_on'],
            'status' => ['required', Rule::in(['SENT', 'ACCEPTED', 'REJECTED'])], 'note' => ['nullable', 'string', 'max:4000']], ['title.*' => 'Escribe el nombre de la propuesta, en hasta 160 letras.', ...self::TEXTS]);
        $title = $request->string('title')->squish()->value();
        $this->book->side->db()->transaction(function () use ($request, $id, $proposal, $title): void {
            $this->put('proposals', $id, $proposal, ['title' => $title, 'amount' => $request->input('amount') ?: null, 'sent_on' => $request->string('sent_on')->value(), 'valid_until' => $request->string('valid_until')->value() ?: null, 'status' => $request->string('status')->value(), 'note' => $request->string('note')->trim()->value() ?: null]);
            $proposal === null && $this->write($id, 'SYSTEM', "Agregó la propuesta «{$title}».");
        });
    }

    /** @param 'tasks'|'contacts'|'proposals' $what */
    public function drop(string $what, string $id, string $row): void
    {
        $this->row($id);
        $this->of($what)->where('lead_id', $id)->where('id', $row)->delete() === 1 || abort(404);
    }

    public function saveView(Request $request, ?string $view): void
    {
        $rules = LeadBook::filterRules();
        $request->validate(['name' => ['required', 'string', 'max:60'], 'shared' => ['required', 'boolean'], 'filters' => ['present', 'array:'.implode(',', array_keys($rules))], ...array_combine(array_map(fn (string $f): string => "filters.$f", array_keys($rules)), $rules)], ['name.*' => 'Escribe el nombre, en hasta 60 letras.', ...self::TEXTS]);
        $values = ['name' => $request->string('name')->squish()->value(), 'shared' => $request->boolean('shared'), 'filters_json' => json_encode(array_filter($request->array('filters')), JSON_THROW_ON_ERROR)];
        if ($view === null) {
            $this->of('views')->insert([...$this->owner(), ...$values, 'owner_id' => $this->book->side->me()['id']]);
        } else {
            $this->of('views')->where('id', $view)->where('owner_id', $this->book->side->me()['id'])->update($values) === 1 || abort(404);
        }
    }

    public function dropView(string $view): void
    {
        $this->of('views')->where('id', $view)->where('owner_id', $this->book->side->me()['id'])->delete() === 1 || abort(404);
    }

    /**
     * Los de un Excel. Quien ya está, por su correo, teléfono o RUC, no se repite.
     *
     * @return array{created: int, assumed: int, repeated: list<array{row: int, name: string}>, errors: list<array{row: int, message: string}>}
     *
     * @throws UnreadableFile
     */
    public function import(string $path, string $extension): array
    {
        $columns = null;
        /** @var array<int, string> $own en qué columna viene cada dato propio */
        $own = [];
        $result = ['created' => 0, 'assumed' => 0, 'repeated' => [], 'errors' => []];
        $platform = $this->book->side->tenantId() === null;
        $country = $this->book->side->country();
        $fields = $this->book->side->own()?->all('LEAD') ?? [];
        foreach (SheetReader::rows($path, $extension) as $number => $cells) {
            $cells = array_map(trim(...), $cells);
            if ($columns === null) {
                $columns = LeadSheet::columns($cells, $platform, array_column($fields, 'name'));
                foreach ($fields as $f) {
                    foreach ($cells as $i => $cell) {
                        SheetReader::plain($cell) === SheetReader::plain($f['name']) && ! in_array($i, $columns, true) && $own[$i] = $f['id'];
                    }
                }

                continue;
            }
            if ($number > 2001) {
                throw new UnreadableFile('Sube hasta 2000 filas por archivo.');
            }
            [$lead, $problem] = LeadSheet::lead($columns, $cells, $platform, $country === 'PE');
            $sent = [];
            foreach ($own as $i => $field) {
                $sent[$field] = $cells[$i] ?? '';
            }
            [$values, $wrong] = $this->book->side->own()?->check('LEAD', $sent, true) ?? [[], []];
            $problem ??= array_values($wrong)[0] ?? null;
            if ($problem !== null) {
                $result['errors'][] = ['row' => $number, 'message' => $problem];
            } elseif ($this->book->twins($lead['email'], $lead['phone'], $lead['ruc']) !== []) {
                $result['repeated'][] = ['row' => $number, 'name' => $lead['name']];
            } else {
                ['last_name' => $last, 'company' => $company] = $lead;
                unset($lead['last_name'], $lead['company']);
                $this->add([...$lead, 'owner_id' => $this->book->side->me()['id'], 'source' => 'IMPORT'], ['last_name' => $last, 'company' => $platform ? null : $company, 'own' => $values]);
                $result['created']++;
                // Los que llegaron sin país: se tomó el de la institución, y se dice cuántos
                $lead['phone'] !== null && ! str_starts_with($lead['phone'], '+') && $result['assumed']++;
            }
        }
        $columns === null && throw new UnreadableFile('El archivo está vacío.');

        return $result;
    }

    /** Si alguien pide que borren sus datos, se borran con todo su historial. */
    public function delete(string $id): void
    {
        $this->leads()->where('id', $id)->delete() === 1 || abort(404);
    }

    /** El aula que nació de este prospecto. Con una prueba, queda anotado cuándo termina. */
    public function becameClient(string $id, string $client, string $name, bool $trial): void
    {
        $lead = $this->locked($id);
        $until = $trial ? $this->book->today()->addDays(30)->toDateString() : null;
        $this->leads()->where('id', $id)->update(['client_id' => $client, 'trial_until' => $until]);
        $this->write($id, 'SYSTEM', $trial ? "Creó el aula «{$name}», para probar 30 días." : "Creó el aula «{$name}».");
        $stage = $this->book->stages->of($trial ? 'TRIAL' : 'WON');
        $stage === null || $this->move($lead, $stage, '');
        if ($until !== null) {
            $this->of('tasks')->insert([...$this->owner(), 'lead_id' => $id, 'kind' => 'TRIAL', 'title' => 'Termina la prueba', 'due_on' => $until]);
        }
    }

    public function locked(string $id): stdClass
    {
        return $this->leads()->where('id', $id)->lockForUpdate()->first() ?? abort(404);
    }

    private function move(stdClass $lead, string $to, string $reason): void
    {
        $stages = $this->book->stages->all();
        $next = $stages[$to] ?? throw ValidationException::withMessages(['stage_id' => 'Elige una etapa.']);
        $lost = $next->kind === 'LOST';
        if ($lost && $reason === '') {
            throw ValidationException::withMessages(['lost_reason' => 'Escribe por qué se perdió.']);
        }
        if ($lead->stage_id === $to) {
            $lost && $this->leads()->where('id', $lead->id)->update(['lost_reason' => $reason]);

            return;
        }
        $closed = $lost || $next->kind === 'WON';
        $this->leads()->where('id', $lead->id)->update(['stage_id' => $to, 'stage_at' => now(), 'closed_at' => $closed ? now() : null, 'lost_reason' => $lost ? $reason : null]);
        $this->of('moves')->where('lead_id', $lead->id)->whereNull('left_at')->update(['left_at' => now()]);
        $this->of('moves')->insert([...$this->owner(), 'lead_id' => $lead->id, 'stage_id' => $to, 'entered_at' => now()]);
        // Cerrado, ya no queda nada por hacer
        $closed && $this->of('tasks')->where('lead_id', $lead->id)->whereNull('done_at')->delete();
        $this->write($lead->id, 'SYSTEM', "Pasó de «{$stages[$lead->stage_id]->name}» a «{$next->name}».".($lost ? " Motivo: $reason" : ''));
    }

    private function give(stdClass $lead, ?string $owner): void
    {
        $this->leads()->where('id', $lead->id)->update(['owner_id' => $owner]);
        $this->assign($lead, $owner);
    }

    /** Le avisa a quien le toca, si se lo dio otra persona. */
    private function assign(stdClass $lead, ?string $owner): void
    {
        if ($owner !== null && $owner !== $lead->owner_id && $owner !== $this->book->side->me()['id']) {
            $this->book->side->tell([$owner], 'ASSIGNED', $lead->id, self::called($lead));
        }
    }

    private function send(stdClass $lead, string $subject, string $body): void
    {
        $this->book->side->mail((string) $lead->email, $subject, Marks::plain($body));
        $this->write($lead->id, 'EMAIL', mb_substr("**{$subject}**\n\n{$body}", 0, 4000));
    }

    private function write(string $id, string $kind, string $body, ?int $minutes = null): void
    {
        $this->of('notes')->insert([...$this->owner(), 'lead_id' => $id, 'author' => mb_substr($this->book->side->me()['name'], 0, 160), 'kind' => $kind, 'minutes' => $minutes, 'body' => $body]);
    }

    /** @param array<string, mixed> $values */
    private function put(string $what, string $id, ?string $row, array $values): void
    {
        $this->row($id);
        if ($row === null) {
            $this->of($what)->insert([...$this->owner(), ...$values, 'lead_id' => $id]);
        } else {
            $this->of($what)->where('lead_id', $id)->where('id', $row)->update($values) === 1 || abort(404);
        }
    }

    private function row(string $id): stdClass
    {
        return $this->leads()->where('id', $id)->first() ?? abort(404);
    }

    private static function called(stdClass $lead): string
    {
        return $lead->interest === null ? $lead->name : "{$lead->name}, {$lead->interest}";
    }

    /** @return array<string, list<string>> */
    private static function tagRules(): array
    {
        return ['tags' => ['sometimes', 'array', 'max:10'], 'tags.*' => ['string', 'max:30']];
    }

    /** @return list<string> */
    private static function tags(Request $request): array
    {
        return array_values(array_unique(array_filter(array_map(fn (mixed $t): string => is_string($t) ? mb_strtolower(Str::squish($t)) : '', $request->array('tags')))));
    }

    /**
     * Los datos propios que llegaron, ya revisados.
     *
     * @param  callable(array<string, string|null>): mixed  $use
     */
    private function own(Request $request, bool $creating, callable $use): void
    {
        [$clean, $errors] = $this->book->side->own()?->check('LEAD', $request->input('own'), $creating) ?? [[], []];
        $errors === [] ? $use($clean) : throw ValidationException::withMessages($errors);
    }

    /**
     * Lo demás que se anota al registrar a alguien.
     *
     * @return array{last_name?: string|null, product?: string|null, own?: array<string, string|null>, contacts?: list<array<string, string|null>>, company?: string|null, country?: string|null}
     */
    public function details(Request $request): array
    {
        $request->validate(['company' => ['nullable', 'string', 'max:160'], 'phone_country' => ['nullable', Rule::in(Country::codes())], 'contacts.*.part' => ['nullable', Rule::in(['DECIDES', 'HANDLES'])], 'contacts.*.phone_country' => ['nullable', Rule::in(Country::codes())], 'last_name' => ['nullable', 'string', 'max:120'], 'product' => ['nullable', 'uuid'], 'contacts' => ['nullable', 'array', 'max:10'], 'contacts.*.name' => ['required', 'string', 'max:120'], 'contacts.*.job' => ['nullable', 'string', 'max:80'],
            'contacts.*.email' => ['nullable', 'string', 'email', 'max:254'], 'contacts.*.phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D']], ['contacts.*.name.*' => 'Escribe su nombre, en hasta 120 letras.', 'contacts.*.email.*' => 'Escribe un correo válido.', 'contacts.*.phone.*' => 'Escribe solo números, hasta 20.', 'last_name.*' => 'Admite hasta 120 letras.', ...self::TEXTS]);
        $own = [];
        $this->own($request, true, function (array $clean) use (&$own): void {
            $own = $clean;
        });
        $text = fn (string $field): ?string => $request->string($field)->squish()->value() ?: null;
        $usual = $this->book->side->country();

        return ['company' => $this->book->side->tenantId() === null ? null : $text('company'), 'country' => $text('phone_country'), 'last_name' => $text('last_name'), 'product' => $text('product'), 'own' => $own, 'contacts' => array_map(fn (int $i): array => ['part' => $text("contacts.$i.part"), 'name' => $text("contacts.$i.name"), 'job' => $text("contacts.$i.job"),
            'email' => $text("contacts.$i.email"), 'phone' => $phone = $text("contacts.$i.phone"), 'phone_full' => Country::kept($phone, $text("contacts.$i.phone_country"), $usual)], array_keys(array_values($request->array('contacts'))))];
    }

    /** @return array{tenant_id?: string} */
    private function owner(): array
    {
        $tenant = $this->book->side->tenantId();

        return $tenant === null ? [] : ['tenant_id' => $tenant];
    }

    private function leads(): Builder
    {
        return $this->at($this->book->side->table());
    }

    private function of(string $what): Builder
    {
        return $this->at("{$this->book->side->table()}_$what");
    }

    private function at(string $table): Builder
    {
        return $this->book->side->db()->table($table)->when($this->book->side->tenantId() !== null, fn (Builder $q) => $q->where('tenant_id', $this->book->side->tenantId()));
    }
}
