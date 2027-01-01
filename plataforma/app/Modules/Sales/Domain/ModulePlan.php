<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

use Illuminate\Support\Carbon;

/** Vender por módulos: un pago para empezar y luego cuotas. La posición 0 es el pago inicial. */
final readonly class ModulePlan
{
    /** Contando el inicial. */
    public const int MOST = 12;

    /**
     * @param  non-empty-list<int>  $amounts  en céntimos
     * @param  array<int, array<string, string>>  $opens  los módulos que abre cada pago: su nombre, por identificador
     * @param  'SAME_DAY'|'NEXT_MONTH'|'DATE'  $firstPart  cuándo se paga la primera cuota; NEXT_MONTH: un período después
     * @param  int|null  $dueDay  null: el mismo día del mes en que compró. Solo si vence por meses
     * @param  'DAY'|'WEEK'|'MONTH'  $unit  cada cuánto vence, con $every: cada 2 semanas
     * @param  bool  $mayAdvance  pagar antes abre antes; si no, el módulo espera a su fecha
     * @param  'DATE'|'DONE'|'FIRST'  $dueBy  cuándo toca cada cuota: en su fecha, al terminar el módulo anterior, o lo que ocurra primero
     * @param  array<int, string|null>  $after  el módulo que va antes de lo que abre cada pago
     */
    public function __construct(
        public array $amounts, public array $opens, public string $firstPart = 'SAME_DAY', public ?string $firstPartOn = null, public ?int $dueDay = null,
        public bool $inOrder = false, public bool $opensUnpaid = false, public bool $paidCertificate = false, public int $fullDiscount = 0,
        public int $every = 1, public string $unit = 'MONTH', public bool $mayAdvance = true,
        public string $dueBy = 'DATE', public array $after = [],
    ) {}

    public function total(): int
    {
        return array_sum($this->amounts);
    }

    /** Pagando todo junto, con el descuento que ofrece la institución. */
    public function full(): int
    {
        return $this->total() - Money::percent($this->total(), $this->fullDiscount);
    }

    /** Con un descuento en cada pago. Lo que se muestra y lo que se cobra salen de aquí: la suma siempre cuadra. */
    public function less(int $percent): self
    {
        return new self(array_map(fn (int $a): int => $a - Money::percent($a, $percent), $this->amounts), $this->opens, $this->firstPart, $this->firstPartOn, $this->dueDay, $this->inOrder, $this->opensUnpaid, $this->paidCertificate, $this->fullDiscount, $this->every, $this->unit, $this->mayAdvance, $this->dueBy, $this->after);
    }

    /**
     * Qué día vence cada pago si se compra hoy, contando solo el calendario: así paga una empresa. Si un mes no tiene ese día, vence el último: comprar el 31 no salta febrero.
     *
     * @return non-empty-list<string>
     */
    public function dates(string $today): array
    {
        $start = $this->firstPart === 'DATE' ? Carbon::parse(max($today, (string) $this->firstPartOn)) : Carbon::parse($today);
        $later = $this->firstPart === 'NEXT_MONTH' ? 1 : 0;
        $dates = [$today];
        for ($n = 0; $n < count($this->amounts) - 1; $n++) {
            $steps = ($n + $later) * $this->every;
            $day = match ($this->unit) {
                'DAY' => $start->copy()->addDays($steps),
                'WEEK' => $start->copy()->addWeeks($steps),
                'MONTH' => $start->copy()->addMonthsNoOverflow($steps),
            };
            // La primera cuota va el día que se eligió; las demás, el día fijo del mes
            if ($this->dueDay !== null && $this->unit === 'MONTH' && $n + $later > 0) {
                $day->day(min($this->dueDay, $day->daysInMonth));
            }
            $dates[] = $day->toDateString();
        }

        return $dates;
    }

    /**
     * Lo mismo para una persona. Si la cuota espera a que termine el módulo anterior, todavía no tiene día.
     *
     * @return non-empty-list<string|null>
     */
    public function days(string $today): array
    {
        $days = $this->dates($today);

        return $this->dueBy !== 'DONE' ? $days : array_map(fn (int $part): ?string => $part === 0 || ($this->after[$part] ?? null) === null ? $today : null, array_keys($days));
    }

    /** Cuánto se paga el mismo día en que se compra. */
    public function toStart(string $today): int
    {
        return array_sum(array_intersect_key($this->amounts, array_filter($this->days($today), fn (?string $d): bool => $d !== null && $d <= $today)));
    }

    /**
     * Como lo ve quien compra. Si se paga por avance, sin ninguna fecha.
     *
     * @param  bool  $byDate  como lo ve una empresa, que siempre paga por fecha
     * @return list<array{part: int, due_on: string|null, amount: string, opens: list<string>, after: string|null}> after: al terminar qué módulo toca esa cuota
     */
    public function calendar(string $today, bool $byDate = false): array
    {
        $by = $byDate ? 'DATE' : $this->dueBy;

        return array_map(fn (int $amount, string $day, int $part): array => ['part' => $part, 'due_on' => $by === 'DONE' ? null : $day, 'amount' => Money::text($amount), 'opens' => array_values($this->opens[$part] ?? []),
            'after' => $by === 'DATE' || $part === 0 || ($by === 'FIRST' && $day <= $today) ? null : $this->after[$part] ?? null], $this->amounts, $this->dates($today), array_keys($this->amounts));
    }

    /**
     * Los módulos que hay que terminar para que toque ese pago: los del pago anterior que abre alguno. Sale de los pagos y
     * no del lugar: mover los módulos, o agregar otros después de vender, no cambia nada.
     *
     * @param  list<string>  $modules  los que hay hoy, en su orden
     * @param  array<int, list<string>>  $opens  los que abre cada pago
     * @return list<string> vacío: no hay ninguno antes
     */
    public static function before(array $modules, array $opens, int $part): array
    {
        for ($n = $part - 1; $n >= 0; $n--) {
            $own = array_values(array_intersect($modules, $opens[$n] ?? []));
            if ($own !== []) {
                return $own;
            }
        }

        return [];
    }

    /**
     * Para ponerlos entre comillas: «Módulo 1» y «Módulo 2».
     *
     * @param  list<string>  $titles
     */
    public static function listed(array $titles): ?string
    {
        return $titles === [] ? null : implode('» y «', $titles);
    }

    /** «el pago inicial» o «la cuota 2 de 5». */
    public static function name(string $kind, int $part, int $parts): string
    {
        return $kind === 'INITIAL' ? 'el pago inicial' : ($kind === 'MODULE' ? 'la cuota '.($part - 1).' de '.($parts - 1) : "la cuota $part de $parts");
    }
}
