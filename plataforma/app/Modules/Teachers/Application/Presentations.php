<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Questions\Application\Contracts\GroupFigures;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** «Presentar a mi institución»: lo que hizo un docente con sus alumnos, en cifras de grupo y con un enlace secreto. */
final readonly class Presentations
{
    public const int DAYS = 60;

    /** Antes no hay nada que mostrar. */
    public const int LEAST_ANSWERS = 10;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private GroupFigures $figures, private AuditTrail $audit) {}

    /** @return list<array{id: string, title: string, answers: int}> los cursos publicados del docente y cuánto respondieron en cada uno */
    public function ready(): array
    {
        $found = [];
        foreach ($this->courses->taught() as $id => $title) {
            if ($this->courses->published($id) !== null) {
                $found[] = ['id' => $id, 'title' => $title, 'answers' => $this->figures->of($id)['answers']];
            }
        }
        usort($found, fn (array $a, array $b): int => $b['answers'] <=> $a['answers']);

        return $found;
    }

    /** @return array<string, mixed> tal como se verá, antes de compartirla */
    public function draft(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $course = $this->courses->published($courseId);
        if ($course === null) {
            throw ValidationException::withMessages(['course_id' => 'Este curso está oculto. Muéstralo a tus alumnos antes de presentarlo.']);
        }
        $figures = $this->figures->of($courseId);
        if ($figures['answers'] < self::LEAST_ANSWERS) {
            throw ValidationException::withMessages(['course_id' => 'Este curso todavía tiene '.($figures['answers'] === 1 ? '1 respuesta' : "{$figures['answers']} respuestas").'. Podrás presentarlo desde '.self::LEAST_ANSWERS.'.']);
        }

        return [
            'teacher' => trim((string) DB::table('users')->where('id', $this->context->userId())->selectRaw("first_name || ' ' || last_name as name")->value('name')),
            'course' => (string) ($course['course']['title'] ?? ''),
            'activities' => array_sum(array_map(fn (array $s): int => count($s['items'] ?? []), $course['sections'] ?? [])),
            'figures' => $figures,
            'samples' => $this->figures->samples($courseId, 3),
        ];
    }

    /** @return array<string, mixed> */
    public function create(string $courseId, string $institution, ?string $message): array
    {
        $summary = $this->draft($courseId);
        $id = (string) Str::uuid7();
        $token = Str::lower(Str::random(32));
        DB::table('teacher_presentations')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'token_hash' => self::hash($token), 'token_enc' => Crypt::encryptString($token),
            'institution' => $institution, 'message' => $message, 'summary_json' => json_encode($summary, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'created_by' => $this->context->userId(),
            'expires_at' => now()->addDays(self::DAYS), 'created_at' => now()]);
        $this->audit->note('presentation.opened', 'course', $courseId, ['institution' => $institution]);

        return self::shown(DB::table('teacher_presentations')->where('id', $id)->sole());
    }

    public function count(): int
    {
        return DB::table('teacher_presentations')->count();
    }

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        return array_values(DB::table('teacher_presentations')->orderByDesc('created_at')->limit(50)->get()->map(self::shown(...))->all());
    }

    public function revoke(string $id): void
    {
        $row = DB::table('teacher_presentations')->where('id', $id)->first(['course_id', 'institution']) ?? abort(404);
        if (DB::table('teacher_presentations')->where('id', $id)->whereNull('revoked_at')->update(['revoked_at' => now()]) === 1) {
            $this->audit->note('presentation.closed', 'course', $row->course_id, ['institution' => $row->institution]);
        }
    }

    /** Quien tiene el enlace. Se guarda solo la primera vez que alguien la abrió, no quién. */
    public function open(string $token): ?stdClass
    {
        return $this->context->elevate(function () use ($token): ?stdClass {
            /** @var stdClass|null $row */
            $row = DB::table('teacher_presentations')->where('token_hash', self::hash($token))->where('expires_at', '>', now())->whereNull('revoked_at')->first();
            $row === null || $row->opened_at !== null || DB::table('teacher_presentations')->where('id', $row->id)->update(['opened_at' => now()]);

            return $row;
        });
    }

    public function asked(string $id): void
    {
        $this->context->elevate(fn () => DB::table('teacher_presentations')->where('id', $id)->whereNull('asked_at')->update(['asked_at' => now()]));
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $p): array
    {
        $open = $p->revoked_at === null && Carbon::parse($p->expires_at)->isFuture();
        $summary = json_decode($p->summary_json, true, flags: JSON_THROW_ON_ERROR);
        $at = fn (?string $when): ?string => $when === null ? null : Carbon::parse($when)->toIso8601String();

        return [
            'id' => $p->id, 'institution' => $p->institution, 'message' => $p->message, 'course' => $summary['course'], 'open' => $open, 'revoked' => $p->revoked_at !== null,
            'url' => $open ? str_replace('{slug}', (string) DB::table('tenants')->value('slug'), config()->string('tenancy.institution_url')).'/presentacion#'.Crypt::decryptString($p->token_enc) : null,
            'expires_at' => $at($p->expires_at), 'opened_at' => $at($p->opened_at), 'asked_at' => $at($p->asked_at), 'created_at' => $at($p->created_at),
        ];
    }

    private static function hash(string $token): string
    {
        return hash('sha256', "presentation|$token");
    }
}
