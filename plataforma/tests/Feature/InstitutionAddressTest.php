<?php

declare(strict_types=1);

use App\Modules\Platform\Domain\InstitutionAddress;
use App\Modules\Tenancy\Application\Contracts\Look;
use App\Modules\Tenancy\Application\Template;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Tests\Support\School;
use Tests\Support\World;

it('cada dirección muestra solo su institución', function (): void {
    // La plataforma no tiene llave, pero cada una de estas instituciones trae la suya
    config(['services.ai.key' => '']);
    [$a, $b] = [new World, new World];

    foreach ([$a, $b] as $world) {
        $this->getJson("http://{$world->slug}.nexoskill.test/api/v1/institution")
            ->assertOk()->assertExactJson(['data' => ['name' => "Institución {$world->slug}", 'brand_color' => '#b0124a', 'level' => 'SCHOOL', 'style' => 'COVER', 'look' => Look::of(null), 'template' => Template::of('SCHOOL', null), 'needs_setup' => true, 'logo' => null, 'login_title' => null, 'login_text' => null, 'web' => false, 'photo' => null, 'own_brand' => true, 'beyond_plan' => [], 'hidden_by_plan' => [], 'signup' => false, 'google' => false, 'microsoft' => false, 'classic_look' => false, 'other_ages' => false, 'idle_minutes' => null, 'kid_doors' => ['FACES', 'CARD', 'FAMILY'], 'personal' => false, 'ai' => true, 'legal' => ['name' => null, 'tax_id' => null, 'address' => null], 'country' => 'PE', 'currency' => 'PEN', 'file_limits' => ['video' => 30, 'audio' => 30, 'document' => 25, 'image' => 10], 'embed_sites' => ['GENIALLY', 'MAPS', 'DRIVE', 'PADLET', 'H5P', 'WOOCLAP']]]);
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

it('por ruta abre la misma institución que por subdominio', function (): void {
    [$a, $b] = [new World, new World];

    $this->getJson("http://nexoskill.test/{$a->slug}/api/v1/institution?tenant_id={$b->id['tenant']}")
        ->assertOk()->assertJsonPath('data.name', "Institución {$a->slug}");
    // Solo en el dominio principal: en el de una institución no se puede pedir otra
    $this->getJson("http://{$a->slug}.nexoskill.test/{$b->slug}/api/v1/institution")->assertNotFound();
    $this->getJson("http://otrositio.test/{$a->slug}/api/v1/institution")->assertNotFound();
    $this->getJson('http://nexoskill.test/no-existe/api/v1/institution')->assertNotFound()->assertJsonPath('code', 'INSTITUTION_NOT_FOUND');
    $this->getJson('http://nexoskill.test/admin/api/v1/institution')->assertNotFound();
    $this->getJson('http://nexoskill.test/admin/api/v1/platform/session')->assertOk();
    $this->getJson("http://nexoskill.test/{$a->slug}/api/v1/platform/session")->assertNotFound();
});

it('por ruta, la sesión y sus cookies son solo de esa institución', function (): void {
    [$a, $b] = [new School($this), new School($this)];
    $a->person('TEACHER', 'docente@ejemplo.test');
    $url = fn (School $s, string $path): string => "http://nexoskill.test/{$s->slug}/api/v1$path";

    $in = $this->postJson($url($a, '/session'), ['identifier' => 'docente@ejemplo.test', 'password' => School::PASSWORD])->assertOk();
    $paths = collect($in->headers->getCookies())->map(fn ($c): string => $c->getPath())->unique()->values()->all();
    expect($paths)->toBe(["/{$a->slug}"]);

    $this->getJson($url($a, '/session'))->assertJsonPath('data.email', 'docente@ejemplo.test');
    $this->getJson($url($b, '/session'))->assertJsonPath('data', null);

    // La petición siguiente, por subdominio, vuelve a la raíz
    $root = $this->getJson("http://{$a->slug}.nexoskill.test/api/v1/session");
    expect(collect($root->headers->getCookies())->map(fn ($c): string => $c->getPath())->unique()->values()->all())->toBe(['/']);
});

it('por ruta, un archivo abre con su enlace firmado', function (): void {
    $signed = URL::temporarySignedRoute('files.download', now()->addMinute(), ['file' => Str::uuid()->toString(), 'person' => Str::uuid()->toString()], absolute: false);
    $school = new School($this);

    // Con la firma cambiada se rechaza; con la buena, pide ingresar
    $this->getJson("http://nexoskill.test/{$school->slug}".str_replace('signature=', 'signature=0', $signed))->assertForbidden();
    $this->getJson("http://nexoskill.test/{$school->slug}$signed")->assertUnauthorized();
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
