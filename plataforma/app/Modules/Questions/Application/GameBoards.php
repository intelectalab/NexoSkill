<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** El tablero de un juego. Lo guarda el servidor, jugada por jugada: el alumno solo recibe lo que puede ver. */
final readonly class GameBoards
{
    public function __construct(private TenantContext $context, private Judge $judge, private QuestionImages $images) {}

    /** @return array<string, mixed> */
    public function show(stdClass $item, string $studentId): array
    {
        [$turn, $state] = $this->state($item->id);

        return ['turn' => $turn, ...$this->images->linked($this->judge->play(Attempts::version($item), $state, null, (int) $item->seed, self::milliseconds())['view'], $studentId)];
    }

    /**
     * Una jugada repetida por la red, o hecha en otra pestaña, no se juega otra vez.
     *
     * @param  array<string, mixed>  $move
     * @return array{board: array<string, mixed>, closed: array{response: array<string, mixed>, fraction: float|null, closed: bool, result: array<string, mixed>}|null}
     */
    public function move(stdClass $item, string $studentId, int $turn, array $move): array
    {
        [$played, $state] = $this->state($item->id);
        $version = Attempts::version($item);
        $counts = $turn === $played;
        $after = $this->judge->play($version, $state, $counts ? $move : null, (int) $item->seed, self::milliseconds());
        $closed = null;
        if ($counts) {
            DB::table('game_states')->upsert(['tenant_id' => $this->context->tenantId(), 'submission_item_id' => $item->id, 'turn' => ++$played,
                'state_json' => json_encode($after['state'], JSON_THROW_ON_ERROR), 'updated_at' => now()], ['tenant_id', 'submission_item_id'], ['turn', 'state_json', 'updated_at']);
            $closed = $after['over'] ? $this->judge->verdict($version, $after['state'], 1) : null;
        }

        return ['board' => ['turn' => $played, ...$this->images->linked($after['view'], $studentId)], 'closed' => $closed];
    }

    /** @return array{int, array<string, mixed>|null} turno y tablero */
    private function state(string $itemId): array
    {
        $row = DB::table('game_states')->where('submission_item_id', $itemId)->first(['turn', 'state_json']);

        return $row === null ? [0, null] : [$row->turn, json_decode($row->state_json, true, flags: JSON_THROW_ON_ERROR)];
    }

    private static function milliseconds(): int
    {
        return (int) now()->getTimestampMs();
    }
}
