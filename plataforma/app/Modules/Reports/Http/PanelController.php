<?php

declare(strict_types=1);

namespace App\Modules\Reports\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Reports\Application\FollowUp;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Las cifras del inicio de quien enseña o administra, y cómo las ordena. */
final readonly class PanelController
{
    private const array BLOCKS = ['pending', 'courses', 'soon', 'help', 'visits', 'news', 'shortcuts', 'income', 'enrollments', 'products', 'subscribers', 'methods', 'tickets', 'teachers', 'activity', 'rooms', 'support', 'plan'];

    public function __construct(private FollowUp $followUp, private QuestionCatalog $questions, private CurrentPerson $person, private TenantContext $context) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => [...$this->followUp->panel(), 'questions' => $this->questions->writtenBy($this->person->id())]]);
    }

    public function visits(Request $request): JsonResponse
    {
        $request->validate(['days' => ['required', 'integer', 'in:7,30,90,180']]);

        return new JsonResponse(['data' => $this->followUp->visits($request->integer('days'))]);
    }

    public function institution(Request $request): JsonResponse
    {
        $request->validate(['days' => ['required', 'integer', 'in:7,30,90,180']]);

        return new JsonResponse(['data' => $this->followUp->institution($request->integer('days'))]);
    }

    /** Null: el orden de siempre. */
    public function layout(): JsonResponse
    {
        $blocks = DB::table('panel_layouts')->where('user_id', $this->person->id())->value('blocks_json');

        return new JsonResponse(['data' => is_string($blocks) ? json_decode($blocks, true, 4, JSON_THROW_ON_ERROR) : null]);
    }

    public function arrange(Request $request): JsonResponse
    {
        $request->validate(['blocks' => ['present', 'nullable', 'array', 'max:'.count(self::BLOCKS)], 'blocks.*.id' => ['required', 'distinct', 'in:'.implode(',', self::BLOCKS)], 'blocks.*.on' => ['required', 'boolean']]);
        $mine = ['tenant_id' => $this->context->tenantId(), 'user_id' => $this->person->id()];
        $blocks = $request->input('blocks');
        if (! is_array($blocks)) {
            DB::table('panel_layouts')->where($mine)->delete();
        } else {
            $kept = array_map(fn (array $b): array => ['id' => $b['id'], 'on' => (bool) $b['on']], array_values($blocks));
            DB::table('panel_layouts')->upsert([[...$mine, 'blocks_json' => json_encode($kept, JSON_THROW_ON_ERROR), 'updated_at' => now()]], ['tenant_id', 'user_id'], ['blocks_json', 'updated_at']);
        }

        return $this->layout();
    }
}
