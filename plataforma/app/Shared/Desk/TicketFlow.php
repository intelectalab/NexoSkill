<?php

declare(strict_types=1);

namespace App\Shared\Desk;

use Illuminate\Database\Connection;
use Illuminate\Support\Carbon;
use stdClass;

/** El recorrido de un ticket: a qué área llega, quién lo recibe y cuánto queda para atenderlo. */
final readonly class TicketFlow
{
    /** Cómo le afecta a quien pregunta propone la prioridad; quien atiende la ajusta. */
    public const array IMPACTS = ['BLOCKED' => 'HIGH', 'PARTIAL' => 'MEDIUM', 'QUESTION' => 'LOW'];

    public const array PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW'];

    /** Los estados en que se espera a quien atiende. */
    public const array OPEN = ['OPEN', 'IN_PROGRESS'];

    /** Respondiendo antes de estos días, un ticket resuelto se abre otra vez. */
    public const int REOPEN_DAYS = 7;

    public function __construct(private Connection $db, private bool $platform, private string $zone) {}

    public function area(?string $id): ?stdClass
    {
        return $id === null ? null : $this->db->table($this->prefix().'support_areas')->where('id', $id)
            ->first(['id', 'name', 'urgent_hours', 'high_hours', 'medium_hours', 'low_hours', 'days', 'opens', 'closes']);
    }

    /** Al que tiene menos abiertos entre quienes atienden el área y no están de vacaciones. Nulo si el área se reparte a mano. */
    public function receiver(string $areaId): ?string
    {
        if ($this->db->table($this->prefix().'support_areas')->where('id', $areaId)->value('share') !== 'LEAST') {
            return null;
        }
        $who = $this->db->table($this->prefix().'support_area_people as p')->where('p.area_id', $areaId)
            ->where(fn ($q) => $q->whereNull('p.away_until')->orWhere('p.away_until', '<', Carbon::now($this->zone)->toDateString()))
            ->orderByRaw("(select count(*) from support_tickets t where t.{$this->column('assignee_id')} = p.person_id and t.status not in ('SOLVED','CLOSED'))")->orderBy('p.person_id')->value('p.person_id');

        return is_string($who) ? $who : null;
    }

    /** Las horas hábiles que da el área a esa prioridad. */
    public static function hours(?stdClass $area, string $priority): ?int
    {
        return $area === null ? null : (int) $area->{mb_strtolower($priority).'_hours'};
    }

    /** @return array<string, mixed> el reloj corriendo, con estos minutos por delante o con todos los de su prioridad */
    public function running(?stdClass $area, string $priority, ?int $minutes = null): array
    {
        $hours = self::hours($area, $priority);
        if ($area === null || $hours === null) {
            return $this->stopped(null);
        }
        $minutes = max(0, $minutes ?? $hours * 60);
        $clock = $this->clock($area);
        // Se avisa una hora antes, o con la cuarta parte del plazo si es más corto
        $margin = min(60, intdiv($hours * 60, 4));

        return ['due_at' => $clock->add(now(), $minutes), 'warn_at' => $clock->add(now(), max(0, $minutes - $margin)), 'minutes_left' => null, 'told' => 0];
    }

    /** @return array<string, mixed> */
    public function stopped(?int $left): array
    {
        return ['due_at' => null, 'warn_at' => null, 'minutes_left' => $left, 'told' => 0];
    }

    /** Lo que le queda a un ticket, en minutos de atención. */
    public function left(stdClass $ticket, ?stdClass $area): ?int
    {
        return match (true) {
            $ticket->due_at === null => $ticket->minutes_left,
            $area === null => null,
            default => $this->clock($area)->between(now(), Carbon::parse($ticket->due_at)),
        };
    }

    public function note(stdClass $ticket, ?string $me, string $what, ?string $before = null, ?string $after = null): void
    {
        $this->db->table('support_ticket_events')->insert(['tenant_id' => $ticket->tenant_id, 'ticket_id' => $ticket->id, $this->platform ? 'platform_admin_id' : 'author_id' => $me, 'what' => $what,
            'before' => $before === null ? null : mb_substr($before, 0, 200), 'after' => $after === null ? null : mb_substr($after, 0, 200)]);
    }

    /** En qué columna guarda cada lado su área y su responsable. */
    public function column(string $name): string
    {
        return $this->platform ? "platform_$name" : $name;
    }

    public function prefix(): string
    {
        return $this->platform ? 'platform_' : '';
    }

    private function clock(stdClass $area): WorkingClock
    {
        return new WorkingClock(self::numbers($area->days), $area->opens, $area->closes, $this->zone, $this->holidays());
    }

    /** @return array<string, mixed> los de hoy en adelante */
    private function holidays(): array
    {
        return $this->db->table($this->prefix().'support_holidays')->where('day', '>=', Carbon::now($this->zone)->toDateString())->pluck('name', 'day')->all();
    }

    /** @return list<int> */
    public static function numbers(string $array): array
    {
        return array_map(intval(...), self::words($array));
    }

    /** @return list<string> un arreglo de PostgreSQL sin comas ni comillas dentro de cada valor */
    public static function words(string $array): array
    {
        return array_values(array_filter(array_map(fn (?string $x): string => trim((string) $x, '"'), str_getcsv(trim($array, '{}'), ',', '"', '\\')), fn (string $x): bool => $x !== ''));
    }

    /** @param list<string|int> $values */
    public static function toArray(array $values): string
    {
        return '{'.implode(',', array_map(fn (string|int $v): string => is_int($v) ? (string) $v : '"'.addcslashes($v, '"\\').'"', $values)).'}';
    }
}
