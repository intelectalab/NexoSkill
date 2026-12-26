<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\Contracts\TransferBook;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class Transfers implements TransferBook
{
    public function __construct(private Signups $signups) {}

    public function institutions(string $email): array
    {
        return array_values($this->teaching($email)->orderBy('t.name')->get(['t.id', 't.name'])->map(fn (stdClass $t): array => ['id' => (string) $t->id, 'name' => (string) $t->name])->all());
    }

    public function personalAccount(string $email): ?string
    {
        $slug = $this->signups->teacherAddress($email);

        return $slug === null ? null : Signups::address($slug);
    }

    public function ask(string $from, string $email, string $to, array $items): string
    {
        $teacher = $this->teaching($email)->where('t.id', $to)->value('u.id');
        if (! is_string($teacher)) {
            throw ValidationException::withMessages(['to' => 'Elige una institución donde ya entras como docente con este mismo correo.']);
        }
        $id = (string) Str::uuid7();
        try {
            $this->db()->table('content_transfers')->insert(['id' => $id, 'from_tenant' => $from, 'to_tenant' => $to, 'teacher_id' => $teacher, 'items_json' => json_encode($items, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['to' => 'Ya tienes un pedido en curso con esa institución. Espera a que termine.']);
        }

        return $id;
    }

    public function sent(string $from): array
    {
        return $this->list(fn (Builder $q) => $q->where('x.from_tenant', $from));
    }

    public function received(string $to): array
    {
        return $this->list(fn (Builder $q) => $q->where('x.to_tenant', $to));
    }

    public function decide(string $id, string $to, bool $accept): bool
    {
        return $this->db()->table('content_transfers')->where('id', $id)->where('to_tenant', $to)->where('status', 'ASKED')->update(['status' => $accept ? 'ACCEPTED' : 'REJECTED', 'decided_at' => now()]) === 1;
    }

    public function accepted(string $id): ?array
    {
        $x = $this->db()->table('content_transfers')->where('id', $id)->where('status', 'ACCEPTED')->first();

        return $x === null ? null : ['from' => (string) $x->from_tenant, 'to' => (string) $x->to_tenant, 'teacher_id' => (string) $x->teacher_id, 'items' => json_decode($x->items_json, true, flags: JSON_THROW_ON_ERROR)];
    }

    public function finish(string $id, array $report): void
    {
        $done = array_filter($report, fn (array $r): bool => $r['done']) !== [];
        $this->db()->table('content_transfers')->where('id', $id)->where('status', 'ACCEPTED')->update(['status' => $done ? 'DONE' : 'FAILED', 'report_json' => json_encode($report, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'finished_at' => now()]);
    }

    /**
     * @param  callable(Builder): Builder  $which
     * @return list<array{id: string, from: string, to: string, teacher: string, teacher_id: string, status: string, items: list<array{type: 'COURSE'|'BANK', id: string|null, title: string}>, report: list<array{title: string, done: bool, note: string|null, left: list<string>}>|null, created_at: string}>
     */
    private function list(callable $which): array
    {
        return array_values($which($this->db()->table('content_transfers as x')->join('tenants as a', 'a.id', '=', 'x.from_tenant')->join('tenants as b', 'b.id', '=', 'x.to_tenant')
            ->join('users as u', fn ($j) => $j->on('u.id', '=', 'x.teacher_id')->on('u.tenant_id', '=', 'x.to_tenant')))->orderByDesc('x.created_at')->limit(50)
            ->get(['x.*', 'a.name as from_name', 'b.name as to_name', DB::raw("u.first_name || ' ' || u.last_name as teacher")])
            ->map(fn (stdClass $x): array => ['id' => (string) $x->id, 'from' => (string) $x->from_name, 'to' => (string) $x->to_name, 'teacher' => trim($x->teacher), 'teacher_id' => (string) $x->teacher_id, 'status' => (string) $x->status,
                'items' => json_decode($x->items_json, true, flags: JSON_THROW_ON_ERROR), 'report' => $x->report_json === null ? null : json_decode($x->report_json, true, flags: JSON_THROW_ON_ERROR), 'created_at' => Carbon::parse($x->created_at)->toIso8601String()])->all());
    }

    private function teaching(string $email): Builder
    {
        return $this->db()->table('users as u')->join('tenants as t', 't.id', '=', 'u.tenant_id')->join('user_roles as x', fn ($j) => $j->on('x.tenant_id', '=', 'u.tenant_id')->on('x.user_id', '=', 'u.id'))
            ->join('roles as r', fn ($j) => $j->on('r.tenant_id', '=', 'x.tenant_id')->on('r.id', '=', 'x.role_id'))
            ->where('t.kind', 'INSTITUTION')->where('t.status', 'ACTIVE')->where('r.base_role', 'TEACHER')->where('u.status', 'ACTIVE')->where('u.email', $email);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
