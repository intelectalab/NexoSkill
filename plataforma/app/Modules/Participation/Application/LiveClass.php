<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Domain\Events\ClassJoined;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/** La videollamada ocurre fuera. El enlace no viaja en ninguna respuesta: se pide al entrar, y ahí queda quién entró. */
final readonly class LiveClass
{
    private const int EARLY = 10;

    private const int LATE = 60;

    public function __construct(private TenantContext $context, private Rooms $rooms) {}

    /** @return array<string, mixed> */
    public function show(Room $room): array
    {
        $class = $this->find($room);
        if ($class->status === 'CANCELLED') {
            // No hay a qué asistir: que no le trabe el curso
            $this->rooms->done($room);
        }
        $joins = $room->staff ? DB::table('class_session_joins')->where('class_session_id', $class->id)->orderBy('first_joined_at')->get(['user_id', 'first_joined_at']) : collect();
        $names = $this->rooms->authors($joins->pluck('user_id')->all());

        return ['text' => $room->content['text'], 'staff' => $room->staff, 'starts_at' => $class->starts_at, 'minutes' => $class->duration_minutes, 'provider' => $class->provider, 'cancelled' => $class->status === 'CANCELLED',
            // La hora la pone el servidor: el reloj de un teléfono puede estar mal
            'state' => now()->lt(self::opens($class)) ? 'SOON' : (now()->gt(self::closes($class)) ? 'ENDED' : 'OPEN'), 'opens_in' => max(0, (int) ceil(now()->diffInSeconds(self::opens($class)))), 'recording' => $class->recording_url !== null,
            ...($room->staff ? ['joined' => $joins->map(fn (stdClass $j): array => ['name' => $names[$j->user_id]['name'] ?? '', 'at' => $j->first_joined_at])->all()] : [])];
    }

    /** @return string la dirección de la sala */
    public function join(Room $room): string
    {
        $class = $this->find($room);
        if (! $room->staff) {
            match (true) {
                $class->status === 'CANCELLED' => Room::refuse('CLASS_CANCELLED', 'Esta clase se canceló.'),
                now()->lt(self::opens($class)) => Room::refuse('CLASS_NOT_OPEN', 'La sala se abre '.self::EARLY.' minutos antes de la clase.'),
                now()->gt(self::closes($class)) => Room::refuse('CLASS_ENDED', 'Esta clase ya terminó.'),
                default => null,
            };
            $this->context->elevate(fn () => DB::table('class_session_joins')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'class_session_id' => $class->id, 'user_id' => $room->personId]));
            // Si la clase se pasó a otra fecha, la entrada que vale es la de ahora
            $this->context->elevate(fn () => DB::table('class_session_joins')->where('class_session_id', $class->id)->where('user_id', $room->personId)->where('first_joined_at', '<', self::opens($class))->update(['first_joined_at' => now()]));
            $this->rooms->done($room);
            // Anotar la asistencia es un extra: si falla, igual entra a su clase
            rescue(fn () => event(new ClassJoined($room->itemId, $room->personId)));
        }

        return $class->join_url;
    }

    /** Quien no pudo asistir termina el elemento viendo la grabación. */
    public function recording(Room $room): string
    {
        $url = $this->find($room)->recording_url ?? abort(404);
        $this->rooms->done($room);

        return $url;
    }

    private function find(Room $room): stdClass
    {
        return DB::table('class_sessions')->where('activity_id', $room->itemId)->first() ?? abort(404);
    }

    private static function opens(stdClass $class): Carbon
    {
        return Carbon::parse($class->starts_at)->subMinutes(self::EARLY);
    }

    private static function closes(stdClass $class): Carbon
    {
        return Carbon::parse($class->starts_at)->addMinutes($class->duration_minutes + self::LATE);
    }
}
