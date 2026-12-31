<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\GradedItems;
use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Modules\Questions\Application\Contracts\BankCopies;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Empezar un curso desde otro: se copia todo lo que se armó y nada de lo que hicieron los alumnos. */
final readonly class CopyCourse
{
    /** Lo que es de esa edición y no se repite: su nombre corto, su clave, su publicación, sus inscripciones, ser patrón y salir en la página pública. */
    private const array LEFT_OUT = ['id', 'title', 'short_name', 'status', 'published_version_id', 'created_by', 'created_at', 'draft_changed_at', 'enroll_key', 'publish_at', 'publish_by', 'publish_problem', 'everyone', 'is_template', 'is_public', 'is_featured'];

    public function __construct(private TenantContext $context, private CourseDraft $draft, private CopyItems $copies, private BankCopies $banks, private GradedItems $graded) {}

    /**
     * Las fechas se corren lo mismo que el inicio. Si uno de los dos no tiene inicio, se copian iguales.
     *
     * @param  bool  $teaches  quien lo copia lo dicta; si no, quedan los docentes del original
     * @return string el curso nuevo
     */
    public function __invoke(string $from, string $title, ?string $startsOn, bool $teaches): string
    {
        return DB::transaction(function () use ($from, $title, $startsOn, $teaches): string {
            $row = (array) DB::table('courses')->where('id', $from)->sole();
            $days = $startsOn === null || $row['starts_on'] === null ? 0 : (int) Carbon::parse($row['starts_on'])->diffInDays(Carbon::parse($startsOn));
            $day = fn (?string $value): ?string => $value === null ? null : Carbon::parse($value)->addDays($days)->toDateString();
            $id = (string) Str::uuid7();
            DB::table('courses')->insert([...array_diff_key($row, array_flip(self::LEFT_OUT)), 'id' => $id, 'title' => $title, 'created_by' => $this->context->userId(),
                'starts_on' => $startsOn ?? $row['starts_on'], 'ends_on' => $day($row['ends_on']), 'enroll_from' => $day($row['enroll_from']), 'enroll_until' => $day($row['enroll_until'])]);
            $teachers = $teaches ? [$this->context->userId()] : DB::table('course_teachers')->where('course_id', $from)->pluck('user_id')->all();
            DB::table('course_teachers')->insert(array_map(fn (mixed $user): array => ['tenant_id' => $row['tenant_id'], 'course_id' => $id, 'user_id' => $user], $teachers));

            $map = $this->banks->copy($from, $id);
            $items = $this->content($from, $id, $map, $days);
            $this->graded->copyGrading($from, $id, $items);
            event(new CourseCopied($from, $id, $map['questions'], $map['topics'], $days));
            DB::table('audit_events')->insert(['tenant_id' => $row['tenant_id'], 'actor_user_id' => $this->context->userId(), 'action' => 'course.copied',
                'ip_address' => request()->ip(), 'subject_type' => 'course', 'subject_id' => $id, 'changes_json' => json_encode(['from' => $row['title']], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);

            return $id;
        });
    }

    /**
     * @param  array{questions: array<string, string>, topics: array<string, string>}  $map
     * @return array<string, string> el elemento nuevo de cada uno
     */
    private function content(string $from, string $to, array $map, int $days): array
    {
        $moment = fn (?string $at): ?string => $at === null ? null : Carbon::parse($at)->addDays($days)->utc()->toIso8601String();
        $new = $after = $sets = $sections = [];
        foreach ($this->draft->read($from)['sections'] as $section) {
            $sectionId = $this->draft->addSection($to, $section['title']);
            $section['hidden'] && $this->draft->hideSection($sectionId, true);
            $this->draft->openAs($sectionId, $section['opens_with'], $section['pass_percent']);
            $opens = $moment($section['opens_at']);
            $opens === null || DB::table('course_sections')->where('id', $sectionId)->update(['opens_at' => $opens]);

            $sections[$sectionId] = $section['conditions'];
            foreach ($section['items'] as $item) {
                if ($item['rule']['after'] !== null) {
                    $after[$item['id']] = $item['rule']['after'];
                }
                $new[$item['id']] = $this->copies->copy($item, $to, $sectionId, $map, $days);
                $sets[$new[$item['id']]] = $item['rule']['conditions'];
            }
        }
        $waiting = [];
        foreach ($after as $item => $required) {
            isset($new[$required]) && $waiting[$new[$item]] = $new[$required];
        }
        $this->copies->conditions($waiting);
        $of = fn (string $other): ?string => $new[$other] ?? null;
        $this->copies->access($to, $sets, $of);
        foreach ($sections as $section => $set) {
            $this->copies->sectionAccess($to, $section, $set, $of);
        }

        return $new;
    }
}
