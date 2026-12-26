<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Shared\Complaints\ComplaintBook;
use App\Shared\Text\Marks;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las consultas que las instituciones le hacen a NexoSkill, y su Libro de Reclamaciones. La base no le muestra las de adentro de cada una. */
final class SupportStore
{
    /** @return LengthAwarePaginator<int, stdClass> */
    public function page(string $status): LengthAwarePaginator
    {
        return $this->query()->where('t.status', $status)
            ->when($status === 'OPEN', fn (Builder $q) => $q->orderByRaw("array_position(array['HIGH','MEDIUM','LOW'], t.priority::text)"))
            ->orderBy('t.last_at', $status === 'OPEN' ? 'asc' : 'desc')->orderBy('t.id')->paginate(25);
    }

    public function waiting(): int
    {
        return $this->query()->where('t.status', 'OPEN')->count();
    }

    public function find(string $id): stdClass
    {
        return $this->query()->where('t.id', $id)->first() ?? abort(404);
    }

    /** @return list<stdClass> */
    public function messages(string $id): array
    {
        return array_values($this->db()->table('support_messages')->where('ticket_id', $id)->orderBy('created_at')->get()->all());
    }

    /** De qué institución es un archivo que alguien puso en una consulta a NexoSkill. Nulo si ninguna lo muestra. */
    public function institutionOfFile(string $file): ?string
    {
        $found = $this->db()->table('support_messages as m')->join('support_tickets as t', 't.id', '=', 'm.ticket_id')->where('t.scope', 'PLATFORM')
            ->where('m.body', 'like', "%$file%")->get(['m.tenant_id', 'm.body'])->first(fn (stdClass $m): bool => Marks::shows($m->body, $file));

        return $found?->tenant_id;
    }

    public function answer(string $id, string $body, string $adminId): stdClass
    {
        return $this->db()->transaction(function () use ($id, $body, $adminId): stdClass {
            $ticket = $this->find($id);
            $this->db()->table('support_messages')->insert(['tenant_id' => $ticket->tenant_id, 'ticket_id' => $id, 'platform_admin_id' => $adminId, 'body' => $body]);
            $this->db()->table('support_tickets')->where('id', $id)->update(['status' => 'ANSWERED', 'last_at' => now(), 'author_unread' => true]);

            return $ticket;
        });
    }

    /** @param array<string, string> $values */
    public function change(string $id, array $values): void
    {
        $this->find($id);
        $this->db()->table('support_tickets')->where('id', $id)->update($values);
    }

    public function book(): ComplaintBook
    {
        return new ComplaintBook($this->db(), 'platform_complaints');
    }

    private function query(): Builder
    {
        return $this->db()->table('support_tickets as t')->join('tenants as i', 'i.id', '=', 't.tenant_id')->where('t.scope', 'PLATFORM')->select(['t.*', 'i.name as institution']);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
