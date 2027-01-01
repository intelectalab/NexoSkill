<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Modules\Identity\Infrastructure\GuestBook;
use App\Shared\Security\Qr;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los enlaces que un docente reparte desde su cuenta personal. */
final readonly class GuestLinks
{
    public const int MAX_DAYS = 120;

    /** Cuánto se guardan las respuestas de los invitados después de cerrar. */
    public const int KEEP_DAYS = 90;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private AuditLog $audit, private Plan $plan) {}

    public function count(?string $courseId): int
    {
        return DB::table('guest_links')->when($courseId !== null, fn ($q) => $q->where('course_id', $courseId))->count();
    }

    /** @return list<array<string, mixed>> del más nuevo al más antiguo */
    public function all(?string $courseId): array
    {
        $rows = DB::table('guest_links as l')->when($courseId !== null, fn ($q) => $q->where('l.course_id', $courseId))->orderByDesc('l.created_at')->limit(100)
            ->get(['l.*', DB::raw('(select count(*) from guests g where g.link_id = l.id) as guests')]);
        $titles = $rows->isEmpty() ? [] : $this->courses->taught();

        return array_values($rows->map(fn (stdClass $l): array => $this->shown($l, $titles[$l->course_id] ?? null))->all());
    }

    /** @return array<string, mixed> con su QR y quiénes entraron */
    public function show(string $id): array
    {
        $link = DB::table('guest_links as l')->where('l.id', $id)->first(['l.*', DB::raw('(select count(*) from guests g where g.link_id = l.id) as guests')]) ?? abort(404);
        $shown = $this->shown($link, $this->courses->taught()[$link->course_id] ?? null);

        return [...$shown, 'qr' => $shown['open'] ? Qr::svg($shown['url']) : null,
            'people' => DB::table('guests as g')->join('users as u', 'u.id', '=', 'g.user_id')->where('g.link_id', $id)->orderByRaw('lower(g.nickname)')->get(['g.user_id as id', 'g.nickname', 'u.last_seen_at'])->all()];
    }

    public function create(string $courseId, int $max, string $closesOn, string $by): string
    {
        $this->courses->authorize($courseId);
        if ($this->courses->published($courseId) === null) {
            throw ValidationException::withMessages(['course_id' => 'Este curso está oculto. Muéstralo a tus alumnos antes de compartirlo.']);
        }
        if (! $this->plan->fits('STUDENTS')) {
            throw ValidationException::withMessages(['max_guests' => 'Tus enlaces abiertos ya llenaron el límite de alumnos de tu cuenta. Cierra uno para abrir otro.']);
        }
        $zone = DB::table('tenant_settings')->value('timezone');
        $closes = Carbon::parse($closesOn, is_string($zone) ? $zone : 'America/Lima')->endOfDay()->utc();
        if ($closes->isPast() || $closes->gt(now()->addDays(self::MAX_DAYS))) {
            throw ValidationException::withMessages(['closes_on' => 'Elige un día desde hoy y dentro de los próximos '.(self::MAX_DAYS - 1).' días.']);
        }
        $id = (string) Str::uuid7();
        $token = Str::lower(Str::random(24));
        DB::table('guest_links')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'token_hash' => GuestBook::linkHash($token), 'token_enc' => Crypt::encryptString($token),
            'max_guests' => $max, 'closes_at' => $closes, 'created_by' => $by, 'created_at' => now()]);
        $this->audit->note('guests.link_opened', 'course', $courseId, ['max' => $max, 'until' => $closesOn]);

        return $id;
    }

    /** Quienes estaban dentro salen en ese momento. */
    public function close(string $id): void
    {
        $course = DB::table('guest_links')->where('id', $id)->value('course_id') ?? abort(404);
        if (DB::table('guest_links')->where('id', $id)->where('closes_at', '>', now())->update(['closes_at' => now()]) === 1) {
            $this->audit->note('guests.link_closed', 'course', (string) $course);
        }
    }

    /** @return array<string, mixed> */
    private function shown(stdClass $l, ?string $title): array
    {
        $closes = Carbon::parse($l->closes_at);
        $open = $closes->isFuture();

        return [
            'id' => $l->id, 'course_id' => $l->course_id, 'course' => $title, 'open' => $open, 'max_guests' => $l->max_guests, 'guests' => (int) $l->guests,
            'closes_at' => $closes->toIso8601String(), 'created_at' => Carbon::parse($l->created_at)->toIso8601String(),
            'url' => $open ? self::url(Crypt::decryptString($l->token_enc)) : null,
            // Hasta cuándo se guardan las respuestas, y lo que queda después
            'forgets_on' => $closes->copy()->addDays(self::KEEP_DAYS)->toDateString(), 'forgotten' => $l->forgotten_at !== null,
            'summary' => $l->summary_json === null ? null : json_decode($l->summary_json, true),
        ];
    }

    private static function url(string $token): string
    {
        // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro
        return str_replace('{slug}', (string) DB::table('tenants')->value('slug'), config()->string('tenancy.institution_url'))."/invitado#$token";
    }
}
