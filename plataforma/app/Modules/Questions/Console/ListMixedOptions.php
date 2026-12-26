<?php

declare(strict_types=1);

namespace App\Modules\Questions\Console;

use App\Modules\Questions\Domain\OptionOrder;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Para correr una vez al desplegar: las preguntas que ya existían con «Todas las anteriores» o parecidas y se siguen
 * mezclando. No cambia nada: cada docente marca «Mantener al final» en la suya.
 */
final class ListMixedOptions extends Command
{
    protected $signature = 'preguntas:al-final';

    protected $description = 'Lista las preguntas donde «Todas las anteriores» todavía se mezcla';

    public function handle(TenantContext $context): int
    {
        $total = 0;
        foreach (DB::select('select id from app.active_tenants() as id') as $tenant) {
            $total += $context->runForTenant($tenant->id, fn (): int => $context->elevate($this->list(...)));
        }
        $this->info($total === 0 ? 'Ninguna.' : "$total por revisar.");

        return self::SUCCESS;
    }

    private function list(): int
    {
        $rows = DB::select(<<<'SQL'
            SELECT t.name AS institution, q.id, v.prompt_json->>'stem' AS stem, o->>'text' AS option
            FROM questions q
            JOIN tenants t ON t.id = q.tenant_id
            JOIN question_versions v ON v.id = coalesce(q.current_version_id, (SELECT x.id FROM question_versions x WHERE x.question_id = q.id ORDER BY x.version_number DESC LIMIT 1))
            CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v.prompt_json::jsonb->'options') = 'array' THEN v.prompt_json::jsonb->'options' ELSE '[]'::jsonb END) o
            WHERE q.status <> 'ARCHIVED' AND o->>'text' ~* ? AND coalesce(o->>'last', 'false') <> 'true' AND coalesce(v.prompt_json->>'fixed', 'false') <> 'true'
            ORDER BY q.created_at
            SQL, [OptionOrder::LAST]);
        foreach ($rows as $row) {
            $this->line("{$row->institution} · {$row->id} · ".mb_strimwidth((string) $row->stem, 0, 90, '…')." · «{$row->option}»");
        }

        return count($rows);
    }
}
