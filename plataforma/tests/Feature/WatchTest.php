<?php

declare(strict_types=1);

use App\Modules\Platform\Application\CheckServices;
use App\Modules\Platform\Application\ServiceProbe;
use App\Modules\Platform\Infrastructure\Incidents;
use Illuminate\Contracts\Mail\Factory;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Tests\Support\School;

beforeEach(function (): void {
    Cache::flush();
    Cache::store('file')->forget('platform:watch');
    $this->healthy = true;
    app()->bind(CheckServices::class, fn () => new CheckServices([new class(fn () => $this->healthy) implements ServiceProbe
    {
        public function __construct(private Closure $ok) {}

        public function code(): string
        {
            return 'math';
        }

        public function check(): bool
        {
            return ($this->ok)();
        }
    }]));
    config(['services.alerts.email' => 'guardia@nexoskill.test', 'services.alerts.disk_percent' => 0, 'services.backup.mark' => '']);
    // El correo de verdad, en memoria: Mail::fake no guarda los de texto simple
    $this->sent = fn (): array => array_map(fn ($m) => $m->getOriginalMessage(), Mail::mailer('array')->getSymfonyTransport()->messages()->all());
    config(['mail.default' => 'array']);
    app(Factory::class)->purge('array');
    $this->watch = fn () => Artisan::call('plataforma:vigilar') === 0 ? Artisan::output() : '';
});

it('avisa de un problema que dura, una sola vez, y cuando se resuelve', function (): void {
    expect(($this->watch)())->toContain('Todo en orden');
    $this->healthy = false;
    ($this->watch)();
    // Una caída de un instante no despierta a nadie
    expect(($this->sent)())->toBeEmpty();
    ($this->watch)();
    ($this->watch)();
    expect(($this->sent)())->toHaveCount(1)
        ->and(($this->sent)()[0]->getTextBody())->toContain('Sin respuesta: el corrector de matemática.')
        ->and(($this->sent)()[0]->getTo()[0]->getAddress())->toBe('guardia@nexoskill.test');

    $this->travel(7)->hours();
    ($this->watch)();
    expect(($this->sent)())->toHaveCount(2);

    $this->healthy = true;
    ($this->watch)();
    ($this->watch)();
    expect(($this->sent)())->toHaveCount(3)->and(($this->sent)()[2]->getSubject())->toBe('NexoSkill: resuelto');
});

it('cuenta los errores del servidor sin contar su motivo a nadie', function (): void {
    Route::get('prueba-de-error', fn () => throw new RuntimeException('clave secreta'));
    config(['app.debug' => false]);
    for ($i = 0; $i < 5; $i++) {
        $this->getJson('/prueba-de-error')->assertStatus(500)->assertHeader('X-Request-Id')->assertDontSee('secreta');
    }
    $this->getJson('/no-existe')->assertNotFound();
    expect(Incidents::recent(Incidents::ERRORS))->toBe(5)->and(($this->watch)())->toContain('5 peticiones terminaron en error');

    $this->travel(11)->minutes();
    expect(($this->watch)())->toContain('Todo en orden');
});

it('nota los correos que no salen y el respaldo que falta', function (): void {
    $school = new School($this);
    $mail = ['tenant_id' => $school->tenant, 'topic' => 'mail.notice', 'payload' => '{}'];
    // Uno que espera a la mañana no es un problema; uno que ya falló, sí
    School::db()->table('outbox_events')->insert([...$mail, 'dedupe_key' => 'a', 'created_at' => DB::raw("now() - interval '1 hour'"), 'available_at' => DB::raw("now() + interval '6 hours'")]);
    expect(($this->watch)())->toContain('Todo en orden');
    School::db()->table('outbox_events')->insert([...$mail, 'dedupe_key' => 'b', 'attempts' => 3, 'created_at' => DB::raw("now() - interval '1 hour'"), 'available_at' => DB::raw("now() + interval '6 hours'")]);
    expect(($this->watch)())->toContain('1 correos llevan más de 10 minutos');

    $mark = sys_get_temp_dir().'/respaldo-'.bin2hex(random_bytes(4));
    config(['services.backup.mark' => $mark]);
    expect(($this->watch)())->toContain('Todavía no hay ningún respaldo');
    touch($mark, time() - 13 * 3600);
    expect(($this->watch)())->toContain('de hace 13 horas');
    touch($mark);
    expect(($this->watch)())->not->toContain('respaldo');
    unlink($mark);

    config(['services.backup.mark' => '', 'services.alerts.disk_percent' => 101]);
    expect(($this->watch)())->toContain('de disco libre');
});

it('solo se pide un certificado HTTPS para direcciones nuestras', function (): void {
    $school = new School($this);
    $domain = config()->string('tenancy.domain');
    foreach ([$domain, "www.$domain", "admin.$domain", "{$school->slug}.$domain"] as $good) {
        $this->get("/internal/address?domain=$good")->assertOk();
    }
    foreach (["otra-que-no-existe.$domain", "a.{$school->slug}.$domain", 'ejemplo.com', "x$domain", ''] as $bad) {
        $this->get("/internal/address?domain=$bad")->assertNotFound();
    }
});
