<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use stdClass;
use Symfony\Component\HttpFoundation\Response;

/** Los certificados de quien pregunta, los de un curso y la página que comprueba uno. */
final readonly class Certificates
{
    /** Cuántos puede dar un curso. */
    private const int MOST = 6;

    public function __construct(private TenantContext $context, private Issuer $issuer, private CourseDirectory $courses, private CourseResults $results, private CurrentPerson $person, private StudentDirectory $people, private Templates $templates, private Layouts $layouts, private FileCatalog $files, private CourseStanding $standing, private AuditTrail $audit) {}

    /** @return array{issued: list<array<string, mixed>>, pending: list<array<string, mixed>>} */
    public function mine(): array
    {
        $me = $this->person->id();
        $issued = DB::table('certificates')->where('student_id', $me)->orderByDesc('issued_at')->get();
        $pending = [];
        // Quien dicta también puede recibir uno, en una fecha o a mano
        foreach ($this->context->role() === 'STUDENT' ? $this->courses->attended($me, 'lessons') : $this->courses->taught($me) as $course => $title) {
            // Uno que se da a mano no se promete
            $gives = array_values(array_filter($this->issuer->all($course), fn (stdClass $s): bool => $s->is_enabled && $s->delivery !== 'HAND'));
            $turns = $gives === [] ? [] : $this->issuer->turns($course, $me);
            $gives = array_values(array_filter($gives, fn (stdClass $s): bool => Issuer::fits($turns, $s->id, $me)));
            foreach ($gives as $s) {
                if ($issued->contains(fn (stdClass $c): bool => $c->course_id === $course && $c->setting_id === $s->id)) {
                    continue;
                }
                $missing = $this->issuer->missing($course, $me, $s)[$me]['list'] ?? [];
                if ($s->delivery === 'DATE') {
                    if ($s->dated_at !== null && $missing === []) {
                        continue;           // llegó después de la fecha
                    }
                    $s->dated_at === null && $missing[] = ['kind' => 'DATE', 'on' => $s->give_on];
                }
                $pending[] = ['course_id' => $course, 'setting' => $s->id, 'name' => count($gives) > 1 ? $s->name : null, 'title' => $title, 'missing' => $missing];
            }
        }

        return ['issued' => array_values($issued->map(fn (stdClass $c): array => [...self::present($c), 'course_id' => $c->course_id, 'setting' => $c->setting_id, 'reason' => $c->revoke_reason])->all()), 'pending' => $pending];
    }

    /** @return array<string, mixed> */
    public function ofCourse(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $rows = DB::table('certificates')->where('course_id', $courseId)->orderByDesc('issued_at')->get();
        $gives = $this->issuer->all($courseId);
        $waiting = $people = [];
        $turns = $this->issuer->turns($courseId);
        $groups = $this->standing->groups($courseId);
        foreach ($gives as $s) {
            $missing = $s->is_enabled ? array_filter($this->issuer->missing($courseId, null, $s), fn (string $person): bool => Issuer::fits($turns, $s->id, $person), ARRAY_FILTER_USE_KEY) : [];
            $people += $this->people->describe(array_keys(array_diff_key($missing, $people)));
            $own = $rows->where('setting_id', $s->id);
            $valid = $own->whereNull('revoked_at')->pluck('student_id')->flip();
            foreach ($missing as $student => $m) {
                if ($valid->has($student)) {
                    continue;
                }
                $s->delivery === 'DATE' && $s->dated_at === null && $m['list'][] = ['kind' => 'DATE', 'on' => $s->give_on];
                $waiting[] = ['setting' => $s->id, 'student_id' => $student, 'name' => trim(($people[$student]['first_name'] ?? '').' '.($people[$student]['last_name'] ?? '')), 'missing' => $m['list'], 'revoked' => $own->contains('student_id', $student)];
            }
        }
        usort($waiting, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

        return ['gives' => array_map(fn (stdClass $s): array => [...array_diff_key((array) $s, ['pass_percent' => 0, 'dated_at' => 0]), 'problem' => $this->problem($s, $groups), 'pass_grade' => $s->pass_percent === null ? null : $this->results->shown($courseId, (float) $s->pass_percent, typed: true), 'given' => $rows->where('setting_id', $s->id)->count()], $gives), 'title' => $this->courses->titles([$courseId])[$courseId] ?? '', 'templates' => $this->templates->all($courseId), 'pass' => $this->results->passMark($courseId), 'scale' => $this->results->scale($courseId), 'waiting' => $waiting, 'groups' => $groups,
            'issued' => array_values($rows->map(fn (stdClass $c): array => [...self::present($c), 'id' => $c->id, 'student_id' => $c->student_id, 'setting' => $c->setting_id, 'reason' => $c->revoke_reason])->all())];
    }

    /**
     * Uno de los certificados del curso. Null: otro más.
     *
     * @param  array{name: string, is_enabled: bool, needs_pass: bool, hours: int|null, valid_months: int|null, signer_name: string|null, signer_role: string|null, template_id: string|null}  $settings
     * @param  string|null  $passGrade  su propia nota mínima, en la escala del curso. Null: la de aprobar
     * @param  array{audience: string, group_id: string|null, delivery: string, give_on: string|null}|null  $whom  para quién es y cuándo se da. Null: como estaba
     */
    public function configure(string $courseId, ?string $id, array $settings, ?string $passGrade = null, ?array $whom = null): void
    {
        $this->courses->authorize($courseId);
        $before = $id === null ? null : (array_values(array_filter($this->issuer->all($courseId), fn (stdClass $s): bool => $s->id === $id))[0] ?? abort(404));
        $whom ??= ['audience' => $before->audience ?? 'ALL', 'group_id' => $before?->group_id, 'delivery' => $before->delivery ?? 'FINISH', 'give_on' => $before?->give_on];
        $settings['is_enabled'] && $this->check($courseId, $whom, $before);
        // Si cambia para quién o cuándo, se reparte otra vez a quien todavía no lo tiene
        $same = $before !== null && $before->is_enabled && [$before->audience, $before->group_id, $before->give_on] === [$whom['audience'], $whom['group_id'], $whom['give_on']];
        $settings = [...$settings, ...$whom, 'dated_at' => $same ? $before->dated_at : null];
        if ($settings['template_id'] !== null && ! $this->templates->exists($settings['template_id'], $courseId)) {
            throw ValidationException::withMessages(['template_id' => 'Elige una plantilla.']);
        }
        try {
            $settings['pass_percent'] = $settings['needs_pass'] && $passGrade !== null ? round($this->results->floor($courseId, $passGrade), 2) : null;
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['pass_grade' => $e->getMessage()]);
        }
        // Encendido sin decir cuál: el de siempre
        $settings['template_id'] ??= $settings['is_enabled'] ? $this->templates->standard() : null;
        if ($id !== null) {
            abort_if(DB::table('certificate_settings')->where('id', $id)->where('course_id', $courseId)->update($settings) === 0, 404);
        } else {
            $count = DB::table('certificate_settings')->where('course_id', $courseId)->count();
            if ($count >= self::MOST) {
                throw ValidationException::withMessages(['name' => 'Un curso da hasta '.self::MOST.' certificados.']);
            }
            DB::table('certificate_settings')->insert([...$settings, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'position' => $count]);
        }
        if ($settings['is_enabled']) {
            // Quien ya había terminado lo recibe ahora
            IssueCertificates::dispatch((string) $this->context->tenantId(), $courseId);
        }
    }

    /**
     * @param  array{audience: string, group_id: string|null, delivery: string, give_on: string|null}  $whom
     * @param  (stdClass&object{is_enabled: bool, give_on: string|null})|null  $before
     */
    private function check(string $courseId, array $whom, ?stdClass $before): void
    {
        if ($whom['audience'] === 'GROUP' && ! in_array($whom['group_id'], array_column($this->standing->groups($courseId), 'id'), true)) {
            throw ValidationException::withMessages(['group_id' => 'Elige una sección que esté en este curso.']);
        }
        if ($whom['audience'] === 'STAFF' && $whom['delivery'] === 'FINISH') {
            throw ValidationException::withMessages(['delivery' => 'Un docente no termina el curso: elige una fecha o entrégalo a mano.']);
        }
        if ($whom['give_on'] !== null && $whom['give_on'] < $this->issuer->today() && ! ($before?->is_enabled && $before->give_on === $whom['give_on'])) {
            throw ValidationException::withMessages(['give_on' => 'Esa fecha ya pasó. Elige hoy o una que venga.']);
        }
    }

    /**
     * Por qué hoy no le llega a nadie.
     *
     * @param  stdClass&object{is_enabled: bool, audience: string, group_id: string|null, give_on: string|null}  $s
     * @param  list<array{id: string, name: string}>  $groups
     */
    private function problem(stdClass $s, array $groups): ?string
    {
        return match (true) {
            $s->audience === 'GROUP' && ! in_array($s->group_id, array_column($groups, 'id'), true) => 'GROUP',
            ! $s->is_enabled && $s->give_on !== null && $s->give_on < $this->issuer->today() => 'DATE',
            default => null,
        };
    }

    /** Entre dos secciones con el suyo, quien está en las dos recibe el que va antes. */
    public function putFirst(string $courseId, string $id): void
    {
        $this->courses->authorize($courseId);
        $ids = array_column($this->issuer->all($courseId), 'id');
        abort_unless(in_array($id, $ids, true), 404);
        DB::transaction(function () use ($id, $ids): void {
            foreach ([$id, ...array_diff($ids, [$id])] as $position => $one) {
                DB::table('certificate_settings')->where('id', $one)->update(['position' => $position]);
            }
        });
    }

    /**
     * Se lo entrega a esas personas quien lleva el curso, sin esperar a que terminen nada.
     *
     * @param  list<string>  $people
     */
    public function give(string $courseId, string $id, array $people): void
    {
        $this->courses->authorize($courseId);
        $name = DB::table('certificate_settings')->where('id', $id)->where('course_id', $courseId)->value('name') ?? abort(404);
        $given = $this->issuer->hand($courseId, $id, $people);
        if ($given === 0) {
            throw new HttpResponseException(new JsonResponse(['code' => 'NOT_READY', 'message' => 'No se entregó: ya lo tiene, le falta completar sus pagos o no es para esa persona.'], 409));
        }
        $this->audit->note('certificate.given', 'course', $courseId, ['name' => $name, 'count' => $given]);
    }

    /** El primero de los que da el curso. Null: todavía ninguno. */
    public function first(string $courseId): ?string
    {
        $this->courses->authorize($courseId);

        return $this->issuer->all($courseId)[0]->id ?? null;
    }

    /** Solo si nadie lo recibió: los que ya se dieron se quedan con lo que dicen. */
    public function drop(string $courseId, string $id): void
    {
        $this->courses->authorize($courseId);
        if (DB::table('certificates')->where('setting_id', $id)->exists()) {
            throw new HttpResponseException(new JsonResponse(['code' => 'IN_USE', 'message' => 'Ya se entregó. Elige «Este curso no entrega» para que no se dé más.'], 409));
        }
        abort_if(DB::table('certificate_settings')->where('id', $id)->where('course_id', $courseId)->delete() === 0, 404);
    }

    /**
     * Los que dio la institución, del más nuevo al más antiguo.
     *
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int}}
     */
    public function issued(string $text): array
    {
        $query = DB::table('certificates');
        foreach (array_slice(array_filter(explode(' ', $text), fn (string $w): bool => $w !== ''), 0, 6) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $query->where(fn (Builder $w) => $w->whereLike('student_name', $like)->orWhereLike('course_title', $like)->orWhereLike('code', $like));
        }
        $page = $query->orderByDesc('issued_at')->orderByDesc('id')->paginate(20);

        return ['data' => array_values(array_map(fn (stdClass $c): array => [...self::present($c), 'id' => $c->id, 'reason' => $c->revoke_reason], $page->items())),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]];
    }

    /** @return string el curso al que pertenece */
    public function revoke(string $id, string $reason): string
    {
        $certificate = $this->authorized($id);
        $this->context->elevate(fn () => DB::transaction(function () use ($certificate, $reason): void {
            if (DB::table('certificates')->where('id', $certificate->id)->whereNull('revoked_at')->update(['revoked_at' => now(), 'revoked_by' => $this->person->id(), 'revoke_reason' => $reason]) === 0) {
                return;
            }
            DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->person->id(), 'action' => 'certificate.revoked', 'ip_address' => request()->ip(), 'subject_type' => 'certificate', 'subject_id' => $certificate->id,
                'changes_json' => json_encode(['reason' => $reason], JSON_THROW_ON_ERROR)]);
            event(new CertificateRevoked($certificate->student_id, $certificate->course_title, $certificate->code, $reason));
        }));

        return $certificate->course_id;
    }

    /** @return string el curso al que pertenece */
    public function reissue(string $id): string
    {
        $certificate = $this->authorized($id);
        if ($certificate->revoked_at === null || ! $this->issuer->again($certificate->course_id, $certificate->student_id, $certificate->setting_id)) {
            throw new HttpResponseException(new JsonResponse(['code' => 'NOT_READY', 'message' => 'Todavía no se le puede dar otro: tiene uno vigente o le falta algo del curso.'], 409));
        }

        return $certificate->course_id;
    }

    /**
     * Lo que ve cualquiera con el código, sin cuenta. Ni correo, ni código de alumno, ni por qué se anuló.
     *
     * @return array<string, mixed>
     */
    public function verify(string $code): array
    {
        // Quien pregunta no tiene sesión: lee el servidor, y solo este
        $found = $this->context->elevate(fn (): ?stdClass => DB::table('certificates')->where('code', mb_strtoupper($code))->first()) ?? abort(404);
        $slug = (string) DB::table('tenants')->value('slug');

        return [...self::present($found), 'student' => $found->student_name, 'institution' => $found->institution_name, 'hours' => $found->hours, 'heading' => $found->heading, 'body' => $found->body, 'color' => $found->color, 'layout' => $this->context->elevate(fn (): ?array => $this->layouts->open($found->layout_json, $found->code)),
            'signer' => $found->signer_name === null ? null : ['name' => $found->signer_name, 'role' => $found->signer_role],
            'qr' => self::qr(str_replace('{slug}', $slug, config()->string('tenancy.institution_url'))."/certificado/{$found->code}")];
    }

    /** Una foto de la hoja, para quien abre el certificado sin cuenta. */
    public function picture(string $code, string $picture): Response
    {
        return $this->context->elevate(fn (): ?Response => $this->layouts->shows($code, $picture) ? $this->files->openPicture($picture) : null) ?? abort(404);
    }

    private function authorized(string $id): stdClass
    {
        $certificate = DB::table('certificates')->where('id', $id)->first() ?? abort(404);
        $this->courses->authorize($certificate->course_id);

        return $certificate;
    }

    /** @return array<string, mixed> */
    private static function present(stdClass $c): array
    {
        return ['code' => $c->code, 'heading' => $c->heading, 'student' => $c->student_name, 'title' => $c->course_title, 'grade' => $c->grade, 'issued_at' => $c->issued_at, 'expires_at' => $c->expires_at, 'revoked_at' => $c->revoked_at,
            'state' => match (true) {
                $c->revoked_at !== null => 'REVOKED',
                $c->expires_at !== null && Carbon::parse($c->expires_at)->isPast() => 'EXPIRED',
                default => 'VALID',
            }];
    }

    /** Con su borde blanco dentro de la imagen: sobre un fondo oscuro o una foto, el teléfono lo lee igual. */
    private static function qr(string $url): string
    {
        $svg = (new Writer(new ImageRenderer(new RendererStyle(240, 4), new SvgImageBackEnd)))->writeString($url);

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }
}
