<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\Phrases;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** «Límites de la IA»: lo que cada institución decide para la IA de sus alumnos, y los avisos de riesgo. */
final readonly class Limits
{
    private const int SHOWN = 100;

    public function __construct(private TenantContext $context, private CurrentPerson $me, private StudentDirectory $people, private CourseCategories $categories, private AuditTrail $audit) {}

    /** @return array<string, mixed> */
    public function show(): array
    {
        $settings = DB::table('ai_guard_settings')->first();
        $names = $this->names([...$this->people->withRole('COORDINATOR'), ...$this->people->withRole('TEACHER')]);
        asort($names);

        return [
            'chat_on' => (bool) ($settings->chat_on ?? false),
            'student_rules' => (string) ($settings->student_rules ?? ''),
            'lists' => DB::table('ai_word_lists')->orderByRaw('course_id is not null or category_id is not null')->orderBy('id')->get(['course_id', 'category_id', 'words_json'])
                ->map(fn (stdClass $l): array => ['course_id' => $l->course_id, 'category_id' => $l->category_id, 'words' => json_decode($l->words_json, true)])->all(),
            'risk' => json_decode((string) ($settings->risk_json ?? 'null'), true) ?? Phrases::RISK,
            'support' => (string) ($settings->support_message ?? StudentGuard::SUPPORT),
            'alert_to' => array_values(array_intersect(StudentGuard::ids($settings->alert_to ?? null), array_keys($names))),
            'staff' => array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name], array_map(strval(...), array_keys($names)), array_values($names)),
            'courses' => DB::table('courses')->orderBy('title')->get(['id', 'title'])->all(),
            'categories' => array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['path']], $this->categories->all()),
        ];
    }

    /** Encender el chat no obliga a pasar por la pantalla de los límites. */
    public function chat(bool $isOn): void
    {
        $this->write(['chat_on' => $isOn]);
    }

    /**
     * Quien llama ya comprobó que hay al menos una frase de riesgo y un mensaje: sin ellos no habría a quién avisar ni qué decir.
     *
     * @param  list<array{course_id: string|null, category_id: string|null, words: list<string>}>  $lists
     * @param  list<string>  $risk
     * @param  list<string>  $alertTo
     */
    public function save(string $rules, array $lists, array $risk, string $support, array $alertTo): void
    {
        DB::transaction(function () use ($rules, $lists, $risk, $support, $alertTo): void {
            DB::table('ai_word_lists')->delete();
            $lists === [] || DB::table('ai_word_lists')->insert(array_map(fn (array $l): array => [
                'tenant_id' => $this->context->tenantId(), 'course_id' => $l['course_id'], 'category_id' => $l['category_id'], 'words_json' => json_encode($l['words'], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            ], $lists));
            $staff = [...$this->people->only($alertTo, 'COORDINATOR'), ...$this->people->only($alertTo, 'TEACHER')];
            $this->write(['student_rules' => $rules, 'alert_to' => '{'.implode(',', array_unique($staff)).'}',
                // Lo que no se cambió sigue siendo lo de siempre
                'risk_json' => $risk === Phrases::RISK ? null : json_encode($risk, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'support_message' => $support === StudentGuard::SUPPORT ? null : $support]);
        });
    }

    /**
     * Los avisos de riesgo: quien administra la institución ve todos; los demás, los que le llegaron.
     *
     * @return list<array{id: string, student: string, course: string|null, at: string, told: list<string>}>
     */
    public function alerts(): array
    {
        $sees = $this->me->isAdministrator() && $this->me->may('institution.manage');
        $rows = $this->context->elevate(fn (): array => DB::table('ai_risk_alerts as a')->leftJoin('courses as c', 'c.id', '=', 'a.course_id')->when(! $sees, fn ($q) => $q->whereRaw('? = any (a.told)', [$this->me->id()]))
            ->orderByDesc('a.created_at')->limit(self::SHOWN)->get(['a.id', 'a.user_id', 'a.told', 'a.created_at', 'c.title'])->all());
        $told = array_map(fn (stdClass $r): array => StudentGuard::ids($r->told), $rows);
        $names = $this->names(array_values(array_unique([...array_column($rows, 'user_id'), ...array_merge([], ...$told)])));

        return array_map(fn (stdClass $r, array $to): array => ['id' => $r->id, 'student' => $names[$r->user_id] ?? 'Cuenta retirada', 'course' => $r->title, 'at' => (string) $r->created_at,
            'told' => array_values(array_intersect_key($names, array_flip($to)))], $rows, $told);
    }

    /** Cuántos avisos de riesgo le tocan a quien mira. */
    public function countAlerts(): int
    {
        $sees = $this->me->isAdministrator() && $this->me->may('institution.manage');

        return $this->context->elevate(fn (): int => DB::table('ai_risk_alerts as a')->when(! $sees, fn ($q) => $q->whereRaw('? = any (a.told)', [$this->me->id()]))->count());
    }

    /** @param non-empty-array<string, mixed> $values */
    private function write(array $values): void
    {
        DB::table('ai_guard_settings')->upsert([['tenant_id' => $this->context->tenantId(), ...$values]], ['tenant_id'], array_keys($values));
        $this->audit->note('institution.ai_limits_changed', 'institution', $this->context->tenantId());
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    private function names(array $ids): array
    {
        return array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $this->context->elevate(fn (): array => $this->people->describe($ids)));
    }
}
