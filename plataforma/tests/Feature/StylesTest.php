<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->owner = platformAdmin();
    $this->team = fn (string $method, string $path, array $data = [], ?PlatformAdmin $as = null) => asTeam($this, $as ?? $this->owner)->json($method, 'https://'.config('tenancy.admin_host')."/api/v1/platform$path", $data);
    $this->style = ['brand_color' => '#0B5FB3', 'style' => 'CLEAN', 'look' => ['page' => '#FDF6EC', 'titles' => 'Merriweather', 'boxes' => 'RAISED', 'door' => 'TOP']];
});

it('el equipo le pone su estilo a una institución, ella lo ve y la otra no cambia', function (): void {
    $other = new School($this);
    $url = "/institutions/{$this->school->tenant}/style";
    ($this->team)('GET', $url)->assertOk()->assertJsonPath('data.brand_color', '#b0124a')->assertJsonPath('data.look.page', null);
    foreach ([1, 2] as $_) {
        ($this->team)('PUT', $url, $this->style)->assertOk()->assertJsonPath('data.look.page', '#fdf6ec');
    }
    expect($this->school->audit($this->school->tenant))->toBe(['institution.appearance_changed']);

    $this->school->call('GET', '/institution')->assertJsonPath('data.brand_color', '#0b5fb3')->assertJsonPath('data.style', 'CLEAN')->assertJsonPath('data.look.titles', 'Merriweather')->assertJsonPath('data.look.door', 'TOP');
    $other->call('GET', '/institution')->assertJsonPath('data.brand_color', '#b0124a')->assertJsonPath('data.look.titles', null);

    ($this->team)('PUT', $url, [...$this->style, 'look' => ['page' => 'red']])->assertJsonValidationErrorFor('look.page');
    ($this->team)('PUT', $url, ['brand_color' => '#0b5fb3', 'style' => 'CLEAN'])->assertJsonValidationErrorFor('look');
    ($this->team)('PUT', '/institutions/'.Str::uuid().'/style', $this->style)->assertNotFound();
});

it('el equipo elige de qué sitios puede incrustar cada institución', function (): void {
    $url = "/institutions/{$this->school->tenant}/embed-sites";
    $all = ['GENIALLY', 'MAPS', 'DRIVE', 'PADLET', 'H5P', 'WOOCLAP'];
    $this->school->call('GET', '/institution')->assertJsonPath('data.embed_sites', $all);
    ($this->team)('PUT', $url, ['sites' => ['MAPS', 'OTRO']])->assertJsonValidationErrorFor('sites.1');
    ($this->team)('PUT', $url, ['sites' => ['PADLET', 'MAPS']])->assertOk()->assertJsonPath('data.embed_sites', ['MAPS', 'PADLET']);
    ($this->team)('PUT', $url, ['sites' => ['MAPS', 'PADLET']])->assertOk();
    expect($this->school->audit($this->school->tenant))->toBe(['institution.embed_sites']);
    $this->school->call('GET', '/institution')->assertJsonPath('data.embed_sites', ['MAPS', 'PADLET']);
    (new School($this))->call('GET', '/institution')->assertJsonPath('data.embed_sites', $all);
    ($this->team)('PUT', $url, ['sites' => []])->assertOk()->assertJsonPath('data.embed_sites', []);
    ($this->team)('PUT', $url, ['sites' => []], platformAdmin(role: 'Cobros'))->assertForbidden();
});

it('guarda estilos para repetirlos: el mismo nombre lo reemplaza', function (): void {
    $name = 'Estilo '.Str::random(6);
    $find = fn (array $list): ?array => collect($list)->firstWhere('name', $name);
    ($this->team)('POST', '/styles', [...$this->style, 'name' => ''])->assertJsonValidationErrorFor('name');
    ($this->team)('POST', '/styles', [...$this->style, 'name' => $name])->assertCreated();
    $again = ($this->team)('POST', '/styles', ['name' => mb_strtoupper($name), 'brand_color' => '#112233', 'style' => 'COVER', 'look' => []])->assertCreated()->json('data');
    expect($find($again))->toBeNull();
    $kept = collect($again)->firstWhere('name', mb_strtoupper($name));
    expect($kept['brand_color'])->toBe('#112233')->and($kept['look']['page'])->toBeNull();

    ($this->team)('DELETE', "/styles/{$kept['id']}")->assertOk();
    ($this->team)('DELETE', "/styles/{$kept['id']}")->assertNotFound();
    expect(DB::connection('pgsql_platform')->table('platform_styles')->where('id', $kept['id'])->exists())->toBeFalse();
});

it('el equipo deja un estilo listo para todas las instituciones', function (): void {
    $name = 'Estilo '.Str::random(6);
    $made = collect(($this->team)('POST', '/styles', [...$this->style, 'name' => $name])->assertCreated()->json('data'))->firstWhere('name', $name);
    expect($made['shared'])->toBeFalse();
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $seen = function () use ($name): bool {
        $this->school->signIn('admin@ejemplo.test')->assertOk();

        return collect($this->school->call('GET', '/institution/web/designs')->assertOk()->json('shared'))->contains('name', $name);
    };
    expect($seen())->toBeFalse();
    ($this->team)('PUT', "/styles/{$made['id']}/shared", ['shared' => true])->assertOk();
    expect($seen())->toBeTrue();
    ($this->team)('DELETE', "/styles/{$made['id']}")->assertOk();
    expect($seen())->toBeFalse();
});

it('quien no puede editar instituciones no toca su estilo', function (string $method, string $path): void {
    ($this->team)($method, str_replace('{id}', $this->school->tenant, $path), $this->style, platformAdmin(role: 'Cobros'))->assertForbidden();
})->with([['GET', '/institutions/{id}/style'], ['PUT', '/institutions/{id}/style'], ['GET', '/styles'], ['POST', '/styles']]);
