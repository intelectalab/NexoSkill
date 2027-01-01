<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\Events\LinksDown;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Mira cada semana si los audios y videos enlazados en las preguntas siguen ahí, y le avisa a quien las escribió antes de que
 * un alumno encuentre el hueco. Sin institución, reparte una tarea para cada una.
 */
final class CheckLinks implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    /** Cuántos por institución y por día: con más, los demás esperan al día siguiente. */
    private const int A_DAY = 25;

    private const int GOOD_DAYS = 7;

    /** Un sitio lento o en mantenimiento no es un enlace caído: se avisa si sigue así tres días. */
    private const int DOUBTS = 3;

    public int $timeout = 800;

    public int $tries = 1;

    public int $uniqueFor = 3600;

    public function __construct(public readonly ?string $tenantId = null)
    {
        // Esperar a otros sitios no puede detener los correos ni los avisos
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('long');
    }

    public function uniqueId(): string
    {
        return $this->tenantId ?? 'all';
    }

    public function handle(TenantContext $context, LinkedMedia $links, ProbeLink $probe): void
    {
        if ($this->tenantId === null) {
            /** @var list<object{id: string}> $tenants */
            $tenants = DB::select('select id from app.active_tenants() as t(id)');
            foreach ($tenants as $tenant) {
                self::dispatch($tenant->id);
            }

            return;
        }
        $context->runForTenant($this->tenantId, function () use ($context, $links, $probe): void {
            $all = $context->elevate($links->all(...));
            $down = [];
            $asked = 0;
            foreach ($all as $url => $uses) {
                $known = Cache::get($this->key('good', $url)) !== null;
                if ($known || $asked === self::A_DAY) {
                    continue;
                }
                $asked++;
                // Fuera de toda transacción: el otro sitio puede tardar
                $there = $probe($url);
                if ($there === true) {
                    Cache::put($this->key('good', $url), 1, now()->addDays(self::GOOD_DAYS));
                    Cache::forget($this->key('doubt', $url));

                    continue;
                }
                $doubts = $there === false ? self::DOUBTS : (int) Cache::get($this->key('doubt', $url), 0) + 1;
                Cache::put($this->key('doubt', $url), $doubts, now()->addDays(self::DOUBTS + 2));
                if ($doubts >= self::DOUBTS) {
                    // Ya se avisa: no se vuelve a mirar hasta la semana que viene
                    Cache::put($this->key('good', $url), 1, now()->addDays(self::GOOD_DAYS));
                    $down[$url] = $uses;
                }
            }
            $this->tell($down);
        });
    }

    /** @param array<string, list<array{question: string, author: string|null, course: string|null, stem: string}>> $down */
    private function tell(array $down): void
    {
        $about = [];
        foreach ($down as $url => $uses) {
            foreach ($uses as $use) {
                $use['author'] === null || $about[$use['author'].'|'.$use['course']][$url] = Str::limit(Str::squish($use['stem']), 80);
            }
        }
        foreach ($about as $who => $found) {
            [$author, $course] = explode('|', $who);
            try {
                event(new LinksDown($author, $course === '' ? null : $course, $found));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }

    /** Con su institución: lo que se avisó en una no calla a otra. */
    private function key(string $what, string $url): string
    {
        return "link-$what:{$this->tenantId}:".hash('sha256', $url);
    }
}
