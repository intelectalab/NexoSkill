<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Sales\Application\Contracts\PastSales;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Modules\Tenancy\Application\UsedFeatures;
use App\Shared\Money\Country;
use App\Shared\Money\Currency;
use App\Shared\Tenancy\Level;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Los datos de la institución, quién puede crear su cuenta y cuánto dura una sesión sin uso. */
final readonly class DetailsController
{
    private const array SETTINGS = ['legal_name', 'tax_id', 'address', 'economic_activity', 'contact_email', 'contact_phone', 'timezone', 'country', 'currency', 'open_signup', 'google_login', 'microsoft_login', 'microsoft_tenant', 'idle_minutes'];

    /** En el orden en que se ofrecen: la primera activa es la que aparece al abrir. */
    private const array KID_DOORS = ['FACES', 'CARD', 'FAMILY', 'REMEMBERED', 'SECRET'];

    public function __construct(private TenantContext $context, private PastSales $sales) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->now(), 'google_ready' => UsedFeatures::googleReady(), 'microsoft_ready' => UsedFeatures::microsoftReady(), 'kid_doors' => self::doors(DB::table('tenant_settings')->value('kid_doors')), 'has_sold' => $this->sales->hasSold()]);
    }

    public function update(Request $request): JsonResponse
    {
        // Desde otro país, su número de contribuyente tiene otra forma
        $peru = ($request->string('country')->value() ?: LocalMoney::country()) === 'PE';
        $request->merge(['tax_id' => $request->filled('tax_id') ? mb_strtoupper(trim($request->string('tax_id')->value())) : null]);
        /** @var array<string, string|int|bool|null> $clean */
        $clean = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'legal_name' => ['present', 'nullable', 'string', 'max:150'],
            'tax_id' => ['present', 'nullable', 'string', $peru ? 'regex:/^(10|15|16|17|20)[0-9]{9}$/D' : 'regex:/^[0-9A-Z.-]{5,20}$/D'],
            'country' => ['sometimes', 'required', Rule::in(Country::codes())],
            'currency' => ['sometimes', 'required', Rule::enum(Currency::class)],
            'address' => ['present', 'nullable', 'string', 'max:200'],
            'economic_activity' => ['sometimes', 'nullable', 'string', 'max:150'],
            'contact_email' => ['present', 'nullable', 'string', 'email', 'max:254'],
            'contact_phone' => ['present', 'nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'],
            'timezone' => ['required', 'string', 'timezone:all'],
            'open_signup' => ['required', 'boolean'],
            'google_login' => ['required', 'boolean'],
            'microsoft_login' => ['boolean'],
            'microsoft_tenant' => ['nullable', 'required_if_accepted:microsoft_login', 'string', 'max:100', 'regex:/^(([a-z0-9-]+\.)+[a-z]{2,}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/iD'],
            'idle_minutes' => ['present', 'nullable', 'integer', 'between:15,120'],
        ], [
            'name.*' => 'Escribe el nombre, de hasta 150 letras.', 'legal_name.*' => 'Admite hasta 150 letras.',
            'tax_id.*' => $peru ? 'El RUC lleva 11 números y empieza con 10, 15, 16, 17 o 20.' : 'Escribe el número completo, de 5 a 20 letras y números.', 'country.*' => 'Elige un país.', 'currency.*' => 'Elige una moneda.', 'address.*' => 'Admite hasta 200 letras.', 'economic_activity.*' => 'Admite hasta 150 letras.',
            'contact_email.*' => 'Escribe un correo válido.', 'contact_phone.*' => 'Escribe un teléfono válido, de hasta 20 números.',
            'microsoft_tenant.*' => 'Escribe el dominio de su Microsoft 365, como colegio.edu.pe.',
            'timezone.*' => 'Elige una zona horaria.', 'idle_minutes.*' => 'Escribe entre 15 y 120 minutos, o déjalo vacío.',
        ]);
        // Quien no los manda no los cambia
        $request->has('microsoft_tenant') && $clean['microsoft_tenant'] = $request->filled('microsoft_tenant') ? mb_strtolower($request->string('microsoft_tenant')->value()) : null;
        foreach (['open_signup', 'google_login', ...($request->has('microsoft_login') ? ['microsoft_login'] : [])] as $switch) {
            $clean[$switch] = $request->boolean($switch);
        }
        $clean['idle_minutes'] = $request->filled('idle_minutes') ? $request->integer('idle_minutes') : null;
        $clean['contact_email'] = is_string($clean['contact_email']) ? mb_strtolower($clean['contact_email']) : null;

        DB::transaction(function () use ($clean, $request): void {
            $before = $this->now(lock: true);
            // En un jardín las cuentas las abre la institución: los niños no tienen correo
            if ($before['level'] === Level::Kinder->value) {
                $clean['open_signup'] = false;
            }
            $changes = array_filter($clean, fn (mixed $value, string $field): bool => $value !== $before[$field], ARRAY_FILTER_USE_BOTH);
            if ($changes === []) {
                return;
            }
            if (isset($changes['currency']) && $this->sales->hasSold()) {
                throw ValidationException::withMessages(['currency' => 'Ya hay ventas en '.$before['currency'].'. Cambiarla mostraría esas ventas en otra moneda.']);
            }
            if (isset($changes['name'])) {
                // La base solo deja cambiar el nombre, y solo el de esta institución
                DB::table('tenants')->update(['name' => $changes['name']]);
            }
            DB::table('tenant_settings')->update([...array_diff_key($changes, ['name' => 0]), 'updated_at' => now()]);
            DB::table('audit_events')->insert([
                'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => 'institution.details_changed',
                'subject_type' => 'institution', 'subject_id' => $this->context->tenantId(), 'ip_address' => $request->ip(),
                'changes_json' => json_encode(array_combine(array_keys($changes), array_map(fn (string $field): array => [$before[$field], $changes[$field]], array_keys($changes))), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            ]);
        });

        return $this->show();
    }

    /** Cómo entran los niños de un jardín. Siempre queda al menos una forma. */
    public function kidDoors(Request $request): JsonResponse
    {
        $request->validate(['ways' => ['required', 'array', 'min:1'], 'ways.*' => ['string', 'distinct', Rule::in(self::KID_DOORS)]], ['ways.*' => 'Debe quedar al menos una forma de entrar.']);
        $ways = array_values(array_intersect(self::KID_DOORS, $request->array('ways')));
        DB::transaction(function () use ($ways, $request): void {
            $before = self::doors(DB::table('tenant_settings')->lockForUpdate()->value('kid_doors'));
            if ($before === $ways) {
                return;
            }
            DB::table('tenant_settings')->update(['kid_doors' => '{'.implode(',', $ways).'}', 'updated_at' => now()]);
            DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => 'institution.kid_doors_changed',
                'subject_type' => 'institution', 'subject_id' => $this->context->tenantId(), 'ip_address' => $request->ip(), 'changes_json' => json_encode(['kid_doors' => [$before, $ways]], JSON_THROW_ON_ERROR)]);
        });

        return new JsonResponse(['data' => $ways]);
    }

    /** @return list<string> */
    public static function doors(mixed $saved): array
    {
        return is_string($saved) ? array_values(array_intersect(self::KID_DOORS, explode(',', trim($saved, '{}')))) : [];
    }

    /** @return array<string, string|int|bool|null> */
    private function now(bool $lock = false): array
    {
        /** @var array<string, string|int|bool|null> */
        return [
            'name' => DB::table('tenants')->value('name'), 'slug' => DB::table('tenants')->value('slug'),
            ...(array) DB::table('tenant_settings')->when($lock, fn ($q) => $q->lockForUpdate())->sole(['level', ...self::SETTINGS]),
        ];
    }
}
