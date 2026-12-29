<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\AuditSentences;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use stdClass;

/** Quién hizo qué, de lo más nuevo a lo más antiguo. Solo se lee: nadie puede cambiarla ni borrarla. */
final readonly class AuditController
{
    public function __construct(private StudentDirectory $people, private CourseDirectory $courses) {}

    public function __invoke(Request $request): JsonResponse
    {
        $request->validate(['group' => ['nullable', Rule::in(array_keys(AuditSentences::GROUPS))], 'q' => ['nullable', 'string', 'max:100'], 'about' => ['nullable', 'string', 'max:100'], 'day' => ['nullable', 'date_format:Y-m-d'], 'page' => ['nullable', 'integer', 'between:1,100000']]);
        $query = DB::table('audit_events as a')->leftJoin('users as u', 'u.id', '=', 'a.actor_user_id');
        if (($group = $request->string('group')->value()) !== '') {
            $query->whereIn('a.action', AuditSentences::actionsOf($group));
        } elseif (! $request->filled('q') && ! $request->filled('about')) {
            // Son tantas que taparían lo demás: salen al elegirlas o al buscar a alguien
            $query->whereNotIn('a.action', AuditSentences::actionsOf('sessions'));
        }
        if (($day = $request->string('day')->value()) !== '') {
            $start = Carbon::parse($day);
            $query->where('a.created_at', '>=', $start)->where('a.created_at', '<', $start->clone()->addDay());
        }
        foreach (array_slice(array_filter(explode(' ', $request->string('q')->squish()->value()), fn (string $w): bool => $w !== ''), 0, 6) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $query->where(fn (Builder $w) => $w->whereLike('u.first_name', $like)->orWhereLike('u.last_name', $like));
        }
        // A quién le pasó: a quien nombra la acción o, si es suya, quien la hizo
        if (($words = array_slice(array_filter(explode(' ', $request->string('about')->squish()->value()), fn (string $w): bool => $w !== ''), 0, 6)) !== []) {
            $people = DB::table('users');
            foreach ($words as $word) {
                $like = '%'.addcslashes($word, '%_\\').'%';
                $people->where(fn (Builder $w) => $w->whereLike('first_name', $like)->orWhereLike('last_name', $like));
            }
            /** @var list<string> $ids */
            $ids = $people->limit(200)->pluck('id')->all();
            $query->where(fn (Builder $w) => $w->where(fn (Builder $x) => $x->where('a.subject_type', 'person')->whereIn('a.subject_id', $ids))->orWhereIn(DB::raw("a.changes_json->>'student'"), $ids));
        }
        $page = $query->orderByDesc('a.created_at')->orderByDesc('a.id')->paginate(30, ['a.id', 'a.action', 'a.actor_user_id', 'a.platform_admin_id', 'a.subject_type', 'a.subject_id', 'a.changes_json', 'a.created_at', 'a.ip_address', 'u.first_name', 'u.last_name']);

        return new JsonResponse([
            'data' => $this->told($page->items()), 'groups' => AuditSentences::GROUPS,
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ]);
    }

    /**
     * @param  array<int, stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function told(array $rows): array
    {
        $people = $courses = $changes = [];
        foreach ($rows as $row) {
            /** @var array<string, mixed> $change */
            $change = $changes[$row->id] = (array) json_decode($row->changes_json, true, flags: JSON_THROW_ON_ERROR);
            $row->subject_type === 'person' && $row->subject_id !== null && $people[] = (string) $row->subject_id;
            $row->subject_type === 'course' && $courses[] = (string) $row->subject_id;
            is_string($change['student'] ?? null) && $people[] = $change['student'];
        }
        $names = array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe(array_values(array_unique($people))));
        $titles = $this->courses->titles(array_values(array_unique($courses)));

        return array_map(function (stdClass $row) use ($names, $titles, $changes): array {
            $values = array_map(strval(...), array_filter($changes[$row->id], is_scalar(...)));
            $values['person'] = $names[$row->subject_id ?? ''] ?? 'una persona';
            $values['course'] = $titles[$row->subject_id ?? ''] ?? 'un curso';
            isset($values['student']) && $values['student'] = $names[$values['student']] ?? 'un alumno';

            // Lo que hace el sistema solo no viene de ningún equipo
            $someone = $row->actor_user_id !== null || $row->action === 'session.failed';

            return [
                'id' => $row->id, 'at' => $row->created_at, 'ip' => $row->ip_address === null || ! $someone ? null : explode('/', (string) $row->ip_address)[0],
                'who' => $row->actor_user_id !== null ? "$row->first_name $row->last_name" : ($row->platform_admin_id !== null ? 'Equipo de NexoSkill' : ($row->action === 'session.failed' ? 'Alguien' : 'El sistema')),
                'what' => AuditSentences::say($row->action, $values),
                'group' => AuditSentences::ALL[$row->action][0] ?? null,
            ];
        }, array_values($rows));
    }
}
