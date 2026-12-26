<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Scorm\Domain\Tracking;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Abrir un paquete, guardar lo que va haciendo y retomarlo donde quedó. */
final readonly class Player
{
    public function __construct(private TenantContext $context, private CourseItems $items, private CourseProgress $progress, private StudentDirectory $people) {}

    /** @return array<string, mixed> lo que ve antes de abrirlo */
    public function show(string $student, string $course, string $item): array
    {
        $open = $this->items->open($student, $course, $item, 'SCORM');
        $attempts = $this->attempts($student, $item);
        $last = $attempts->last();
        $grades = array_values(array_filter($attempts->map(self::grade(...))->all(), fn (?float $g): bool => $g !== null));

        return [
            'text' => $open['content']['text'], 'attempts_max' => $open['content']['attempts'], 'attempts_left' => $this->left($student, $course, $open['content'], $attempts),
            'policy' => $open['content']['policy'], 'closed' => $open['closed'],
            'state' => match (true) {
                $last === null => 'NEW',
                self::isFinal($last) => 'OVER',
                default => 'STARTED',
            },
            'attempts' => $attempts->map(fn (stdClass $a): array => ['number' => $a->number, 'status' => $a->status, 'percent' => self::grade($a), 'seconds' => $a->seconds + Tracking::seconds(self::cmi($a), $a->version), 'at' => $a->started_at])->values()->all(),
            'percent' => $open['content']['policy'] === 'NONE' || $grades === [] ? null : ($open['content']['policy'] === 'LAST' ? end($grades) : max($grades)),
        ];
    }

    /**
     * @param  string  $origin  desde dónde lo abre
     * @param  bool  $again  otro intento, si ya terminó
     * @return array<string, mixed>
     */
    public function open(string $student, string $course, string $item, string $origin, bool $again): array
    {
        $open = $this->items->open($student, $course, $item, 'SCORM');

        return $this->context->elevate(fn (): array => DB::transaction(function () use ($student, $course, $item, $origin, $again, $open): array {
            // Dos pestañas a la vez no crean dos intentos
            DB::table('enrollments')->where('id', $open['enrollment_id'])->lockForUpdate()->value('id');
            $attempts = $this->attempts($student, $item);
            $last = $attempts->last();
            $final = $last !== null && self::isFinal($last);
            if ($last === null || ($final && $again)) {
                if ($open['closed']) {
                    self::refuse('ITEM_CLOSED', 'Ya cerró: no se puede empezar.');
                }
                if ($last !== null && $this->left($student, $course, $open['content'], $attempts) === 0) {
                    self::refuse('NO_ATTEMPTS', 'Ya usaste todos tus intentos.');
                }
                $id = (string) Str::uuid7();
                DB::table('scorm_attempts')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'course_id' => $course, 'activity_id' => $item, 'package_id' => $open['content']['package_id'],
                    'student_id' => $student, 'number' => ($last->number ?? 0) + 1]);

                return $this->launch(DB::table('scorm_packages')->where('id', $open['content']['package_id'])->sole(), $student, $origin, 'normal', $id, [], 0);
            }

            $cmi = self::cmi($last);
            $package = DB::table('scorm_packages')->where('id', $last->package_id)->sole();
            if ($final || $open['closed']) {
                $final && DB::table('scorm_attempts')->where('id', $last->id)->whereNull('sealed_at')->update(['sealed_at' => now()]);

                return $this->launch($package, $student, $origin, 'review', null, $cmi, $last->seconds + Tracking::seconds($cmi, $package->version));
            }
            // El tiempo de la vez anterior se suma y la cuenta de esta empieza en cero
            $seconds = $last->seconds + Tracking::seconds($cmi, $package->version);
            unset($cmi['cmi.core.session_time'], $cmi['cmi.session_time']);
            DB::table('scorm_attempts')->where('id', $last->id)->update(['seconds' => $seconds, 'cmi_json' => self::json($cmi), 'seen_at' => now()]);

            return $this->launch($package, $student, $origin, 'normal', $last->id, $cmi, $seconds);
        }));
    }

    /**
     * Para que el docente lo recorra. Nada de lo que haga se guarda.
     *
     * @return array<string, mixed>
     */
    public function preview(string $person, string $course, string $package, string $origin): array
    {
        $row = DB::table('scorm_packages')->where('id', $package)->where('course_id', $course)->first() ?? abort(404);
        abort_if($row->status !== 'READY', 409, 'El paquete todavía no está listo.');

        return $this->launch($row, $person, $origin, 'browse', null, [], 0);
    }

    /**
     * @param  array<array-key, mixed>  $data  lo que cambió desde la vez anterior
     * @return array{status: string, done: bool}
     */
    public function commit(string $student, string $course, string $item, string $attempt, array $data, bool $ended): array
    {
        if ($this->items->open($student, $course, $item, 'SCORM')['closed']) {
            self::refuse('ITEM_CLOSED', 'Ya cerró: lo que hagas desde ahora no se guarda.');
        }
        [$status, $news] = $this->context->elevate(fn (): array => DB::transaction(function () use ($student, $item, $attempt, $data, $ended): array {
            $row = DB::table('scorm_attempts')->where('id', $attempt)->where('student_id', $student)->where('activity_id', $item)->lockForUpdate()->first() ?? abort(404);
            if ($row->sealed_at !== null) {
                self::refuse('ATTEMPT_OVER', 'Este intento ya terminó.');
            }
            $cmi = Tracking::merge(self::cmi($row), $data) ?? self::refuse('TOO_BIG', 'El paquete quiere guardar más de lo que se admite. Avisa a tu docente.');
            $package = DB::table('scorm_packages')->where('id', $row->package_id)->sole(['version', 'mastery_percent']);
            $now = Tracking::outcome($cmi, $package->version, $package->mastery_percent === null ? null : (float) $package->mastery_percent, $ended);
            // Lo terminado no vuelve atrás porque lo abra de nuevo
            $status = Tracking::isOver($row->status) && ! Tracking::isOver($now['status']) ? $row->status : $now['status'];
            $percent = $now['percent'] ?? ($row->score_percent === null ? null : (float) $row->score_percent);
            DB::table('scorm_attempts')->where('id', $row->id)->update(['cmi_json' => self::json($cmi), 'status' => $status, 'score_percent' => $percent, 'seen_at' => now(),
                'completed_at' => Tracking::isOver($status) ? $row->completed_at ?? now() : null]);

            return [$status, $status !== $row->status || $percent !== ($row->score_percent === null ? null : (float) $row->score_percent)];
        }));
        if ($news && Tracking::isOver($status)) {
            $this->progress->complete($student, $course, $item);
        }

        return ['status' => $status, 'done' => Tracking::isOver($status)];
    }

    /**
     * @param  array<string, string>  $cmi
     * @return array{attempt: string|null, src: string, entry: string, data: array<string, string>}
     */
    private function launch(stdClass $package, string $person, string $origin, string $mode, ?string $attempt, array $cmi, int $seconds): array
    {
        $who = $this->people->describe([$person])[$person] ?? ['first_name' => '', 'last_name' => ''];
        $old = $package->version === '1.2';
        $core = $old ? 'cmi.core.' : 'cmi.';
        $credit = $mode === 'normal' ? 'credit' : 'no-credit';
        $mastery = $package->mastery_percent;

        return [
            'attempt' => $attempt,
            'src' => config()->string('tenancy.content_url').'/contenido/'.Permit::give((string) $this->context->tenantId(), $package->directory, $origin).'/',
            'entry' => $package->entry,
            'data' => [
                ...($old ? ['cmi.core.lesson_status' => 'not attempted'] : ['cmi.completion_status' => 'unknown', 'cmi.success_status' => 'unknown']),
                ...$cmi,
                $core.($old ? 'student_id' : 'learner_id') => $person,
                $core.($old ? 'student_name' : 'learner_name') => trim("{$who['last_name']}, {$who['first_name']}", ', '),
                "{$core}credit" => $credit,
                $core.($old ? 'lesson_mode' : 'mode') => $mode,
                "{$core}entry" => $cmi === [] ? 'ab-initio' : 'resume',
                "{$core}total_time" => Tracking::time($seconds, $package->version),
                'cmi.launch_data' => (string) $package->launch_data,
                ...($mastery === null ? [] : [$old ? 'cmi.student_data.mastery_score' : 'cmi.scaled_passing_score' => (string) ($old ? (float) $mastery : (float) $mastery / 100)]),
            ],
        ];
    }

    /** @return Collection<int, stdClass> del primero al último */
    private function attempts(string $student, string $item): Collection
    {
        return $this->context->elevate(fn (): Collection => DB::table('scorm_attempts as a')->join('scorm_packages as p', 'p.id', '=', 'a.package_id')
            ->where('a.student_id', $student)->where('a.activity_id', $item)->orderBy('a.number')->get(['a.*', 'p.version']));
    }

    /**
     * @param  array<string, mixed>  $content
     * @param  Collection<int, stdClass>  $attempts
     */
    private function left(string $student, string $course, array $content, Collection $attempts): ?int
    {
        if ($content['attempts'] === null) {
            return null;
        }
        // Si le reiniciaron el curso, cuentan los de después
        $from = $attempts->isEmpty() ? null : $this->progress->attemptsFrom($student, $course);

        return max(0, $content['attempts'] - $attempts->filter(fn (stdClass $a): bool => $from === null || $a->started_at >= $from)->count());
    }

    /** Lo completó sin puntaje: puede ser que le falte el examen del final, así que se retoma. */
    private static function isFinal(stdClass $attempt): bool
    {
        return Tracking::isOver($attempt->status) && ($attempt->status !== 'COMPLETED' || $attempt->score_percent !== null);
    }

    private static function grade(stdClass $attempt): ?float
    {
        return Tracking::grade($attempt->status, $attempt->score_percent === null ? null : (float) $attempt->score_percent);
    }

    /** @return array<string, string> */
    private static function cmi(stdClass $attempt): array
    {
        /** @var array<string, string> */
        return (array) json_decode($attempt->cmi_json, true, flags: JSON_THROW_ON_ERROR);
    }

    /** @param array<string, string> $cmi */
    private static function json(array $cmi): string
    {
        return json_encode((object) $cmi, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }

    private static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
