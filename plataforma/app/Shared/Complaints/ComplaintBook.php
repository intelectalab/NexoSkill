<?php

declare(strict_types=1);

namespace App\Shared\Complaints;

use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use stdClass;

/**
 * Un Libro de Reclamaciones: el de una institución o el de NexoSkill. Cada hoja tiene su número, una fecha límite y una sola
 * respuesta. Nada se borra ni se corrige: la base tampoco lo permite.
 */
final readonly class ComplaintBook
{
    /** Días hábiles para responder. No descuenta feriados: así la fecha nunca queda después de la que corresponde. */
    public const int DAYS = 15;

    /** @param string|null $tenantId null: el libro de NexoSkill */
    public function __construct(private Connection $db, private string $table, private ?string $tenantId = null) {}

    /** @return array<string, string|null> */
    public static function read(Request $request): array
    {
        $request->validate([
            'kind' => ['required', Rule::in(['CLAIM', 'GRIEVANCE'])],
            'name' => ['required', 'string', 'max:120'],
            'document' => ['required', 'string', 'min:6', 'max:20', 'regex:/^[A-Za-z0-9 .-]+$/D'],
            'email' => ['required', 'string', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'],
            'address' => ['required', 'string', 'max:200'],
            'guardian' => ['nullable', 'string', 'max:120'],
            'service' => ['required', 'string', 'max:160'],
            'amount' => ['nullable', 'numeric', 'decimal:0,2', 'between:0,9999999'],
            'detail' => ['required', 'string', 'max:3000'],
            'request' => ['required', 'string', 'max:1000'],
        ], [
            'kind.*' => 'Elige si es un reclamo o una queja.', 'name.*' => 'Escribe tu nombre completo.', 'document.*' => 'Escribe el número de tu documento, sin símbolos.',
            'email.*' => 'Escribe un correo válido: ahí llega la respuesta.', 'phone.*' => 'Escribe solo números.', 'address.*' => 'Escribe tu dirección, en hasta 200 letras.',
            'guardian.*' => 'Admite hasta 120 letras.', 'service.*' => 'Escribe qué contrataste, en hasta 160 letras.', 'amount.*' => 'Escribe el monto en números, por ejemplo 120.50.',
            'detail.*' => 'Cuenta qué pasó, en hasta 3000 letras.', 'request.*' => 'Escribe qué pides, en hasta 1000 letras.',
        ]);

        $clean = [];
        foreach (['kind', 'name', 'document', 'email', 'phone', 'address', 'guardian', 'service', 'amount', 'detail', 'request'] as $field) {
            $clean[$field] = $request->string($field)->trim()->value() ?: null;
        }
        $clean['amount'] ??= $request->filled('amount') ? '0' : null;
        $clean['email'] = mb_strtolower((string) $clean['email']);

        return $clean;
    }

    public static function readAnswer(Request $request): string
    {
        $request->validate(['answer' => ['required', 'string', 'min:10', 'max:3000']], ['answer.*' => 'Escribe una respuesta completa, en hasta 3000 letras.']);

        return $request->string('answer')->trim()->value();
    }

    /**
     * @param  array<string, string|null>  $sheet
     * @return array<string, mixed> la hoja, con su número y su fecha límite
     */
    public function record(array $sheet, string $timezone): array
    {
        return $this->db->transaction(function () use ($sheet, $timezone): array {
            // Dos a la vez no pueden llevarse el mismo número
            $this->db->select('select pg_advisory_xact_lock(hashtext(?))', [$this->table.($this->tenantId ?? '')]);
            $today = Carbon::now($timezone);
            $last = $this->query()->where('code', 'like', "LR-{$today->year}-%")->max($this->db->raw('substr(code, 9)::int'));
            $id = (string) Str::uuid();
            $row = [...$sheet, 'id' => $id, 'code' => sprintf('LR-%d-%04d', $today->year, (is_numeric($last) ? (int) $last : 0) + 1), 'due_on' => $today->copy()->addWeekdays(self::DAYS)->toDateString()];
            $this->db->table($this->table)->insert($this->tenantId === null ? $row : [...$row, 'tenant_id' => $this->tenantId]);

            return $this->find($id);
        });
    }

    /** @return array{data: list<array<string, mixed>>, waiting: int, meta: array{total: int, page: int, pages: int}} */
    public function page(bool $answered): array
    {
        $page = $this->query()->whereNull('answered_at', not: $answered)->orderBy('created_at', $answered ? 'desc' : 'asc')->orderBy('id')->paginate(25);

        return ['data' => array_values(array_map(self::shown(...), $page->items())), 'waiting' => $this->query()->whereNull('answered_at')->count(), 'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]];
    }

    /** @return array<string, mixed> */
    public function answer(string $id, string $answer, string $by): array
    {
        $changed = $this->query()->where('id', $id)->whereNull('answered_at')->update(['answer' => $answer, 'answered_at' => now(), 'answered_by' => $by]);
        abort_if($changed === 0 && $this->query()->where('id', $id)->exists(), 409, 'Ya tiene respuesta, y no se puede cambiar.');

        return $this->find($id);
    }

    /** @return array<string, mixed> */
    private function find(string $id): array
    {
        return self::shown($this->query()->where('id', $id)->first() ?? abort(404));
    }

    private function query(): Builder
    {
        return $this->db->table($this->table)->when($this->tenantId !== null, fn ($q) => $q->where('tenant_id', $this->tenantId));
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $c): array
    {
        return [
            'id' => $c->id, 'code' => $c->code, 'kind' => $c->kind, 'name' => $c->name, 'document' => $c->document, 'email' => $c->email, 'phone' => $c->phone, 'address' => $c->address,
            'guardian' => $c->guardian, 'service' => $c->service, 'amount' => $c->amount, 'detail' => $c->detail, 'request' => $c->request,
            'at' => $c->created_at, 'due_on' => $c->due_on, 'answer' => $c->answer, 'answered_at' => $c->answered_at,
        ];
    }
}
