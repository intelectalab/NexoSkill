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
     */
    public function __construct(
        public array $amounts, public array $opens, public string $firstPart = 'SAME_DAY', public ?string $firstPartOn = null, public ?int $dueDay = null,
        public bool $inOrder = false, public bool $opensUnpaid = false, public bool $paidCertificate = false, public int $fullDiscount = 0,
        public int $every = 1, public string $unit = 'MONTH', public bool $mayAdvance = true,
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
        return new self(array_map(fn (int $a): int => $a - Money::percent($a, $percent), $this->amounts), $this->opens, $this->firstPart, $this->firstPartOn, $this->dueDay, $this->inOrder, $this->opensUnpaid, $this->paidCertificate, $this->fullDiscount, $this->every, $this->unit, $this->mayAdvance);
    }

    /**
     * Qué día vence cada pago si se compra hoy. Si un mes no tiene ese día, vence el último: comprar el 31 no salta febrero.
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

    /** Cuánto se paga el mismo día en que se compra. */
    public function toStart(string $today): int
    {
        return array_sum(array_intersect_key($this->amounts, array_filter($this->dates($today), fn (string $d): bool => $d <= $today)));
    }

    /** @return list<array{part: int, due_on: string, amount: string, opens: list<string>}> como lo ve quien compra */
    public function calendar(string $today): array
    {
        return array_map(fn (int $amount, string $day, int $part): array => ['part' => $part, 'due_on' => $day, 'amount' => Money::text($amount), 'opens' => array_values($this->opens[$part] ?? [])], $this->amounts, $this->dates($today), array_keys($this->amounts));
    }

    /** «el pago inicial» o «la cuota 2 de 5». */
    public static function name(string $kind, int $part, int $parts): string
    {
        return $kind === 'INITIAL' ? 'el pago inicial' : ($kind === 'MODULE' ? 'la cuota '.($part - 1).' de '.($parts - 1) : "la cuota $part de $parts");
    }
}
