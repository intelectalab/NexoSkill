<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Domain\Events\AttendanceChanged;
use App\Modules\Agenda\Domain\Events\AttendanceClosed;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Participation\Application\Contracts\LiveClasses;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Las sesiones con hora: cuándo se puede marcar, desde cuándo es tarde y quién marca. Las horas son las de la institución.
 *
 * @phpstan-type Session array{date: string, start: string, end: string, late: string|null, mode: string, title: string|null, item_id: string|null}
 */
final readonly class Sessions
{
    public const array MODES = ['TEACHER', 'CARNET', 'OPEN', 'ROOM', 'LIVE'];

    /** La sala se abre antes de la clase, y quien entra entonces ya asistió. Son los minutos de `LiveClass`. */
    private const int LIVE_EARLY = 10;

    private const int LATE_AFTER = 10;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private CourseStanding $standing, private LiveClasses $classes, private RoomCode $codes, private MarkArrival $arrivals) {}

    /** @return array<string, mixed> una sesión ya llena, que se puede guardar tal cual, y las clases en vivo que la pueden usar */
    public function blank(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $last = DB::table('attendance_sheets')->where('course_id', $courseId)->whereNotNull('opens_at')->where('mode', '<>', 'LIVE')->orderByDesc('opens_at')->first(['opens_at', 'closes_at', 'late_after', 'mode']);

        return [...$this->next($courseId, $last), 'mode' => $last->mode ?? 'ROOM', 'title' => null, 'item_id' => null, 'classes' => $this->upcoming($courseId)];
    }

    /** @param Session $session */
    public function plan(string $courseId, array $session, int $weeks): void
    {
        $this->courses->authorize($courseId);
        $weeks = $session['mode'] === 'LIVE' ? 1 : $weeks;
        DB::transaction(function () use ($courseId, $session, $weeks): void {
            self::oneByOne($courseId);
            $made = 0;
            for ($week = 0; $week < $weeks; $week++) {
                $row = $this->row($courseId, null, [...$session, 'date' => Carbon::parse($session['date'])->addWeeks($week)->toDateString()]);
                $clash = $this->clash($courseId, null, $row);
                // Al repetir, la que ya estaba se queda como está
                if ($clash !== null && $weeks > 1 && $row['opens_at']->eq(Carbon::parse($clash->opens_at))) {
                    continue;
                }
                $this->refuseClash($clash, $row['mode']);
                $id = (string) Str::uuid();
                DB::table('attendance_sheets')->insert([...$row, 'id' => $id, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'taken_by' => $this->context->userId()]);
                $this->ready($id, $courseId, $row['mode']);
                $made++;
            }
            if ($made === 0) {
                throw ValidationException::withMessages(['date' => 'Ya hay una sesión ese día a esa hora.']);
            }
        });
    }

    /**
     * @param  Session  $session
     * @return string el curso
     */
    public function change(string $sheetId, array $session): string
    {
        return DB::transaction(function () use ($sheetId, $session): string {
            $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->whereNotNull('opens_at')->lockForUpdate()->first(['course_id', 'held_on']) ?? abort(404);
            $this->courses->authorize($sheet->course_id);
            self::oneByOne($sheet->course_id);
            $row = $this->row($sheet->course_id, $sheetId, $session);
            $this->refuseClash($this->clash($sheet->course_id, $sheetId, $row), $row['mode']);
            // Si ya había cerrado y se alarga, las faltas que puso el servidor dejan de valer. Las que tienen un motivo de la familia se quedan
            DB::table('attendance_marks as m')->where('m.sheet_id', $sheetId)->where('m.via', 'AUTO')->where('m.status', 'ABSENT')
                ->whereNotExists(fn ($q) => $q->from('absence_excuses as e')->whereColumn('e.sheet_id', 'm.sheet_id')->whereColumn('e.student_id', 'm.student_id'))->delete();
            // Lo marcado es de ese día: se puede alargar o corregir la hora, no llevarlo a otro
            if ($row['held_on'] !== $sheet->held_on && DB::table('attendance_marks')->where('sheet_id', $sheetId)->exists()) {
                throw ValidationException::withMessages([self::dayField($row['mode']) => 'Ya hay alumnos marcados ese día: puedes cambiar la hora, pero no el día. Para otro día, programa otra sesión.']);
            }
            DB::table('attendance_sheets')->where('id', $sheetId)->update([...$row, 'closed_at' => null]);
            $this->ready($sheetId, $sheet->course_id, $row['mode']);

            return $sheet->course_id;
        });
    }

    /** La clase en vivo cambió de hora o se canceló: su lista va con ella. */
    public function follow(string $courseId, string $itemId): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($courseId, $itemId): void {
            $sheet = DB::table('attendance_sheets')->where('activity_id', $itemId)->where('mode', 'LIVE')->lockForUpdate()->first(['id', 'held_on', 'opens_at', 'closes_at', 'late_after', 'closed_at']);
            $class = $this->liveClass($courseId, $itemId);
            // Lo que ya pasó no se mueve. Una cancelada a tiempo sí: puede retomarse otro día
            if ($sheet === null || $class === null || (($sheet->closed_at !== null && $sheet->closed_at >= $sheet->closes_at || $sheet->closed_at === null && Carbon::parse($sheet->closes_at)->isPast()) && DB::table('attendance_marks')->where('sheet_id', $sheet->id)->exists())) {
                return;
            }
            $date = Carbon::parse($class['starts_at'])->setTimezone(LocalTime::zone())->toDateString();
            if ($date !== $sheet->held_on) {
                // Entraron a la sala de un día en que la clase no fue
                DB::table('attendance_marks')->where('sheet_id', $sheet->id)->where('via', 'LIVE')->delete();
            }
            [$opens, $closes] = self::hours($class);
            $late = $sheet->late_after === null ? null : (int) Carbon::parse($sheet->opens_at)->diffInSeconds(Carbon::parse($sheet->late_after));
            DB::table('attendance_sheets')->where('id', $sheet->id)->update(['held_on' => $date, 'opens_at' => $opens, 'closes_at' => $closes,
                'late_after' => $late === null ? null : $opens->copy()->addSeconds($late)->min($closes), 'closed_at' => $class['cancelled'] ? now() : null]);
        }));
    }

    /** Las horas que ya pasaron: quien no marcó, faltó. Corre como servidor, dentro de una institución. */
    public function closeDue(): void
    {
        /** @var list<string> $due */
        $due = DB::table('attendance_sheets')->whereNotNull('closes_at')->whereNull('closed_at')->where('closes_at', '<', now())->orderBy('closes_at')->pluck('id')->all();
        foreach ($due as $id) {
            rescue(fn () => DB::transaction(fn () => $this->close($id)));
        }
    }

    /**
     * Quiénes debían asistir: los del curso o, si la clase es de una sección, los de esa sección.
     *
     * @return list<string>
     */
    public function expected(string $courseId, ?string $itemId): array
    {
        $groups = $itemId === null ? null : (array_column($this->standing->items([$courseId]), null, 'id')[$itemId]['groups'] ?? null);

        return $this->standing->among($groups, $this->courses->students($courseId));
    }

    /** @return array{mode: string, start: string, end: string, late: string|null, state: string}|null null: una lista de siempre, sin hora */
    public static function describe(stdClass $sheet, string $zone): ?array
    {
        if ($sheet->opens_at === null) {
            return null;
        }
        $clock = fn (?string $at): ?string => $at === null ? null : Carbon::parse($at)->setTimezone($zone)->format('H:i');

        return ['mode' => $sheet->mode, 'start' => (string) $clock($sheet->opens_at), 'end' => (string) $clock($sheet->closes_at), 'late' => $clock($sheet->late_after), 'state' => match (true) {
            $sheet->closed_at !== null || now()->gt(Carbon::parse($sheet->closes_at)) => 'ENDED',
            now()->lt(Carbon::parse($sheet->opens_at)) => 'SOON',
            default => 'OPEN',
        }];
    }

    private function close(string $sheetId): void
    {
        $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->whereNull('closed_at')->where('closes_at', '<', now())->lockForUpdate()->first(['course_id', 'mode', 'activity_id', 'closes_at']);
        if ($sheet === null) {
            return;
        }
        $this->takeJoined($sheetId);
        DB::table('attendance_sheets')->where('id', $sheetId)->update(['closed_at' => now()]);
        // La que pasa el docente la completa él. Y si nadie marcó no hay dato: no se inventa una falta para todos
        $fills = $sheet->mode !== 'TEACHER' && DB::table('attendance_marks')->where('sheet_id', $sheetId)->whereIn('status', ['PRESENT', 'LATE'])->exists();
        foreach ($fills ? array_chunk($this->missable($sheet), 1000) : [] as $some) {
            DB::table('attendance_marks')->insertOrIgnore(array_map(fn (string $id): array => ['tenant_id' => $this->context->tenantId(), 'sheet_id' => $sheetId, 'course_id' => $sheet->course_id, 'student_id' => $id, 'status' => 'ABSENT', 'via' => 'AUTO', 'marked_at' => now()], $some));
        }
        // Si el servidor estuvo detenido más de un día, la noticia ya es vieja
        if ($fills && Carbon::parse($sheet->closes_at)->gt(now()->subDay())) {
            self::announce($sheet->course_id, $sheetId);
        } elseif (DB::table('attendance_marks')->where('sheet_id', $sheetId)->exists()) {
            // Recién cerrada cuenta para la nota, aunque no haya nada que avisar a las familias
            DB::afterCommit(fn () => event(new AttendanceChanged($sheet->course_id)));
        }
    }

    /**
     * A quién se le puede poner falta: a quien ya estaba en el curso y, si fue una clase, a quien se sabe que era suya.
     *
     * @return list<string>
     */
    private function missable(stdClass $sheet): array
    {
        // Oculta o sin publicar, no se sabe de qué secciones era
        if (! $this->isShown($sheet->course_id, $sheet->activity_id)) {
            return [];
        }
        $closed = Carbon::parse($sheet->closes_at);
        $there = array_column(array_filter($this->standing->of($sheet->course_id), fn (array $e): bool => Carbon::parse($e['enrolled_at'])->lte($closed)), 'student_id');

        return array_values(array_intersect($this->expected($sheet->course_id, $sheet->activity_id), $there));
    }

    /** La clase está en lo publicado. Sin clase, siempre. */
    public function isShown(string $courseId, ?string $itemId): bool
    {
        return $itemId === null || in_array($itemId, array_column($this->standing->items([$courseId]), 'id'), true);
    }

    /** De a uno por curso: dos que guardan a la vez no se ven, y tocar dos veces «Guardar» no la crea dos veces. */
    private static function oneByOne(string $courseId): void
    {
        DB::select('select pg_advisory_xact_lock(hashtextextended(?, 142))', [$courseId]);
    }

    private static function dayField(string $mode): string
    {
        return $mode === 'LIVE' ? 'item_id' : 'date';
    }

    /**
     * La sesión del curso que se cruza en horas con esta. Dos clases de secciones distintas pueden ser a la vez, y las listas sin hora no cuentan.
     *
     * @param  array{mode: string, opens_at: Carbon, closes_at: Carbon, activity_id: string|null}  $row
     */
    private function clash(string $courseId, ?string $sheetId, array $row): ?stdClass
    {
        // La sala abre antes de la clase: esos minutos no chocan con la clase anterior
        $early = self::LIVE_EARLY;
        $starts = "case when mode = 'LIVE' then opens_at + interval '$early minutes' else opens_at end";
        $others = DB::table('attendance_sheets')->where('course_id', $courseId)->whereNotNull('opens_at')->when($sheetId !== null, fn ($q) => $q->where('id', '<>', $sheetId))
            // La de una clase cancelada no ocupa su hora
            ->where(fn ($q) => $q->whereNull('closed_at')->orWhereColumn('closed_at', '>=', 'closes_at'))
            ->whereRaw("$starts < ?", [$row['closes_at']])->where('closes_at', '>', $row['mode'] === 'LIVE' ? $row['opens_at']->copy()->addMinutes($early) : $row['opens_at'])
            ->orderBy('opens_at')->get(['opens_at', 'closes_at', 'activity_id']);
        $groups = $others->isEmpty() ? [] : array_column($this->standing->items([$courseId]), 'groups', 'id');
        $mine = $groups[$row['activity_id'] ?? ''] ?? null;

        return $others->first(function (stdClass $o) use ($groups, $mine): bool {
            $theirs = $groups[$o->activity_id ?? ''] ?? null;

            return $mine === null || $theirs === null || array_intersect($mine, $theirs) !== [];
        });
    }

    private function refuseClash(?stdClass $clash, string $mode): void
    {
        if ($clash !== null) {
            $at = fn (string $moment, string $format): string => Carbon::parse($moment)->setTimezone(LocalTime::zone())->format($format);
            throw ValidationException::withMessages([self::dayField($mode) => sprintf('Se cruza con otra sesión de este curso: el %s, de %s a %s.', $at($clash->opens_at, 'd/m/Y'), $at($clash->opens_at, 'H:i'), $at($clash->closes_at, 'H:i'))]);
        }
    }

    /** Dice quiénes faltaron sin justificar, cuando todo esté guardado. */
    public static function announce(string $courseId, string $sheetId): void
    {
        /** @var list<string> $absent */
        $absent = DB::table('attendance_marks')->where('sheet_id', $sheetId)->where('status', 'ABSENT')->pluck('student_id')->all();
        DB::afterCommit(fn () => event(new AttendanceClosed($courseId, $sheetId, $absent)));
    }

    private function ready(string $sheetId, string $courseId, string $mode): void
    {
        if ($mode === 'ROOM') {
            $this->codes->plant($sheetId, $courseId);
        }
        $this->takeJoined($sheetId);
    }

    /** Quienes ya entraron a la sala en vivo y no tienen marca: antes de programarla, o porque algo falló al entrar. */
    private function takeJoined(string $sheetId): void
    {
        $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->first(['course_id', 'mode', 'activity_id', 'opens_at', 'closes_at']);
        if ($sheet === null || $sheet->mode !== 'LIVE') {
            return;
        }
        $expected = array_flip($this->expected($sheet->course_id, $sheet->activity_id));
        foreach ($this->classes->joined($sheet->activity_id) as $student => $at) {
            $at = Carbon::parse($at);
            if (isset($expected[$student]) && $at->between(Carbon::parse($sheet->opens_at), Carbon::parse($sheet->closes_at))) {
                $this->arrivals->mark($sheetId, $student, 'LIVE', $at);
            }
        }
    }

    /**
     * @param  Session  $session
     * @return array{held_on: string, title: string|null, mode: string, opens_at: Carbon, closes_at: Carbon, late_after: Carbon|null, activity_id: string|null}
     */
    private function row(string $courseId, ?string $sheetId, array $session): array
    {
        $item = null;
        [$date, $opens, $closes] = [$session['date'], LocalTime::moment($session['date'], $session['start']), LocalTime::moment($session['date'], $session['end'])];
        if ($session['mode'] === 'LIVE') {
            $item = (string) $session['item_id'];
            $class = $this->liveClass($courseId, $item);
            if ($class === null || $class['cancelled']) {
                throw ValidationException::withMessages(['item_id' => 'Elige una clase en vivo de este curso.']);
            }
            if (DB::table('attendance_sheets')->where('activity_id', $item)->where('id', '<>', $sheetId ?? (string) Str::uuid())->exists()) {
                throw ValidationException::withMessages(['item_id' => 'Esa clase ya tiene su lista.']);
            }
            // El día y la hora los pone la clase
            [$opens, $closes] = self::hours($class);
            $date = Carbon::parse($class['starts_at'])->setTimezone(LocalTime::zone())->toDateString();
        }
        if ($closes->lte($opens)) {
            throw ValidationException::withMessages(['end' => 'Tiene que ser después de la hora en que se empieza a marcar.']);
        }
        if ($closes->isPast()) {
            throw ValidationException::withMessages([$session['mode'] === 'LIVE' ? 'item_id' : 'end' => 'Esa hora ya pasó. Para un día pasado usa «Pasar lista».']);
        }
        $late = $session['late'] === null ? null : LocalTime::moment($date, $session['late']);
        // Una clase de las 23:55: ya es tarde al día siguiente, igual que su cierre
        if ($late !== null && $late->lt($opens) && $closes->copy()->setTimezone(LocalTime::zone())->toDateString() > $date) {
            $late->addDay();
        }
        if ($late !== null && ! $late->between($opens, $closes)) {
            throw ValidationException::withMessages(['late' => 'Tiene que estar entre la hora en que se empieza y la hora en que se termina de marcar.']);
        }

        return ['held_on' => $date, 'title' => $session['title'], 'mode' => $session['mode'], 'opens_at' => $opens, 'closes_at' => $closes, 'late_after' => $late, 'activity_id' => $item];
    }

    /** @return array{starts_at: string, minutes: int, cancelled: bool}|null */
    private function liveClass(string $courseId, string $itemId): ?array
    {
        return array_column($this->classes->of([$courseId]), null, 'item_id')[$itemId] ?? null;
    }

    /**
     * @param  array{starts_at: string, minutes: int, cancelled: bool}  $class
     * @return array{Carbon, Carbon} desde cuándo y hasta cuándo cuenta entrar
     */
    private static function hours(array $class): array
    {
        $start = Carbon::parse($class['starts_at'])->utc();

        return [$start->copy()->subMinutes(self::LIVE_EARLY), $start->copy()->addMinutes($class['minutes'])];
    }

    /** @return list<array{item_id: string, title: string, date: string, start: string, end: string, late: string}> las clases en vivo que vienen y no tienen lista */
    private function upcoming(string $courseId): array
    {
        $items = array_column($this->standing->items([$courseId]), null, 'id');
        $taken = DB::table('attendance_sheets')->where('course_id', $courseId)->whereNotNull('activity_id')->pluck('activity_id')->flip();
        $zone = LocalTime::zone();
        $list = [];
        foreach ($this->classes->of([$courseId]) as $c) {
            [$opens, $closes] = self::hours($c);
            if (! $c['cancelled'] && isset($items[$c['item_id']]) && ! $taken->has($c['item_id']) && $closes->isFuture()) {
                $start = Carbon::parse($c['starts_at'])->setTimezone($zone);
                $list[] = ['item_id' => $c['item_id'], 'title' => $items[$c['item_id']]['title'], 'date' => $start->toDateString(), 'start' => $opens->setTimezone($zone)->format('H:i'), 'end' => $closes->setTimezone($zone)->format('H:i'),
                    'late' => $start->addMinutes(min(self::LATE_AFTER, $c['minutes']))->format('H:i')];
            }
        }

        return $list;
    }

    /** @return array{date: string, start: string, end: string, late: string|null} la próxima clase del horario, la semana que sigue a la última sesión, o desde ahora */
    private function next(string $courseId, ?stdClass $last): array
    {
        $zone = LocalTime::zone();
        $now = now()->setTimezone($zone);
        $blocks = DB::table('class_blocks')->where('course_id', $courseId)->orderBy('starts')->get(['weekday', 'starts', 'ends']);
        $taken = DB::table('attendance_sheets')->where('course_id', $courseId)->where('held_on', '>=', $now->toDateString())->whereNotNull('opens_at')->get(['opens_at', 'closes_at'])->map(fn (stdClass $s): array => [Carbon::parse($s->opens_at), Carbon::parse($s->closes_at)]);
        $busy = fn (Carbon $opens, Carbon $closes): bool => $taken->contains(fn (array $s): bool => $s[0]->lt($closes) && $s[1]->gt($opens));
        $moment = fn (Carbon $date, string $time): Carbon => LocalTime::moment($date->toDateString(), $time);
        $minute = fn (int $of): string => sprintf('%02d:%02d', intdiv(max(0, min($of, 1439)), 60), max(0, min($of, 1439)) % 60);
        for ($day = 0; $day < 28 && $blocks->isNotEmpty(); $day++) {
            $date = $now->copy()->addDays($day);
            foreach ($blocks->where('weekday', $date->isoWeekday()) as $b) {
                [$start, $end] = [$minute($b->starts - 15), $minute($b->ends)];
                // Una clase pegada a la anterior no puede abrir antes
                $start = $busy($moment($date, $start), $moment($date, $minute($b->starts))) ? $minute($b->starts) : $start;
                if ($moment($date, $end)->isFuture() && ! $busy($moment($date, $start), $moment($date, $end))) {
                    return ['date' => $date->toDateString(), 'start' => $start, 'end' => $end, 'late' => $minute(min($b->starts + self::LATE_AFTER, $b->ends))];
                }
            }
        }
        if ($last !== null) {
            $clock = fn (string $at): string => Carbon::parse($at)->setTimezone($zone)->format('H:i');
            [$start, $end] = [$clock($last->opens_at), $clock($last->closes_at)];
            $date = Carbon::parse($last->opens_at)->setTimezone($zone)->addWeek();
            while ($moment($date, $end)->isPast() || $busy($moment($date, $start), $moment($date, $end))) {
                $date->addWeek();
            }

            return ['date' => $date->toDateString(), 'start' => $start, 'end' => $end, 'late' => $last->late_after === null ? null : $clock($last->late_after)];
        }
        $from = $now->hour * 60 + $now->minute;
        // Casi a medianoche ya no cabe una clase hoy
        [$date, $from] = $from > 1410 ? [$now->copy()->addDay(), 480] : [$now, $from - $from % 5];

        return ['date' => $date->toDateString(), 'start' => $minute($from), 'end' => $minute($from + 120), 'late' => $minute($from + 15)];
    }
}
