<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Shared\Security\OutsideWeb;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use stdClass;
use Throwable;

/**
 * Lleva a Moodle la nota que hay aquí. Si no se puede, se intenta otra vez: una caída nunca se vuelve un cero.
 * Moodle guarda la última que recibe, así que mandar dos veces la misma no cambia nada.
 */
final readonly class SendScores
{
    public const int OUT_OF = 20;

    /** Cuánto se espera después de cada intento fallido, en minutos. Después del último, avisa y espera a que alguien pida reintentar. */
    private const array WAITS = [5, 5, 15, 60, 180, 720, 1440, 1440, 1440, 1440];

    public function __construct(private TenantContext $context, private Signer $signer, private CourseResults $results) {}

    public function send(string $courseId, string $studentId): void
    {
        // Con milésimas propias: si llega otra nota mientras se envía esta, se nota y se vuelve a enviar
        $claim = now()->addMinutes(2)->format('Y-m-d H:i:s.uP');
        $seats = $this->context->elevate(fn (): array => DB::transaction(function () use ($courseId, $studentId, $claim): array {
            /** @var list<string> $ids */
            $ids = DB::table('lti_seats as s')->join('lti_links as l', 'l.id', '=', 's.link_id')->where('l.course_id', $courseId)->where('s.user_id', $studentId)->whereNotNull('s.lineitem_url')->pluck('s.id')->all();
            // Reclamarlas aplaza el siguiente intento: otro que llegue a la vez no manda lo mismo
            $claimed = $ids === [] ? [] : DB::table('lti_seats')->whereIn('id', $ids)->where(fn ($q) => $q->whereNull('next_try_at')->orWhere('next_try_at', '<=', now()))->lockForUpdate()->pluck('id')->all();
            DB::table('lti_seats')->whereIn('id', $claimed)->update(['next_try_at' => $claim]);

            return DB::table('lti_seats as s')->join('lti_links as l', 'l.id', '=', 's.link_id')->join('lti_platforms as p', 'p.id', '=', 'l.platform_id')->join('lti_people as e', fn ($j) => $j->on('e.user_id', '=', 's.user_id')->on('e.platform_id', '=', 'p.id'))
                ->whereIn('s.id', $claimed)->get(['s.*', 'l.item_id', 'l.platform_id', 'p.status', 'p.client_id', 'p.token_url', 'e.subject'])->all();
        }));
        if ($seats === []) {
            return;
        }
        // La hora es la de antes de leer la nota: si otra más nueva se adelanta, Moodle descarta esta
        $readAt = now()->utc()->format('Y-m-d\TH:i:s.vP');
        $marks = $this->results->marks($courseId, $studentId);
        foreach ($seats as $seat) {
            $mark = $marks[$seat->item_id] ?? ['percent' => null, 'state' => 'NONE'];
            $percent = $mark['percent'] === null ? null : round(min(100, max(0, $mark['percent'])), 2);
            $state = $percent !== null ? 'DONE' : ($mark['state'] === 'REVIEW' ? 'REVIEW' : null);
            // Mientras se revisa un intento nuevo se conserva allá la nota que ya tenía
            $isNew = $state !== null && ($state === 'DONE' ? $seat->sent_state !== 'DONE' || (float) $seat->sent_percent !== $percent : $seat->sent_state === null);
            if (! $isNew) {
                $this->settle($seat->id, $claim, ['next_try_at' => null, 'tries' => 0, 'problem' => null]);

                continue;
            }
            try {
                $seat->status === 'ACTIVE' || throw new RuntimeException('La conexión con ese Moodle está cortada.');
                $kept = $this->post($seat, $percent, $readAt);
                $this->settle($seat->id, $claim, ['next_try_at' => null, 'tries' => 0, 'problem' => null], ! $kept ? [] : ['sent_state' => $state, 'sent_percent' => $percent, 'sent_at' => now()]);
            } catch (Throwable $e) {
                $this->failed($seat, $claim, $e);
            }
        }
    }

    public function countLog(string $platformId): int
    {
        return $this->logged($platformId)->count();
    }

    private function logged(string $platformId): Builder
    {
        return DB::table('lti_seats as s')->join('lti_links as l', 'l.id', '=', 's.link_id')->where('l.platform_id', $platformId)
            ->where(fn ($q) => $q->whereNotNull('s.sent_at')->orWhereNotNull('s.next_try_at')->orWhereNotNull('s.problem'));
    }

    /**
     * Lo que se envió o espera, lo más reciente primero.
     *
     * @return list<array<string, mixed>>
     */
    public function log(string $platformId): array
    {
        $rows = $this->logged($platformId)->join('users as u', 'u.id', '=', 's.user_id')->orderByRaw('(s.problem is not null) desc, greatest(s.sent_at, s.created_at) desc')->limit(50)
            ->get(['s.id', 's.sent_percent', 's.sent_state', 's.sent_at', 's.next_try_at', 's.problem', 's.tries', 'l.course_id', 'l.item_id', DB::raw("trim(u.first_name || ' ' || u.last_name) as person")]);
        $names = [];
        foreach ($rows->pluck('course_id')->unique() as $course) {
            $names += array_column($this->results->graded((string) $course), 'title', 'id');
        }

        return array_values($rows->map(fn (stdClass $r): array => ['id' => $r->id, 'person' => $r->person, 'activity' => $names[$r->item_id] ?? null, 'state' => match (true) {
            $r->problem !== null && $r->next_try_at === null => 'STOPPED', $r->next_try_at !== null => 'WAITING', default => $r->sent_state,
        }, 'grade' => $r->sent_percent === null ? null : round($r->sent_percent * self::OUT_OF / 100, 2), 'at' => $r->sent_at, 'problem' => $r->problem])->all());
    }

    /** Vuelve a intentar lo que se detuvo. @return int cuántas */
    public function again(string $platformId): int
    {
        return DB::table('lti_seats')->whereNotNull('problem')->whereIn('link_id', DB::table('lti_links')->where('platform_id', $platformId)->select('id'))->update(['tries' => 0, 'next_try_at' => now()]);
    }

    /** @return bool falso si allá ya había una más nueva */
    private function post(stdClass $seat, ?float $percent, string $readAt): bool
    {
        $url = $seat->lineitem_url;
        $at = strcspn($url, '?');
        $url = rtrim(substr($url, 0, $at), '/').'/scores'.substr($url, $at);
        $body = json_encode([
            'userId' => $seat->subject, 'timestamp' => $readAt, 'activityProgress' => $percent === null ? 'Submitted' : 'Completed', 'gradingProgress' => $percent === null ? 'PendingManual' : 'FullyGraded',
            ...($percent === null ? [] : ['scoreGiven' => round($percent * self::OUT_OF / 100, 4), 'scoreMaximum' => self::OUT_OF]),
        ], JSON_THROW_ON_ERROR);
        $answer = OutsideWeb::to($url)->withToken($this->permission($seat))->withBody($body, 'application/vnd.ims.lis.v1.score+json')->post($url);
        if ($answer->status() === 401) {
            Cache::forget($this->permissionKey($seat));
        }
        if ($answer->status() === 409) {
            return false;
        }
        $answer->throw();

        return true;
    }

    private function permission(stdClass $seat): string
    {
        $key = $this->permissionKey($seat);
        $known = Cache::get($key);
        if (is_string($known)) {
            return decrypt($known);
        }
        $answer = OutsideWeb::to($seat->token_url)->asForm()->post($seat->token_url, [
            'grant_type' => 'client_credentials', 'client_assertion_type' => 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', 'scope' => Platforms::SCORE,
            'client_assertion' => $this->signer->sign(['iss' => $seat->client_id, 'sub' => $seat->client_id, 'aud' => $seat->token_url], 60),
        ])->throw();
        $token = $answer->json('access_token');
        $seconds = $answer->json('expires_in');
        if (! is_string($token) || $token === '') {
            throw new RuntimeException('No dio permiso para poner notas.');
        }
        Cache::put($key, encrypt($token), max(30, (is_numeric($seconds) ? (int) $seconds : 60) - 60));

        return $token;
    }

    private function permissionKey(stdClass $seat): string
    {
        return "lti:token:{$this->context->tenantId()}:{$seat->platform_id}";
    }

    private function failed(stdClass $seat, string $claim, Throwable $e): void
    {
        $wait = self::WAITS[$seat->tries] ?? null;
        $problem = $e instanceof RequestException ? match (true) {
            $e->response->status() === 404 => 'La actividad ya no está en Moodle.',
            in_array($e->response->status(), [400, 401, 403], true) => 'Moodle no aceptó la nota. Revisa que el alumno siga en el curso y que la herramienta esté activa.',
            default => "Moodle respondió con un error ({$e->response->status()}).",
        } : ($seat->status === 'ACTIVE' ? 'Moodle no responde.' : 'La conexión con ese Moodle está cortada.');
        $this->settle($seat->id, $claim, ['tries' => min(100, $seat->tries + 1), 'next_try_at' => $wait === null ? null : now()->addMinutes($wait), 'problem' => $problem]);
        logger()->warning('No se pudo enviar una nota a Moodle', ['seat' => $seat->id, 'error' => Str::limit($e->getMessage(), 300)]);
    }

    /**
     * @param  array<string, mixed>  $next  qué sigue: no pisa lo que haya pedido una nota más nueva
     * @param  array<string, mixed>  $sent
     */
    private function settle(string $id, string $claim, array $next, array $sent = []): void
    {
        $this->context->elevate(function () use ($id, $claim, $next, $sent): void {
            $sent === [] || DB::table('lti_seats')->where('id', $id)->update($sent);
            DB::table('lti_seats')->where('id', $id)->where('next_try_at', $claim)->update($next);
        });
    }
}
