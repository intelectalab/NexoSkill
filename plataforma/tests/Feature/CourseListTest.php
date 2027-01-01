<?php

declare(strict_types=1);

use App\Shared\Files\SheetReader;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = (new School($this))->asAdmin();
    $this->write = fn (array $rows) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('courses')->insert(array_map(fn (array $row): array => ['tenant_id' => $this->school->tenant, 'title' => 'Curso', 'category' => null, 'status' => 'DRAFT', 'ends_on' => null, ...$row], $rows))));
    $this->list = fn (string $query) => $this->school->call('GET', "/courses?$query")->assertOk();
});

it('con 400 cursos, el que se busca aparece y las páginas los traen todos', function (): void {
    ($this->write)([['title' => 'Zoología marina'], ...array_map(fn (int $n): array => ['title' => sprintf('Curso %03d', $n)], range(1, 400))]);
    ($this->list)('q=zoo&limit=24')->assertJsonPath('total', 1)->assertJsonPath('data.0.title', 'Zoología marina');
    ($this->list)('limit=24')->assertJsonPath('total', 401)->assertJsonCount(24, 'data');
    ($this->list)('limit=24&page=17')->assertJsonCount(17, 'data')->assertJsonPath('data.16.title', 'Zoología marina');
    ($this->list)('page=3')->assertJsonCount(1, 'data');
});

it('el estado y la categoría se filtran en el servidor, y el Excel trae lo mismo', function (): void {
    ($this->write)([
        ['title' => 'Vigente', 'category' => 'Ciencias'], ['title' => '=Terminado', 'ends_on' => '2020-01-01', 'category' => 'Ciencias'], ['title' => 'Archivado', 'status' => 'ARCHIVED'], ['title' => 'Otra', 'category' => 'Letras'],
    ]);
    $titles = fn (string $query): array => ($this->list)($query)->json('data.*.title');
    expect($titles('state=OPEN'))->toBe(['Otra', 'Vigente'])->and($titles('state=OVER'))->toHaveCount(2)->and($titles('state=DRAFT&category=Ciencias'))->toBe(['Vigente'])
        ->and($titles('state=ACTIVE'))->toBe([])->and($titles('state=WEB'))->toBe([])->and($titles(''))->toHaveCount(4);
    ($this->list)('state=ACTIVE')->assertJsonPath('any', true)->assertJsonPath('total', 0);
    $this->school->call('GET', '/courses?state=OTRO')->assertJsonValidationErrorFor('state');

    $file = $this->school->call('GET', '/courses/export?state=OVER&category=Ciencias')->assertOk()->baseResponse->getFile()->getPathname();
    $rows = array_values(iterator_to_array(SheetReader::rows($file, 'xlsx')));
    expect(array_column(array_slice($rows, 1, 3), 1, 0))->toBe(['Categoría' => 'Ciencias', 'Estado' => 'Terminados', 'Cursos' => '1'])->and($rows)->toHaveCount(6)->and($rows[5][0])->toBe("'=Terminado");
});

it('quien enseña descarga solo los suyos', function (): void {
    ($this->write)([['title' => 'Ajeno']]);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    ($this->list)('state=OPEN')->assertJsonPath('total', 0)->assertJsonPath('any', false);
    $file = $this->school->call('GET', '/courses/export')->assertOk()->baseResponse->getFile()->getPathname();
    expect(array_merge(...array_values(iterator_to_array(SheetReader::rows($file, 'xlsx')))))->not->toContain('Ajeno');
});
