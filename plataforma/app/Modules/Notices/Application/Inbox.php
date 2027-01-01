<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Los avisos de quien pregunta. */
final readonly class Inbox
{
    private const int SHOWN = 50;

    public function __construct(private TenantContext $context, private CurrentPerson $person) {}

    /** @return array{unread: int, total: int, items: list<array<string, mixed>>} total: cuántos hay, aunque aquí vaya una parte */
    public function show(int $page = 1): array
    {
        $mine = DB::table('notifications')->where('user_id', $this->person->id());

        return ['unread' => (clone $mine)->where('status', '<>', 'READ')->count(), 'total' => (clone $mine)->count(),
            'items' => array_values($mine->orderByDesc('created_at')->orderBy('id')->forPage($page, self::SHOWN)->get(['id', 'template_code', 'severity', 'action_path', 'payload', 'status', 'created_at'])->map(fn (stdClass $n): array => [
                'id' => $n->id, 'kind' => $n->template_code, 'path' => $n->action_path, 'at' => $n->created_at, 'read' => $n->status === 'READ', 'severity' => $n->severity,
                ...array_intersect_key((array) json_decode($n->payload, true), ['title' => 1, 'body' => 1, 'action' => 1]),
            ])->all())];
    }

    /** Leer uno o, sin decir cuál, todos. */
    public function read(?string $id): void
    {
        $this->context->elevate(fn () => DB::table('notifications')->where('user_id', $this->person->id())->where('status', '<>', 'READ')
            ->when($id !== null, fn ($q) => $q->where('id', $id))->update(['status' => 'READ']));
    }

    /** @return array{email: bool, quiet: bool} */
    public function preferences(): array
    {
        $row = DB::table('notification_preferences')->where('user_id', $this->person->id())->where('channel', 'EMAIL')->first(['is_enabled', 'quiet_hours']);

        return ['email' => $row->is_enabled ?? true, 'quiet' => $row->quiet_hours ?? true];
    }

    public function prefer(bool $email, bool $quiet): void
    {
        DB::table('notification_preferences')->upsert(['tenant_id' => $this->context->tenantId(), 'user_id' => $this->person->id(), 'channel' => 'EMAIL', 'is_enabled' => $email, 'quiet_hours' => $quiet],
            ['tenant_id', 'user_id', 'channel'], ['is_enabled', 'quiet_hours']);
    }
}
