<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\Level;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

final readonly class UsedFeatures implements Features
{
    /** Las opciones de la plantilla que dependen del plan. */
    private const array NEEDS = ['sales' => 'SALES', 'mocks' => 'MOCKS', 'certificates' => 'CERTIFICATES', 'families' => 'FAMILIES'];

    public function __construct(private Plan $plan, private TenantContext $context) {}

    public function isPersonal(): bool
    {
        return DB::table('tenants')->where('kind', 'TEACHER')->exists();
    }

    public function ownBrand(): bool
    {
        return (bool) DB::table('tenant_settings')->value('own_brand') && $this->plan->allows('OWN_BRAND');
    }

    public function plan(): array
    {
        $beyond = array_values(array_filter(array_keys(self::NEEDS), fn (string $feature): bool => ! $this->plan->allows(self::NEEDS[$feature])));
        // Lo pregunta también quien todavía no ingresa
        $issued = in_array('certificates', $beyond, true) && $this->context->elevate(fn (): bool => DB::table('certificates')->exists());

        return ['beyond_plan' => $beyond, 'hidden_by_plan' => $issued ? array_values(array_diff($beyond, ['certificates'])) : $beyond];
    }

    public function sells(): bool
    {
        return $this->uses('sales') && $this->plan->allows('SALES');
    }

    public function trains(): bool
    {
        return $this->uses('training');
    }

    public function opensSignup(): bool
    {
        // En un jardín las cuentas las abre la institución, aunque el interruptor venga encendido de otro tipo
        return DB::table('tenant_settings')->where('open_signup', true)->where('level', '<>', Level::Kinder->value)->exists();
    }

    public function entersWithGoogle(): bool
    {
        return self::googleReady() && (bool) DB::table('tenant_settings')->value('google_login');
    }

    public function microsoftTenant(): ?string
    {
        $tenant = self::microsoftReady() ? DB::table('tenant_settings')->where('microsoft_login', true)->value('microsoft_tenant') : null;

        return is_string($tenant) ? $tenant : null;
    }

    public static function microsoftReady(): bool
    {
        return config()->string('services.microsoft.client_id') !== '' && config()->string('services.microsoft.client_secret') !== '';
    }

    /** Las llaves las pone el equipo de NexoSkill en el servidor. */
    public static function googleReady(): bool
    {
        return config()->string('services.google.client_id') !== '' && config()->string('services.google.client_secret') !== '';
    }

    private function uses(string $feature): bool
    {
        $row = DB::table('tenant_settings')->first(['level', 'template_json']);

        return $row !== null && ! in_array($feature, Template::of((string) $row->level, $row->template_json)['off'], true);
    }

    public function mayPause(): bool
    {
        return in_array(DB::table('tenant_settings')->value('level'), [Level::Higher->value, Level::Academy->value, Level::Center->value, Level::Company->value], true);
    }

    public function monthlyPayer(): ?string
    {
        return $this->isPersonal() ? null : match (DB::table('tenant_settings')->value('level')) {
            Level::Kinder->value, Level::Primary->value, Level::School->value => 'FAMILY',
            Level::Higher->value, Level::Center->value => 'STUDENT',
            default => null,
        };
    }

    public function showsWeb(): bool
    {
        return (bool) DB::table('tenant_settings')->value('web_open');
    }

    public function openWeb(bool $open): void
    {
        DB::table('tenant_settings')->update(['web_open' => $open]);
    }
}
