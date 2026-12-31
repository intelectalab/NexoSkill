<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseModules;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Sales\Domain\ModulePlan;
use App\Modules\Sales\Domain\Money;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Cómo vende la institución un curso por módulos. Todo lo decide ella, curso por curso.
 *
 * @phpstan-type Terms array{initial: string, parts: non-empty-list<string>, first_part: 'SAME_DAY'|'NEXT_MONTH'|'DATE', first_part_on: string|null, due_day: int|null, every: int, every_unit: 'DAY'|'WEEK'|'MONTH', may_advance: bool, full_discount: int, sells_to: string, in_order: bool, opens_unpaid: bool, paid_certificate: bool, initial_opens_first: bool, modules: array<string, int|null>|null, free: list<string>, listed: bool}
 */
final readonly class ModuleOffers
{
    /** Una primera sección con uno de estos nombres es la bienvenida: la abre el pago inicial. */
    private const string WELCOME = '/^\s*(bienvenid|introducci|presentaci|inicio\b)/iu';

    public function __construct(private TenantContext $context, private CourseSeats $seats, private Features $features, private AuditTrail $audit, private Calendar $calendar) {}

    /** El plan de pagos con lo publicado, o null si el curso no se vende por módulos. */
    public function plan(string $courseId): ?ModulePlan
    {
        // Quien compra no lee la configuración: se la cuenta el servidor
        return $this->context->elevate(function () use ($courseId): ?ModulePlan {
            $offer = DB::table('course_offers')->where('course_id', $courseId)->where('mode', 'MODULES')->first();

            return $offer === null || ! $this->features->mayPause() ? null : $this->read($offer, $this->shown($courseId));
        });
    }

    /** Todo lo publicado se abre con algún pago: si no, alguien pagaría todo y no podría entrar. */
    public function isReady(string $courseId): bool
    {
        return $this->plan($courseId) !== null && $this->unopened($courseId, array_column(array_filter($this->sections($courseId)['published'], fn (array $s): bool => $s['content']), 'id'), null) === [];
    }

    /**
     * De esos módulos, los que ningún pago abre.
     *
     * @param  list<string>  $sectionIds
     * @param  list<array{id: string, title: string, content: bool}>|null  $sections  todos los del curso, en su orden; null: los publicados
     * @return list<string>
     */
    public function unopened(string $courseId, array $sectionIds, ?array $sections): array
    {
        $offer = DB::table('course_offers')->where('course_id', $courseId)->where('mode', 'MODULES')->first();
        if ($offer === null || ! $this->features->mayPause()) {
            return [];
        }
        $map = $this->context->elevate(fn (): array => $this->map($offer, $sections ?? $this->sections($courseId)['published'], $this->amounts($offer)));

        return array_values(array_filter($sectionIds, fn (string $id): bool => ! isset($map[$id])));
    }

    /** @return array<string, mixed>|null lo que configuró, con el calendario como lo verá quien compra; null: nunca lo configuró */
    public function show(string $courseId): ?array
    {
        $offer = DB::table('course_offers')->where('course_id', $courseId)->first();
        if ($offer === null || $offer->initial_price === null) {
            return null;
        }
        $sections = $this->sections($courseId)['draft'];
        $plan = $this->read($offer, $sections);
        $map = $this->map($offer, $sections, $plan->amounts);
        $free = $this->free([$courseId]);

        return [
            'initial' => $offer->initial_price, 'parts' => array_map(Money::text(...), array_slice($plan->amounts, 1)), 'first_part' => $offer->first_part, 'first_part_on' => $offer->first_part_on, 'due_day' => $offer->due_day, 'every' => $offer->every, 'every_unit' => $offer->every_unit, 'may_advance' => $offer->may_advance,
            'full_discount' => $offer->full_discount, 'in_order' => $offer->in_order, 'opens_unpaid' => $offer->opens_unpaid, 'paid_certificate' => $offer->paid_certificate, 'initial_opens_first' => $offer->initial_opens_first, 'auto' => $offer->modules_auto,
            'modules' => array_map(fn (array $s): array => ['id' => $s['id'], 'title' => $s['title'], 'part' => $map[$s['id']] ?? null, 'free' => in_array($s['id'], $free, true)], $sections),
            'calendar' => $plan->calendar($this->calendar->today()), 'total' => Money::text($plan->total()), 'full' => Money::text($plan->full()),
        ];
    }

    /**
     * Los módulos de muestra: se abren sin pago.
     *
     * @param  list<string>  $courseIds
     * @return list<string>
     */
    public function free(array $courseIds): array
    {
        /** @var list<string> */
        return DB::table('course_offer_modules as m')->join('course_offers as o', 'o.course_id', '=', 'm.course_id')->where('o.mode', 'MODULES')->whereIn('m.course_id', $courseIds)->where('m.is_free', true)->pluck('m.section_id')->map(strval(...))->all();
    }

    /** Cuántas cuotas proponer: una por módulo, sin contar la bienvenida. */
    public function suggested(string $courseId): int
    {
        $sections = $this->sections($courseId)['draft'];

        return max(1, min(ModulePlan::MOST - 1, count($sections) - (self::welcomes($sections) ? 1 : 0)));
    }

    /**
     * Las cuotas que no abren ningún módulo del borrador.
     *
     * @return list<int>
     */
    public function emptyParts(string $courseId): array
    {
        return $this->context->elevate(function () use ($courseId): array {
            $offer = DB::table('course_offers')->where('course_id', $courseId)->where('mode', 'MODULES')->first();
            if ($offer === null || ! $this->features->mayPause()) {
                return [];
            }
            $amounts = $this->amounts($offer);

            return self::idle($this->map($offer, $this->sections($courseId)['draft'], $amounts), count($amounts) - 1);
        });
    }

    /**
     * @param  Terms  $terms
     * @param  bool  $create  a cada cuota que se quede sin nada que abrir se le crea un módulo vacío
     * @param  list<string>  $drop  módulos que se acaban de crear así y se deshacen; el que ya tiene algo dentro se queda
     * @return array{created: list<string>, kept: list<string>}
     */
    public function save(string $courseId, string $title, array $terms, CourseModules $modules, bool $create = false, array $drop = []): array
    {
        if (! $this->features->mayPause()) {
            throw ValidationException::withMessages(['mode' => 'En kínder, primaria y colegio no se cierra un módulo por un pago. Véndelo en un solo pago o en cuotas.']);
        }
        $last = count($terms['parts']);
        $known = array_flip(array_column($this->sections($courseId)['draft'], 'id'));
        $opens = $terms['modules'] === null ? null : array_filter(array_intersect_key($terms['modules'], $known), is_int(...));
        if ($opens !== null && $opens !== [] && max($opens) > $last) {
            throw ValidationException::withMessages(['modules' => 'Elige un pago que exista para cada módulo.']);
        }
        $total = Money::cents($terms['initial']) + array_sum(array_map(Money::cents(...), $terms['parts']));
        if ($total > ($most = LocalMoney::currency())->most() * 100) {
            throw ValidationException::withMessages(['parts' => "El total no puede pasar de {$most->write($most->most())}."]);
        }

        return DB::transaction(function () use ($courseId, $title, $terms, $opens, $total, $modules, $create, $drop, $last): array {
            $kept = $modules->dropEmpty($courseId, $drop);
            $sections = $this->sections($courseId)['draft'];
            $opens = $opens === null ? null : array_intersect_key($opens, array_flip(array_column($sections, 'id')));
            $opens = $opens === null ? null : self::paired($opens, $sections, $last);
            $created = [];
            if ($create) {
                $titles = self::missing($sections, $opens, $last, $terms['initial_opens_first']);
                $created = $modules->add($courseId, $titles);
                $opens = $opens === null ? null : $opens + array_combine($created, self::idle($opens, $last));
                array_push($sections, ...array_map(fn (string $id, string $name): array => ['id' => $id, 'title' => $name, 'content' => false], $created, $titles));
            }
            // Sin ponerlo a la venta se guarda igual: se puede armar el plan de pagos antes que el contenido
            $idle = $terms['listed'] ? self::idle($opens ?? self::inOrder($sections, $last, $terms['initial_opens_first']), $last) : [];
            if ($idle !== []) {
                $which = count($idle) === 1 ? "La cuota $idle[0] no abre" : 'Las cuotas '.implode(', ', array_slice($idle, 0, -1)).' y '.end($idle).' no abren';
                throw ValidationException::withMessages(['opens' => "$which ningún módulo: quien pague no recibiría nada. Añade lo que falta, o quita la marca «A la venta»."]);
            }
            $tenant = $this->context->tenantId();
            $row = ['mode' => 'MODULES', 'price' => Money::text($total), 'max_parts' => count($terms['parts']) + 1, 'free_sections' => 0, 'initial_price' => $terms['initial'], 'modules_auto' => $opens === null,
                ...array_diff_key($terms, ['initial' => 0, 'parts' => 0, 'modules' => 0, 'free' => 0])];
            DB::table('course_offers')->upsert([['tenant_id' => $tenant, 'course_id' => $courseId, ...$row]], ['tenant_id', 'course_id'], array_keys($row));
            DB::table('course_offer_parts')->where('course_id', $courseId)->delete();
            DB::table('course_offer_parts')->insert(array_map(fn (string $amount, int $n): array => ['tenant_id' => $tenant, 'course_id' => $courseId, 'part' => $n + 1, 'amount' => $amount], $terms['parts'], array_keys($terms['parts'])));
            DB::table('course_offer_modules')->where('course_id', $courseId)->delete();
            DB::table('course_offer_modules')->insert(array_map(fn (string $section, int $part): array => ['tenant_id' => $tenant, 'course_id' => $courseId, 'section_id' => $section, 'part' => $part, 'is_free' => $part === 0 && in_array($section, $terms['free'], true)], array_keys($opens ?? []), array_values($opens ?? [])));
            $this->audit->note('sale.price_changed', 'course', $courseId, ['name' => $title, 'price' => Money::text($total), 'listed' => $terms['listed']]);

            return ['created' => $created, 'kept' => $kept];
        });
    }

    /** @param list<array{id: string, title: string, content: bool}> $sections */
    private function read(stdClass $offer, array $sections): ModulePlan
    {
        $amounts = $this->amounts($offer);
        $titles = array_column($sections, 'title', 'id');
        $opens = [];
        foreach ($this->map($offer, $sections, $amounts) as $section => $part) {
            $opens[$part][$section] = $titles[$section];
        }

        return new ModulePlan($amounts, $opens, $offer->first_part, $offer->first_part_on, $offer->due_day, $offer->in_order, $offer->opens_unpaid, $offer->paid_certificate, $offer->full_discount, $offer->every, $offer->every_unit, $offer->may_advance);
    }

    /** @return non-empty-list<int> */
    private function amounts(stdClass $offer): array
    {
        return [Money::cents((string) $offer->initial_price), ...array_map(fn (mixed $a): int => Money::cents((string) $a), array_values(DB::table('course_offer_parts')->where('course_id', $offer->course_id)->orderBy('part')->pluck('amount')->all()))];
    }

    /**
     * Qué pago abre cada módulo. Si la institución no lo eligió, uno por cuota y en orden.
     *
     * @param  list<array{id: string, title: string, content: bool}>  $sections
     * @param  non-empty-list<int>  $amounts
     * @return array<string, int>
     */
    private function map(stdClass $offer, array $sections, array $amounts): array
    {
        $known = array_column($sections, 'id');
        $last = count($amounts) - 1;
        if (! $offer->modules_auto) {
            $chosen = DB::table('course_offer_modules')->where('course_id', $offer->course_id)->pluck('part', 'section_id')->all();
            $map = [];
            foreach ($known as $id) {
                if (isset($chosen[$id]) && $chosen[$id] <= $last) {
                    $map[$id] = (int) $chosen[$id];
                }
            }

            return self::paired($map, $sections, $last);
        }

        return self::inOrder($sections, $last, $offer->initial_opens_first);
    }

    /**
     * Un módulo por cuota, en orden.
     *
     * @param  list<array{id: string, title: string, content: bool}>  $sections
     * @return array<string, int>
     */
    private static function inOrder(array $sections, int $last, bool $openFirst): array
    {
        $map = [];
        $part = $openFirst ? 0 : 1;
        foreach ($sections as $i => $section) {
            if ($i === 0 && self::welcomes($sections)) {
                $map[$section['id']] = 0;
            } elseif ($part <= $last) {
                $map[$section['id']] = $part++;
            }
        }

        return $map;
    }

    /**
     * @param  array<string, int>  $map
     * @return list<int> las cuotas que no abren nada
     */
    private static function idle(array $map, int $last): array
    {
        return array_values(array_diff(range(1, $last), $map));
    }

    /**
     * Una cuota sin nada que abrir y un módulo sin pago, lo que se hace después de elegir a mano, van juntos: ninguno de los dos sirve solo.
     *
     * @param  array<string, int>  $map
     * @param  list<array{id: string, title: string, content: bool}>  $sections
     * @return array<string, int>
     */
    private static function paired(array $map, array $sections, int $last): array
    {
        $alone = array_values(array_diff(array_column($sections, 'id'), array_keys($map)));
        foreach (self::idle($map, $last) as $i => $part) {
            isset($alone[$i]) && $map[$alone[$i]] = $part;
        }

        return $map;
    }

    /**
     * Cómo se llaman los módulos que faltan para que ninguna cuota se quede sin abrir algo.
     *
     * @param  list<array{id: string, title: string, content: bool}>  $sections
     * @param  array<string, int>|null  $opens  lo que se eligió; null: uno por cuota, en orden
     * @return list<string>
     */
    private static function missing(array $sections, ?array $opens, int $last, bool $openFirst): array
    {
        // Se sigue la cuenta que ya lleva el curso: después de «Semana 3» viene «Semana 4»
        [$word, $number] = ['Módulo', count($sections) - (self::welcomes($sections) ? 1 : 0)];
        foreach ($sections as $section) {
            if (preg_match('/^\s*(\p{L}+)\s+(\d{1,2})\b/u', $section['title'], $found) === 1) {
                [$word, $number] = [$found[1], (int) $found[2]];
            }
        }
        $titles = [];
        $left = $opens === null ? null : count(self::idle($opens, $last));
        // De uno en uno: con el segundo módulo, el primero puede pasar a ser la bienvenida
        while ($left === null ? self::idle(self::inOrder($sections, $last, $openFirst), $last) !== [] : count($titles) < $left) {
            $titles[] = "$word ".++$number;
            $sections[] = ['id' => 'new-'.count($titles), 'title' => end($titles), 'content' => false];
        }

        return $titles;
    }

    /** @param list<array{id: string, title: string, content: bool}> $sections */
    private static function welcomes(array $sections): bool
    {
        return count($sections) > 1 && preg_match(self::WELCOME, $sections[0]['title']) === 1;
    }

    /** @return list<array{id: string, title: string, content: bool}> lo que ve quien estudia; antes de publicarlo, el borrador: se puede matricular desde ya */
    private function shown(string $courseId): array
    {
        $sections = $this->sections($courseId);

        return $sections['published'] !== [] ? $sections['published'] : $sections['draft'];
    }

    /** @return array{draft: list<array{id: string, title: string, content: bool}>, published: list<array{id: string, title: string, content: bool}>} */
    private function sections(string $courseId): array
    {
        return $this->context->elevate(fn (): array => $this->seats->modules($courseId));
    }
}
