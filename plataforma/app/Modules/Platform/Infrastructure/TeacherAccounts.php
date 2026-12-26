<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Support\Facades\DB;
use stdClass;

/** Hasta dónde llegó cada cuenta de docente. Sale de los datos propios: no se rastrea a nadie. */
final readonly class TeacherAccounts
{
    /** Desde cuántas respuestas de sus alumnos se puede presentar un curso. */
    private const int ENOUGH = 10;

    /** @return list<array{id: string, name: string, created_at: string, last_seen_at: string|null, bank: bool, shared: bool, answers: int, enough: bool, presented: bool, trial: string|null, bought: string|null}> */
    public function all(): array
    {
        return array_values(array_map(fn (stdClass $t): array => [
            'id' => (string) $t->id, 'name' => (string) $t->name, 'created_at' => (string) $t->created_at, 'last_seen_at' => $t->last_seen_at,
            'bank' => (bool) $t->bank, 'shared' => (bool) $t->shared, 'answers' => (int) $t->answers, 'enough' => $t->answers >= self::ENOUGH, 'presented' => (bool) $t->presented,
            // El nombre de la institución que llegó por su presentación
            'trial' => $t->trial, 'bought' => $t->bought,
        ], DB::connection('pgsql_platform')->select("select t.id, t.name, t.created_at,
            (select max(u.last_seen_at) from users u join user_roles x on x.tenant_id = u.tenant_id and x.user_id = u.id join roles r on r.tenant_id = x.tenant_id and r.id = x.role_id
              where u.tenant_id = t.id and r.base_role = 'TEACHER') as last_seen_at,
            exists (select 1 from questions q where q.tenant_id = t.id) as bank,
            exists (select 1 from guest_links l where l.tenant_id = t.id) as shared,
            (select count(*) from submission_items i where i.tenant_id = t.id and i.answered_at is not null)
              + coalesce((select sum((l.summary_json ->> 'answers')::int) from guest_links l where l.tenant_id = t.id and l.forgotten_at is not null), 0) as answers,
            exists (select 1 from teacher_presentations p where p.tenant_id = t.id) as presented,
            (select c.name from platform_leads d join tenants c on c.id = d.client_id where d.from_tenant_id = t.id order by d.created_at limit 1) as trial,
            (select c.name from platform_leads d join tenants c on c.id = d.client_id where d.from_tenant_id = t.id
              and exists (select 1 from tenant_payments y where y.tenant_id = c.id and y.voided_at is null) order by d.created_at limit 1) as bought
            from tenants t where t.kind = 'TEACHER' order by t.created_at desc")));
    }
}
