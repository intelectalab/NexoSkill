<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Billing\Application\Contracts\ActiveStudents;
use App\Modules\Billing\Application\Contracts\PlanCatalog;
use App\Modules\Platform\Infrastructure\ClientPlans;
use App\Modules\Platform\Infrastructure\PlanStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeacherAccounts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Los planes de NexoSkill y el de cada cliente. */
final readonly class PlanController
{
    private const int MOST = 100_000_000;

    public function __construct(private PlanStore $plans, private ClientPlans $clients, private PlanCatalog $catalog) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->plans->all()]);
    }

    public function save(Request $request, ?string $plan = null): JsonResponse
    {
        $keys = array_column($this->catalog->keys(), 'key');
        $clean = $request->validate([
            'name' => ['required', 'string', 'max:60', Rule::unique('pgsql_platform.plans', 'name')->ignore($plan)],
            'price_month' => ['required', 'numeric', 'between:0,99999'], 'price_year' => ['nullable', 'numeric', 'between:0,999999'],
            'public' => ['required', 'boolean'], 'active' => ['required', 'boolean'],
            'limits' => ['required', 'array:'.implode(',', $keys), 'required_array_keys:'.implode(',', $keys)], 'limits.*' => ['nullable', 'integer', 'between:0,'.self::MOST],
        ], ['name.unique' => 'Ya hay un plan con ese nombre.', 'name.*' => 'Escribe el nombre, de hasta 60 letras.', 'price_month.*' => 'Escribe el precio al mes, o 0.', 'price_year.*' => 'Escribe el precio al año, o déjalo vacío.', 'limits.*' => 'Escribe un número, o déjalo vacío si no tiene límite.']);
        $this->plans->save($plan, [
            'name' => trim($clean['name']), 'price_month' => (float) $clean['price_month'], 'price_year' => isset($clean['price_year']) ? (float) $clean['price_year'] : null,
            'public' => $request->boolean('public'), 'active' => $request->boolean('active'), 'limits' => array_map(fn (mixed $v): ?int => $v === null ? null : (int) $v, $clean['limits']),
        ]);

        return $this->index();
    }

    /** Cuánto pueden pasarse de alumnos antes de dejar de crear cuentas. */
    public function margin(Request $request): JsonResponse
    {
        $request->validate(['percent' => ['required', 'integer', 'between:0,200']], ['percent.*' => 'Escribe un número del 0 al 200.']);
        $this->plans->margin($request->integer('percent'), self::admin($request));

        return $this->index();
    }

    public function announce(Request $request, string $plan): JsonResponse
    {
        $request->validate(['on' => ['required', 'date_format:Y-m-d', 'after_or_equal:'.now('America/Lima')->addDays(PlanStore::NOTICE_DAYS)->toDateString()], 'note' => ['required', 'string', 'max:600']],
            ['on.*' => 'Elige un día que esté al menos '.PlanStore::NOTICE_DAYS.' días después de hoy.', 'note.*' => 'Explica el cambio, en hasta 600 letras.']);
        $told = $this->plans->announce($plan, $request->string('on')->value(), $request->string('note')->trim()->value(), self::admin($request));

        return new JsonResponse(['data' => ['told' => $told]]);
    }

    public function clients(): JsonResponse
    {
        return new JsonResponse(['data' => $this->clients->clients()]);
    }

    /** Las cuentas de docentes y hasta dónde llegó cada una. */
    public function teachers(TeacherAccounts $accounts): JsonResponse
    {
        return new JsonResponse(['data' => $accounts->all()]);
    }

    public function money(): JsonResponse
    {
        return new JsonResponse(['data' => $this->clients->money()]);
    }

    public function client(string $client): JsonResponse
    {
        return new JsonResponse(['data' => $this->clients->show($client)]);
    }

    /** Con nombres, los alumnos que contaron en un mes. Queda anotado en la institución: son datos de sus alumnos. */
    public function students(Request $request, string $client, string $month, ActiveStudents $students): BinaryFileResponse
    {
        abort_unless(preg_match(ActiveStudents::MONTH, $month) === 1, 404);
        $db = DB::connection('pgsql_platform');
        $db->table('tenants')->where('id', $client)->exists() || abort(404);
        ClientPlans::audit($client, self::admin($request), 'institution.students_downloaded', ['month' => $month]);

        return $students->sheet($db, $client, $month);
    }

    public function put(Request $request, string $client): JsonResponse
    {
        $clean = $request->validate(['plan_id' => ['required', 'uuid'], 'price' => ['required', 'numeric', 'between:0,999999'], 'period' => ['required', Rule::in(['MONTH', 'CYCLE', 'YEAR'])], 'ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today']],
            ['plan_id.*' => 'Elige un plan.', 'price.*' => 'Escribe el precio acordado, o 0.', 'period.*' => 'Elige cada cuánto paga.', 'ends_on.*' => 'Elige un día que esté por venir.']);
        $this->clients->put($client, ['plan_id' => $clean['plan_id'], 'price' => (float) $clean['price'], 'period' => $clean['period'], 'ends_on' => $clean['ends_on'] ?? null], self::admin($request));

        return $this->client($client);
    }

    public function pay(Request $request, string $client): JsonResponse
    {
        $clean = $request->validate([
            'kind' => ['required', Rule::in(['RENEW', 'UPGRADE'])], 'plan_id' => ['required', 'uuid'], 'amount' => ['required', 'numeric', 'between:0.01,999999'], 'method' => ['required', Rule::in(['YAPE', 'TRANSFER', 'DEPOSIT'])],
            'reference' => ['required', 'string', 'max:60'], 'paid_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.now('America/Lima')->toDateString()], 'period' => ['required', Rule::in(['MONTH', 'CYCLE', 'YEAR'])], 'covers_to' => ['nullable', 'date_format:Y-m-d'], 'coupon' => ['nullable', 'string', 'max:20'],
        ], ['plan_id.*' => 'Elige un plan.', 'amount.*' => 'Escribe cuánto pagó.', 'method.*' => 'Elige cómo pagó.', 'reference.*' => 'Escribe el número de operación.', 'paid_on.*' => 'Elige el día en que pagó.', 'period.*' => 'Elige qué periodo cubre.', 'covers_to.*' => 'Elige hasta qué día cubre.']);
        $this->clients->pay($client, ['kind' => $clean['kind'], 'plan_id' => $clean['plan_id'], 'amount' => (float) $clean['amount'], 'method' => $clean['method'], 'reference' => trim($clean['reference']), 'paid_on' => $clean['paid_on'], 'period' => $clean['period'], 'covers_to' => $clean['covers_to'] ?? null, 'coupon' => $request->string('coupon')->trim()->value()], self::admin($request));

        return $this->client($client);
    }

    public function void(Request $request, string $client, string $payment): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:200']], ['reason.*' => 'Escribe por qué se anula.']);
        $this->clients->void($client, $payment, $request->string('reason')->trim()->value(), self::admin($request));

        return $this->client($client);
    }

    public function grant(Request $request, string $client): JsonResponse
    {
        $clean = $request->validate(['key' => ['required', Rule::in(array_column($this->catalog->keys(), 'key'))], 'value' => ['nullable', 'integer', 'between:0,'.self::MOST], 'until' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today'], 'reason' => ['required', 'string', 'max:200']],
            ['key.*' => 'Elige qué se le concede.', 'value.*' => 'Escribe un número, o déjalo vacío si no tendrá límite.', 'until.*' => 'Elige un día que esté por venir.', 'reason.*' => 'Escribe el motivo.']);
        $this->clients->grant($client, ['key' => $clean['key'], 'value' => isset($clean['value']) ? (int) $clean['value'] : null, 'until' => $clean['until'] ?? null, 'reason' => trim($clean['reason'])], self::admin($request));

        return $this->client($client);
    }

    public function removeGrant(Request $request, string $client, string $grant): JsonResponse
    {
        $this->clients->removeGrant($client, $grant, self::admin($request));

        return $this->client($client);
    }

    private static function admin(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }
}
