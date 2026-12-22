<?php

declare(strict_types=1);

use App\Modules\Platform\Domain\InstitutionAddress;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tests\Support\World;

it('cada dirección muestra solo su institución', function (): void {
    [$a, $b] = [new World, new World];

    foreach ([$a, $b] as $world) {
        $this->getJson("http://{$world->slug}.nexoskill.test/api/v1/institution")
            ->assertOk()->assertExactJson(['data' => ['name' => "Institución {$world->slug}", 'brand_color' => '#b0124a', 'level' => 'SCHOOL', 'logo' => null]]);
    }

    expect(app(TenantContext::class)->tenantId())->toBeNull();
});

it('la institución sale de la dirección, no de lo que mande el navegador', function (): void {
    [$a, $b] = [new World, new World];
    $id = $b->id['tenant'];

    $this->getJson("http://{$a->slug}.nexoskill.test/api/v1/institution?tenant_id=$id", ['X-Tenant' => $id, 'X-Forwarded-Host' => "{$b->slug}.nexoskill.test"])
        ->assertJsonPath('data.name', "Institución {$a->slug}");
});

it('suspender una no afecta a la otra', function (): void {
    [$a, $b] = [new World, new World];
    DB::connection('pgsql_platform')->table('tenants')->where('id', $a->id['tenant'])->update(['status' => 'SUSPENDED']);

    $this->getJson("http://{$a->slug}.nexoskill.test/api/v1/institution")->assertForbidden()->assertJsonPath('code', 'INSTITUTION_SUSPENDED');
    $this->getJson("http://{$b->slug}.nexoskill.test/api/v1/institution")->assertOk();
});

it('una dirección desconocida no entra', function (string $host): void {
    $this->getJson("http://$host/api/v1/institution")->assertNotFound()->assertJsonPath('code', 'INSTITUTION_NOT_FOUND');
})->with(['no-existe.nexoskill.test', 'nexoskill.test', 'admin.nexoskill.test', 'a.b.nexoskill.test', 'otrositio.test']);

it('la base y el formulario tienen las mismas direcciones válidas', function (string $slug, bool $valid): void {
    $accepts = preg_match(InstitutionAddress::PATTERN, $slug) === 1 && ! in_array($slug, InstitutionAddress::RESERVED, true);
    expect($accepts)->toBe($valid);

    $insert = fn () => DB::connection('pgsql_platform')->table('tenants')->insert(['name' => 'x', 'slug' => $slug]);
    $valid ? expect($insert())->toBeTrue() : expect($insert)->toThrow(QueryException::class);
})->with([
    ['san-martin', true], ['ie2030', true], ['abc', true], [str_repeat('a', 63), true],
    ['ab', false], [str_repeat('a', 64), false], ['-abc', false], ['abc-', false], ['San', false], ['ñandu', false],
    ['a.b', false], ['xn--abc', false], ["abc\n", false],
    ...array_map(fn (string $r): array => [$r, false], InstitutionAddress::RESERVED),
]);
