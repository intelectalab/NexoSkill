<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Un voto por persona, que se puede cambiar. Solo app.choice_vote() vota: bloquea la opción y cuida el cupo. */
final readonly class Choice
{
    public function __construct(private TenantContext $context, private Rooms $rooms) {}

    /** @return array<string, mixed> */
    public function show(Room $room): array
    {
        /** @var list<array{id: string, label: string, capacity: int|null}> $options */
        $options = $room->content['options'];
        // Los totales que esta persona puede ver, según la base. Al alumno le llegan después de votar
        $votes = $room->content['results'] === 'CLOSED' && $room->closed ? $this->taken($room) : collect(DB::select('select option_id, votes from app.choice_results(?)', [$room->itemId]))->pluck('votes', 'option_id');
        // Si está llena se dice siempre: es para no elegirla en vano
        $taken = $this->taken($room);
        $all = $room->content['results'] === 'CLOSED' && $room->closed;
        $voters = $room->staff ? DB::table('choice_votes')->where('activity_id', $room->itemId)->orderBy('voted_at')->get(['option_id', 'user_id']) : collect();
        $names = $this->rooms->authors($voters->pluck('user_id')->all());

        return ['text' => $room->content['text'], 'results' => $room->content['results'], 'change' => $room->content['change'] ?? true, 'staff' => $room->staff, 'open' => ! $room->staff && ! $room->closed,
            'mine' => $room->staff ? null : DB::table('choice_votes')->where('activity_id', $room->itemId)->value('option_id'),
            'options' => array_map(fn (array $o): array => [
                ...$o, 'full' => $o['capacity'] !== null && ($taken[$o['id']] ?? 0) >= $o['capacity'], 'votes' => $votes->has($o['id']) ? (int) $votes[$o['id']] : ($all ? 0 : null),
                ...($room->staff ? ['voters' => $voters->where('option_id', $o['id'])->map(fn (stdClass $v): string => $names[$v->user_id]['name'] ?? '')->values()->all()] : []),
            ], $options)];
    }

    public function vote(Room $room, string $optionId): void
    {
        abort_if($room->staff, 403);
        $room->requireOpen();
        abort_unless(in_array($optionId, array_column($room->content['options'], 'id'), true), 404);
        try {
            DB::transaction(fn (): array => DB::select('select app.choice_vote(?)', [$optionId]));
        } catch (QueryException $e) {
            // 55000: ya votó y el docente pidió que el voto no se cambie
            if ($e->getCode() === '55000') {
                Room::refuse('VOTE_FIXED', 'En esta elección el voto no se cambia.');
            }
            // 23001: la base dice que ya no hay cupo
            throw_if($e->getCode() !== '23001', $e);
            Room::refuse('OPTION_FULL', 'Esa opción ya está completa. Elige otra.');
        }
        $this->rooms->done($room);
    }

    /** @return Collection<array-key, mixed> cuántos votos tiene cada opción */
    private function taken(Room $room): Collection
    {
        return $this->context->elevate(fn (): Collection => DB::table('choice_votes')->where('activity_id', $room->itemId)->groupBy('option_id')->selectRaw('option_id, count(*) as n')->pluck('n', 'option_id'));
    }
}
