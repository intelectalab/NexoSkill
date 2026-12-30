<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\CreditProblem;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Practice\Application\Contracts\OwnPractice;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * La ayuda con IA para el alumno. La enciende la administración y la paga la institución, con un máximo por alumno. No da
 * respuestas, solo habla de lo que está en su curso, y no existe entre niños pequeños ni mientras rinde un examen.
 */
final readonly class Tutor
{
    public const array TOO_YOUNG = ['KINDER', 'PRIMARY'];

    /** Ayudas al mes por alumno, si nadie eligió otra cosa. Igual que en la base. */
    public const int MOST = 20;

    /** Un colegio puede tener primaria sin decirlo en sus cursos: con la fecha de nacimiento basta. */
    private const int YOUNGEST = 12;

    private const int LESSONS = 3;

    private const int LESSON_LENGTH = 2500;

    private const int OUTLINE = 60;

    private const int ERRORS = 15;

    public function __construct(private TenantContext $context, private AiProvider $provider, private Credits $credits, private OwnPractice $practice, private CourseDirectory $courses, private CourseItems $items, private StudentDirectory $people) {}

    /** @return array{open: bool, exam?: bool, left?: int, limit?: int} `exam`: ahora no, porque está rindiendo uno */
    public function state(string $studentId): array
    {
        $settings = $this->settings($studentId);
        if ($settings === null) {
            return ['open' => false];
        }
        $used = $this->context->elevate(fn (): int => DB::table('ai_jobs')->where('user_id', $studentId)->where('purpose', 'TUTOR')->where(DB::raw('coalesce(charged, reserved)'), '>', 0)
            ->whereRaw("created_at >= date_trunc('month', now() at time zone 'America/Lima') at time zone 'America/Lima'")->count());

        return ['open' => true, 'exam' => $this->isTesting($studentId), 'left' => max(0, $settings->student_limit - $used), 'limit' => $settings->student_limit];
    }

    /** «Explícamelo de otra forma», sobre una pregunta que falló al practicar. */
    public function explain(string $studentId, string $key, string $questionItemId): string
    {
        $this->demand($studentId);
        $question = $this->practice->failed($studentId, $questionItemId) ?? self::refuse('NOT_CLOSED', 'Esto se puede pedir cuando fallas una pregunta y ya está cerrada.');

        // Lo único que escribió él
        $question['response'] = $this->withoutPerson($studentId, $question['response']);

        return $this->send($studentId, $key, 'Ayuda a un alumno: explicar una pregunta', TutorPrompts::explain(), TutorPrompts::question($question));
    }

    /** «¿Por dónde empiezo?» */
    public function start(string $studentId, string $key, string $topicId): string
    {
        $this->demand($studentId);
        $topic = $this->practice->topic($studentId, $topicId) ?? abort(404);
        [$lessons, $outline] = $topic['course_id'] === null ? [[], []] : $this->material($studentId, $topic['course_id'], "{$topic['title']} {$topic['unit']}");

        return $this->send($studentId, $key, 'Ayuda a un alumno: por dónde empezar', TutorPrompts::start(), TutorPrompts::topic($topic, $lessons, $outline), $topic['course_id']);
    }

    /** «Resumen de lo que llevo flojo» */
    public function weak(string $studentId, string $key, ?string $courseId): string
    {
        $this->demand($studentId);
        $list = $this->practice->weak($studentId, $courseId, self::ERRORS);
        $list === [] && self::refuse('NOTHING_WEAK', 'Ahora no tienes errores por repasar.');

        return $this->send($studentId, $key, 'Ayuda a un alumno: resumen de lo que falla', TutorPrompts::weak(), TutorPrompts::errors($list), $courseId);
    }

    /** @return array{id: string, done: bool, problem: string|null, text: string|null} */
    public function answer(string $studentId, string $jobId): array
    {
        // Lo que pidió antes de entrar al examen tampoco se lee durante el examen
        $this->demand($studentId);
        $job = $this->context->elevate(fn (): ?object => DB::table('ai_jobs')->where('id', $jobId)->where('user_id', $studentId)->where('purpose', 'TUTOR')->first(['id', 'status', 'problem', 'result_json'])) ?? abort(404);
        $result = is_string($job->result_json) ? json_decode($job->result_json, true) : null;

        return ['id' => (string) $job->id, 'done' => $job->status === 'SETTLED', 'problem' => $job->problem, 'text' => $result['text'] ?? null];
    }

    private function send(string $studentId, string $key, string $description, string $system, string $text, ?string $courseId = null): string
    {
        try {
            // Vale lo mismo que escribir una pregunta
            $job = $this->credits->reserve($key, 'TUTOR', ['QUESTION' => 1], $description, $courseId);
        } catch (CreditProblem $e) {
            // Del saldo de su institución no se le habla
            throw $e->reason === 'AI_STUDENT_LIMIT' ? $e : CreditProblem::resting();
        }
        $job['is_new'] && dispatch(new HelpStudent((string) $this->context->tenantId(), $job['id'], $system, $text));

        return $job['id'];
    }

    private function demand(string $studentId): void
    {
        $this->settings($studentId) === null && abort(404);
        $this->isTesting($studentId) && self::refuse('EXAM_OPEN', 'Tienes un examen o simulacro abierto. Termínalo y vuelve a pedir ayuda.');
    }

    /** @return object{student_limit: int}|null nulo: para esta persona no existe */
    private function settings(string $studentId): ?object
    {
        if (! $this->provider->isOpen()) {
            return null;
        }

        return $this->context->elevate(function () use ($studentId): ?object {
            $level = DB::table('tenant_settings')->value('level');
            /** @var object{student_on: bool, student_limit: int}|null $settings */
            $settings = DB::table('ai_credit_settings')->first(['student_on', 'student_limit']);
            if ($settings === null || ! $settings->student_on || in_array($level, self::TOO_YOUNG, true)
                || ($this->people->age($studentId) ?? self::YOUNGEST) < self::YOUNGEST
                // En un colegio, quien lleva un curso de niños pequeños es un niño pequeño
                || DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->where('e.student_id', $studentId)->where('e.status', 'ACTIVE')->whereIn('c.level', self::TOO_YOUNG)->exists()
                // Quien entra con un apodo no es alumno de la institución: por un enlace pueden entrar cientos
                || DB::table('guests')->where('user_id', $studentId)->exists()) {
                return null;
            }

            return $settings;
        });
    }

    private function isTesting(string $studentId): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('submissions')->where('user_id', $studentId)->whereIn('mode', ['QUIZ', 'EXAM', 'MOCK'])->whereIn('status', ['IN_PROGRESS', 'GRACE'])
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhereRaw('greatest(expires_at, grace_until) > now()'))->exists());
    }

    /**
     * Del curso, lo que ese alumno ya puede leer sobre el tema, y los nombres de sus lecciones.
     *
     * @return array{list<array{title: string, text: string}>, list<string>}
     */
    private function material(string $studentId, string $courseId, string $about): array
    {
        $words = self::roots($about);
        $outline = $found = [];
        foreach ($this->courses->published($courseId)['sections'] ?? [] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['hidden'] ?? false) {
                    continue;
                }
                $outline[] = "{$section['title']}: {$item['title']}";
                $text = is_string($item['content']['text'] ?? null) ? $item['content']['text'] : '';
                // Vale más que lo diga el nombre que una mención de paso
                $score = 3 * count(array_intersect($words, self::roots($item['title']))) + count(array_intersect($words, self::roots($text)));
                $text !== '' && $score > 0 && $found[] = ['id' => $item['id'], 'title' => $item['title'], 'text' => mb_substr($text, 0, self::LESSON_LENGTH), 'score' => $score];
            }
        }
        usort($found, fn (array $a, array $b): int => $b['score'] <=> $a['score']);
        $lessons = [];
        foreach (array_slice($found, 0, self::LESSONS * 2) as $lesson) {
            if (count($lessons) < self::LESSONS && $this->items->lockOf($studentId, $courseId, $lesson['id']) === null) {
                $lessons[] = ['title' => $lesson['title'], 'text' => $lesson['text']];
            }
        }

        return [$lessons, array_slice($outline, 0, self::OUTLINE)];
    }

    /** @return list<string> sus palabras largas, sin tildes ni terminación */
    private static function roots(string $text): array
    {
        preg_match_all('/[a-z]{4,}/', strtolower(Str::ascii($text)), $m);

        return array_values(array_unique(array_map(fn (string $w): string => substr($w, 0, 6), $m[0])));
    }

    /** Lo que escribió puede traer su nombre o su correo: al proveedor no llega ninguno. */
    private function withoutPerson(string $studentId, mixed $response): mixed
    {
        $who = $this->context->elevate(fn (): ?array => $this->people->describe([$studentId])[$studentId] ?? null) ?? [];
        $own = [$who['email'] ?? '', $who['code'] ?? '', trim(($who['first_name'] ?? '').' '.($who['last_name'] ?? '')), ...preg_split('/\s+/', ($who['first_name'] ?? '').' '.($who['last_name'] ?? '')) ?: []];
        $own = array_filter(array_unique(array_map(strval(...), $own)), fn (string $w): bool => mb_strlen($w) > 2);
        usort($own, fn (string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));
        $marks = ['/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/u', ...array_map(fn (string $w): string => '/(?<![\p{L}\p{N}])'.preg_quote($w, '/').'(?![\p{L}\p{N}])/iu', $own)];
        if (is_string($response)) {
            return (string) preg_replace($marks, '[…]', $response);
        }
        if (is_array($response)) {
            array_walk_recursive($response, function (mixed &$v) use ($marks): void {
                $v = is_string($v) ? (string) preg_replace($marks, '[…]', $v) : $v;
            });
        }

        return $response;
    }

    private static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
