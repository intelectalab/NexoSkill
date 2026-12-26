<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\OutsideStudents;
use App\Modules\Lti\Application\Contracts\MoodleDoor;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Quien llega desde un curso de Moodle a una actividad: se le abre su sitio y se anota adónde va su nota.
 *
 * @phpstan-import-type Claims from Launch
 */
final readonly class Arrivals implements MoodleDoor
{
    private const string NOT_READY = 'Esta actividad todavía no se eligió o ya no está. Avisa a tu docente.';

    public function __construct(private TenantContext $context, private Launch $launch, private OutsideStudents $students, private CourseSeats $seats, private CourseDirectory $courses, private Plan $plan) {}

    /**
     * ¿Enseña en ese curso de Moodle?
     *
     * @param  Claims  $claims
     */
    public static function teaches(array $claims): bool
    {
        $roles = $claims[Launch::CLAIM.'roles'] ?? [];

        return is_array($roles) && array_filter($roles, fn (mixed $r): bool => is_string($r) && preg_match('~(membership#(Instructor|ContentDeveloper|Administrator)|membership/Instructor#\w+|(system|institution)/person#Administrator)$~', $r) === 1) !== []
            && ! in_array('http://purl.imsglobal.org/vocab/lis/v2/membership#Learner', $roles, true);
    }

    /**
     * La actividad a la que apunta.
     *
     * @param  Claims  $claims
     * @return stdClass&object{id: string, course_id: string, item_id: string}
     *
     * @throws Refused
     */
    public function link(stdClass $platform, array $claims): stdClass
    {
        $custom = $claims[Launch::CLAIM.'custom'] ?? null;
        $id = is_array($custom) ? $custom['actividad'] ?? null : null;

        /** @var stdClass&object{id: string, course_id: string, item_id: string} */
        return (is_string($id) && Str::isUuid($id) ? $this->context->elevate(fn (): ?object => DB::table('lti_links')->where('id', $id)->where('platform_id', $platform->id)->first(['id', 'course_id', 'item_id'])) : null)
            ?? throw new Refused(self::NOT_READY);
    }

    /**
     * @param  Claims  $claims
     * @return string un código para abrir la sesión: sirve una vez y dos minutos
     *
     * @throws Refused
     */
    public function student(stdClass $platform, array $claims): string
    {
        $link = $this->link($platform, $claims);
        $subject = is_string($claims['sub'] ?? null) ? $claims['sub'] : '';
        $placement = $claims[Launch::CLAIM.'resource_link'] ?? null;
        $placement = is_array($placement) && is_scalar($placement['id'] ?? null) ? (string) $placement['id'] : '';
        if ($subject === '' || strlen($subject) > 255 || $placement === '' || strlen($placement) > 255) {
            throw new Refused('Tu Moodle no dijo quién eres. Ingresa a Moodle con tu cuenta, no como invitado, y vuelve a abrirlo.');
        }

        $person = $this->context->elevate(fn (): string => DB::transaction(function () use ($platform, $link, $claims, $subject, $placement): string {
            $person = $this->personOf($platform, $subject);
            $this->enter($link->course_id, $person);
            $tenant = $this->context->tenantId();
            $grades = $claims['https://purl.imsglobal.org/spec/lti-ags/claim/endpoint'] ?? null;
            $lineitem = is_array($grades) && is_string($grades['lineitem'] ?? null) && strlen($grades['lineitem']) <= 1000 && in_array(Platforms::SCORE, (array) ($grades['scope'] ?? []), true) ? $grades['lineitem'] : null;
            DB::table('lti_seats')->upsert(['tenant_id' => $tenant, 'link_id' => $link->id, 'user_id' => $person, 'placement' => $placement, 'lineitem_url' => $lineitem], ['tenant_id', 'link_id', 'user_id', 'placement'], ['lineitem_url']);

            return $person;
        }));
        $code = Str::random(48);
        Cache::put($this->launch->key('pass', $code), ['person' => $person, 'platform' => $platform->id, 'path' => "/cursos/{$link->course_id}/{$link->item_id}"], now()->addMinutes(2));

        return $code;
    }

    public function redeem(string $code): ?array
    {
        /** @var array{person: string, platform: string, path: string}|null */
        return Cache::pull($this->launch->key('pass', $code));
    }

    public function isOpen(string $platform): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('lti_platforms')->where('id', $platform)->where('status', 'ACTIVE')->exists());
    }

    private function personOf(stdClass $platform, string $subject): string
    {
        // Dos pestañas a la vez no crean dos personas
        DB::select('select pg_advisory_xact_lock(hashtextextended(?, 0))', ["lti|{$platform->id}|$subject"]);
        $known = DB::table('lti_people')->where('platform_id', $platform->id)->where('subject', $subject)->value('user_id');
        if (is_string($known)) {
            return $known;
        }
        if (! $this->plan->fits('STUDENTS')) {
            throw new Refused('La institución llegó al límite de alumnos de su plan. Avisa a tu docente: tu lugar en Moodle no cambia.');
        }
        $person = $this->students->add('Participante', 'M-'.strtoupper(substr(hash('sha256', "{$platform->id}|$subject"), 0, 6)));
        DB::table('lti_people')->insert(['tenant_id' => $this->context->tenantId(), 'platform_id' => $platform->id, 'subject' => $subject, 'user_id' => $person]);

        return $person;
    }

    private function enter(string $courseId, string $person): void
    {
        if (isset($this->courses->attended($person)[$courseId])) {
            return;
        }
        $problem = $this->seats->closed([$courseId])[$courseId] ?? null;
        if ($problem !== null) {
            throw new Refused("$problem Avisa a tu docente.");
        }
        $this->seats->enroll($courseId, [$person], 'moodle');
    }
}
