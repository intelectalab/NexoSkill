<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\Contacts;
use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\QuestionStats;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * El chat de quien enseña, sobre un curso que edita y con lo que su rol le deja ver. Gasta créditos como lo demás que se crea con IA.
 *
 * @phpstan-import-type Turn from ChatTurns
 */
final readonly class StaffChat
{
    private const int LESSONS = 4;

    private const int LESSON_LENGTH = 2500;

    private const int OUTLINE = 80;

    /** Lo que peor va: es lo que toca repasar. */
    private const int TOPICS = 8;

    public function __construct(private TenantContext $context, private CurrentPerson $me, private AiProvider $provider, private Credits $credits, private ChatTurns $turns, private CourseDirectory $courses, private CourseStanding $standing, private CourseResults $results, private QuestionStats $stats, private Tutor $tutor) {}

    /** @return array{open: bool, cost?: int, turns?: list<Turn>} «cost»: créditos por respuesta */
    public function open(string $courseId): array
    {
        $this->courses->authorize($courseId);
        if (! $this->provider->isOpen()) {
            return ['open' => false];
        }

        return ['open' => true, 'cost' => (int) json_decode((string) DB::scalar('select app.ai_tariff()'), true)['QUESTION'], 'turns' => $this->tutor->isTesting($this->me->id()) ? [] : $this->turns->of($this->me->id(), $courseId, true)];
    }

    /** @return Turn */
    public function ask(string $courseId, string $key, string $message): array
    {
        $this->courses->authorize($courseId);
        // Quien enseña también puede estar rindiendo como alumno
        $this->tutor->isTesting($this->me->id()) && Tutor::refuse('EXAM_OPEN', 'Tienes un examen o simulacro abierto. Termínalo y vuelve a preguntar.');
        $title = $this->courses->titles([$courseId])[$courseId] ?? abort(404);
        $clean = Contacts::hide($message);
        $before = $this->turns->remembered($this->me->id(), $courseId, true);
        [$lessons, $outline] = $this->material($courseId, $clean.' '.($before === [] ? '' : $before[array_key_last($before)][0]));
        $group = $this->me->may('reports.view') ? $this->group($courseId) : '';

        $job = $this->credits->reserve($key, 'CHAT', ['QUESTION' => 1], Str::limit("Conversar sobre «{$title}»", 137), $courseId);
        $turn = $this->turns->add($this->me->id(), $courseId, true, $job['id'], $clean);
        $job['is_new'] && dispatch(new AnswerChat((string) $this->context->tenantId(), $job['id'], $courseId, true, TeacherPrompts::chat(), TeacherPrompts::talk($title, $lessons, $outline, $group, $before, $clean)));

        return $turn;
    }

    public function forget(string $courseId): void
    {
        $this->turns->forget($this->me->id(), $courseId, true);
    }

    /**
     * El curso como está en el borrador: quien enseña pregunta también por lo que todavía no muestra.
     *
     * @return array{list<array{title: string, text: string}>, list<string>}
     */
    private function material(string $courseId, string $about): array
    {
        $words = Tutor::roots($about);
        $outline = $found = [];
        $items = DB::table('course_resources')->where('course_id', $courseId)->select(['section_id', 'title', 'position', DB::raw("coalesce(content_json->>'text', '') as text")])
            ->unionAll(DB::table('course_activities')->where('course_id', $courseId)->select(['section_id', 'title', 'position', DB::raw("'' as text")]));
        foreach (DB::query()->fromSub($items, 'i')->join('course_sections as s', 's.id', '=', 'i.section_id')->orderBy('s.position')->orderBy('i.position')->get(['s.title as section', 'i.title', 'i.text']) as $item) {
            $outline[] = "{$item->section}: {$item->title}";
            $score = 3 * count(array_intersect($words, Tutor::roots($item->title))) + count(array_intersect($words, Tutor::roots($item->text)));
            $item->text !== '' && $score > 0 && $found[] = ['title' => $item->title, 'text' => mb_substr($item->text, 0, self::LESSON_LENGTH), 'score' => $score];
        }
        usort($found, fn (array $a, array $b): int => $b['score'] <=> $a['score']);

        return [array_map(fn (array $l): array => ['title' => $l['title'], 'text' => $l['text']], array_slice($found, 0, self::LESSONS)), array_slice($outline, 0, self::OUTLINE)];
    }

    /** Cómo va el grupo, en promedios y conteos. Solo de lo publicado. */
    private function group(string $courseId): string
    {
        if (! isset($this->standing->followed()[$courseId])) {
            return '';
        }
        $all = $this->standing->of($courseId);
        if ($all === []) {
            return 'Todavía no hay alumnos en el curso.';
        }
        $ids = array_column($all, 'student_id');
        $done = count(array_filter($all, fn (array $s): bool => $s['required'] > 0 && $s['finished'] === $s['required']));
        $lines = ['Alumnos: '.count($all).'. Avance promedio: '.(int) round(array_sum(array_column($all, 'percent')) / count($all))."%. Terminaron: $done. No han empezado: ".count(array_filter($all, fn (array $s): bool => $s['percent'] === 0)).'.'];
        $grades = $this->results->summary($courseId, $ids);
        $grades === null || $grades['graded'] === 0 || $lines[] = "Con nota: {$grades['graded']}. Aprueban: {$grades['passing']}. Promedio: {$grades['mean']}. La mitad tiene {$grades['median']} o más. Se aprueba con {$grades['pass']}.";

        $items = array_column(array_filter($this->standing->items([$courseId]), fn (array $i): bool => in_array($i['type'], ['QUIZ', 'ACTIVITY'], true)), 'id');
        $topics = [];
        foreach ($items === [] ? [] : $this->stats->of($items, $ids) as $row) {
            $topics[$row['topic']] = [($topics[$row['topic']][0] ?? 0) + $row['right'] * $row['answers'], ($topics[$row['topic']][1] ?? 0) + $row['answers']];
        }
        $right = array_map(fn (array $t): int => (int) round($t[0] / max(1, $t[1])), array_filter($topics, fn (array $t): bool => $t[1] > 0));
        asort($right);
        $right === [] || $lines[] = 'Aciertos por tema, del que peor va al que mejor: '.implode('; ', array_map(fn (int|string $topic, int $n): string => "$topic, $n%", array_keys(array_slice($right, 0, self::TOPICS, true)), array_slice($right, 0, self::TOPICS))).'.';

        return implode("\n", $lines);
    }
}
