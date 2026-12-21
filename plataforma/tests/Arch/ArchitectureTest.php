<?php

declare(strict_types=1);

use App\Shared\Database\SqlMigration;
use Illuminate\Filesystem\Filesystem;
use Symfony\Component\Finder\Finder;
use Tests\Arch\ModuleBoundaries;

arch('todo el código usa tipos estrictos')->expect('App')->toUseStrictTypes();
arch('las clases son finales')->expect('App')->classes()->toBeFinal()->ignoring(SqlMigration::class);
arch('sin funciones de depuración ni eval')->expect('App')->not->toUse(['dd', 'dump', 'ray', 'eval', 'var_dump']);
arch('env() solo en config')->expect('App')->not->toUse('env');

it('ningún módulo entra en el interior de otro', function (): void {
    expect(ModuleBoundaries::violations(dirname(__DIR__, 2).'/app/Modules'))->toBe([]);
});

it('la regla detecta usos prohibidos y acepta los permitidos', function (string $code, int $expected): void {
    $dir = sys_get_temp_dir().'/nexo-arch-'.bin2hex(random_bytes(6));
    mkdir("$dir/Courses", recursive: true);
    file_put_contents("$dir/Courses/A.php", "<?php\n$code");

    try {
        expect(ModuleBoundaries::violations($dir))->toHaveCount($expected);
    } finally {
        (new Filesystem)->deleteDirectory($dir);
    }
})->with([
    'modelo ajeno' => ['use App\Modules\Files\Infrastructure\FileModel;', 1],
    'nombre completo' => ['\App\Modules\Files\Domain\File::find();', 1],
    'importación agrupada' => ['use App\Modules\{Files\X, Audit\Y};', 1],
    'agrupada de un módulo' => ['use App\Modules\Files\{Domain\X};', 1],
    'contrato' => ['use App\Modules\Files\Application\Contracts\FileStore;', 0],
    'evento' => ['use App\Modules\Files\Domain\Events\FileScanned;', 0],
    'su propio módulo' => ['use App\Modules\Courses\Domain\Course;', 0],
]);

it('solo el equipo de NexoSkill usa la conexión que ve todas las instituciones', function (): void {
    $users = array_filter(
        array_map(strval(...), array_keys(iterator_to_array(Finder::create()->files()->in(dirname(__DIR__, 2).'/app')->contains("/'pgsql_platform'/")))),
        fn (string $path): bool => ! str_contains($path, '/Modules/Platform/'),
    );

    expect($users)->toBe([]);
});
