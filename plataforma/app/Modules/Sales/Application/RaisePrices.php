<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Sales\Domain\Money;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Subir o bajar varios precios a la vez, en un porcentaje. Lo ya vendido no cambia: cada orden guarda lo suyo. */
final readonly class RaisePrices
{
    public function __construct(private Scopes $scopes, private CourseSeats $seats, private CourseDirectory $courses, private AuditTrail $audit) {}

    /**
     * Cómo quedarían, sin cambiar nada.
     *
     * @param  list<string>  $courseIds
     * @param  list<string>  $categoryIds
     * @param  int  $round  en céntimos, a qué se redondea; 0: como salga
     * @return list<array{id: string, title: string, before: string, after: string}>
     */
    public function preview(array $courseIds, array $categoryIds, float $percent, int $round): array
    {
        $rows = $this->rows($courseIds, $categoryIds);
        $titles = $this->courses->titles($rows === [] ? [] : array_column($rows, 'course_id'));
        $shown = array_map(fn (stdClass $o): array => ['id' => $o->course_id, 'title' => $titles[$o->course_id] ?? '', 'before' => (string) $o->price, 'after' => Money::text(array_sum(self::parts($o, $percent, $round)))], $rows);
        usort($shown, fn (array $a, array $b): int => strcasecmp(Str::ascii($a['title']), Str::ascii($b['title'])));

        return $shown;
    }

    /**
     * @param  list<string>  $courseIds
     * @param  list<string>  $categoryIds
     */
    public function apply(array $courseIds, array $categoryIds, float $percent, int $round): int
    {
        $most = LocalMoney::currency()->most() * 100;

        return DB::transaction(function () use ($courseIds, $categoryIds, $percent, $round, $most): int {
            $rows = $this->rows($courseIds, $categoryIds, lock: true);
            foreach ($rows as $o) {
                $parts = self::parts($o, $percent, $round);
                if (array_sum($parts) > $most || min($parts) < 1) {
                    throw ValidationException::withMessages(['percent' => 'Con ese cambio un precio queda fuera de lo que se puede cobrar.']);
                }
                $modules = $o->mode === 'MODULES';
                DB::table('course_offers')->where('course_id', $o->course_id)->update(['price' => Money::text(array_sum($parts)), ...($modules ? ['initial_price' => Money::text($parts[0])] : [])]);
                foreach ($modules ? array_values($o->parts) : [] as $i => $part) {
                    DB::table('course_offer_parts')->where('course_id', $o->course_id)->where('part', $part->part)->update(['amount' => Money::text($parts[$i + 1])]);
                }
            }
            $this->audit->note('sale.prices_raised', 'institution', null, ['percent' => rtrim(rtrim(number_format($percent, 2, '.', ''), '0'), '.'), 'count' => (string) count($rows)]);

            return count($rows);
        });
    }

    /**
     * Los cursos publicados con precio que se eligieron. Sin elegir nada, todos: los mismos que se ven en «Cursos y precios».
     *
     * @param  list<string>  $courseIds
     * @param  list<string>  $categoryIds
     * @return list<stdClass&object{course_id: string, price: string, mode: string, initial_price: string|null, parts: array<int, stdClass>}>
     */
    private function rows(array $courseIds, array $categoryIds, bool $lock = false): array
    {
        $only = $courseIds === [] && $categoryIds === [] ? array_keys($this->seats->brochure(array_values(DB::table('course_offers')->pluck('course_id')->all()))) : array_keys($this->scopes->resolve($courseIds, $categoryIds));
        $rows = DB::table('course_offers')->whereNotNull('price')->whereIn('course_id', $only)->orderBy('course_id')->when($lock, fn ($q) => $q->lockForUpdate())->get(['course_id', 'price', 'mode', 'initial_price']);
        $parts = DB::table('course_offer_parts')->whereIn('course_id', $rows->pluck('course_id'))->orderBy('part')->get()->groupBy('course_id');

        /** @var list<stdClass&object{course_id: string, price: string, mode: string, initial_price: string|null, parts: array<int, stdClass>}> */
        return array_values($rows->map(function (stdClass $o) use ($parts): stdClass {
            $o->parts = $o->mode === 'MODULES' ? array_values($parts->get($o->course_id)?->all() ?? []) : [];

            return $o;
        })->all());
    }

    /**
     * Lo que se paga, parte por parte: un curso por módulos conserva su reparto.
     *
     * @param  stdClass&object{price: string, mode: string, initial_price: string|null, parts: array<int, stdClass>}  $offer
     * @return non-empty-list<int>
     */
    private static function parts(stdClass $offer, float $percent, int $round): array
    {
        $now = $offer->mode === 'MODULES' ? [(string) $offer->initial_price, ...array_map(fn (stdClass $p): string => (string) $p->amount, $offer->parts)] : [(string) $offer->price];
        // Donde no se usan centavos, tampoco quedan escondidos en el precio
        $step = max($round, LocalMoney::currency()->decimals() === 0 ? 100 : 1);

        return array_map(fn (string $amount): int => max($step, (int) round(Money::cents($amount) * (1 + $percent / 100) / $step) * $step), $now);
    }
}
