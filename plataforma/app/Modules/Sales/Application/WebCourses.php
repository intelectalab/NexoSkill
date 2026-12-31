<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Money;
use App\Modules\Sales\Domain\WebBody;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Los cursos y los paquetes de la página pública: lo del catálogo, lo que su tarjeta puede contar y si hoy se compran ahí. */
final readonly class WebCourses
{
    /** Los campos que hay detrás de cada dato que se puede ocultar. */
    private const array BEHIND = ['CATEGORY' => ['category'], 'LEVEL' => ['difficulty'], 'HOURS' => ['hours'], 'MODE' => ['mode'], 'START' => ['starts_on'],
        'GOALS' => ['goals'], 'SUMMARY' => ['summary'], 'SEATS' => ['closed'], 'ACCESS' => ['access_days', 'ends_on'], 'CERTIFICATE' => ['certificate']];

    public function __construct(private TenantContext $context, private Offers $offers, private OnlinePayments $online, private StudentDirectory $people) {}

    /**
     * @param  bool  $open  para quien no tiene cuenta
     * @param  list<string>  $show  los datos que la institución deja ver (WebBody::SHOWS)
     * @return array{courses: list<array<string, mixed>>, bundles: list<array<string, mixed>>}
     */
    public function all(bool $open, array $show = WebBody::SHOWS): array
    {
        $catalog = $this->offers->catalog([], [], open: $open, web: true);
        $facts = $this->facts(array_column($catalog['data'], 'id'), in_array('TEACHER', $show, true));
        $range = $this->online->range();
        $priced = in_array('PRICE', $show, true);
        $clean = function (array $offer) use ($priced, $show): array {
            // Lo que solo le importa a un alumno
            $offer = array_diff_key($offer, ['enrolled' => 0, 'order' => 0, 'trial' => 0]);
            // Desde cuánto y cuánto en total. El calendario y las reglas se leen al comprar
            if (is_array($offer['modules'] ?? null)) {
                $offer['modules'] = array_intersect_key($offer['modules'], ['start' => 0, 'total' => 0]);
            }

            // Lo que se eligió no mostrar tampoco viaja: se leería mirando la página por dentro
            foreach (self::BEHIND as $what => $fields) {
                in_array($what, $show, true) || $offer = [...$offer, ...array_intersect_key(array_fill_keys($fields, null), $offer)];
            }
            if (is_array($offer['sections'] ?? null) && ! in_array('CONTENT', $show, true)) {
                $offer['sections'] = in_array('MODULES', $show, true) ? array_map(fn (): array => ['title' => '', 'items' => 0], $offer['sections']) : [];
            }

            // Un precio que no se muestra tampoco viaja: se leería mirando la página por dentro
            return $priced ? $offer : [...$offer, 'price' => null, 'parts' => 1, ...(array_key_exists('modules', $offer) ? ['modules' => null, 'with_key' => null] : [])];
        };

        return [
            'courses' => array_map(fn (array $c): array => [...$clean([...$c, ...$facts[$c['id']] ?? []]), 'buy' => $priced && $c['price'] !== null && $c['closed'] === null && $c['with_key'] === null && self::payable($c, $range)], $catalog['data']),
            'bundles' => array_map($clean, $catalog['bundles']),
        ];
    }

    /**
     * Se puede completar el pago en línea: con sus cuotas o de una vez.
     *
     * @param  array<string, mixed>  $course
     * @param  array{least: string, most: string}|null  $range
     */
    private static function payable(array $course, ?array $range): bool
    {
        if (is_array($course['modules'])) {
            return OnlinePayments::covers((string) $course['modules']['start'], $range);
        }
        $part = intdiv(Money::cents((string) $course['price']), max(1, (int) $course['parts']));

        return OnlinePayments::covers((string) $course['price'], $range) || OnlinePayments::covers(Money::text($part), $range);
    }

    /**
     * Hasta cuándo se entra, si da certificado y, solo si se eligió mostrarlo, quién lo dicta.
     *
     * @param  list<string>  $ids
     * @return array<string, array{access_days: int|null, ends_on: string|null, certificate: bool, teachers: list<string>}>
     */
    private function facts(array $ids, bool $teachers): array
    {
        return $this->context->elevate(function () use ($ids, $teachers): array {
            $given = DB::table('certificate_settings')->whereIn('course_id', $ids)->where('is_enabled', true)->whereIn('audience', ['ALL', 'STUDENTS'])->pluck('course_id')->flip();
            // Quien ayuda no figura como docente del curso
            $of = $teachers ? DB::table('course_teachers')->whereIn('course_id', $ids)->where('role', 'TEACHER')->get(['course_id', 'user_id'])->groupBy('course_id')->map(fn ($rows): array => $rows->pluck('user_id')->all())->all() : [];
            $names = array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $this->people->describe(array_values(array_unique(array_merge(...array_values($of))))));

            return DB::table('courses')->whereIn('id', $ids)->get(['id', 'access_days', 'ends_on'])
                ->mapWithKeys(fn (stdClass $c): array => [(string) $c->id => ['access_days' => $c->access_days === null ? null : (int) $c->access_days, 'ends_on' => $c->ends_on === null ? null : (string) $c->ends_on, 'certificate' => $given->has($c->id),
                    'teachers' => array_values(array_filter(array_map(fn (string $id): ?string => $names[$id] ?? null, $of[$c->id] ?? [])))]])->all();
        });
    }
}
