<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * El personal lee un carné: se marca a su dueño en las listas con carné que están abiertas ahora, sin elegir el curso.
 * Un docente marca solo en sus cursos, y de un alumno que no es suyo no se le dice el nombre.
 */
final readonly class ScanCard
{
    public function __construct(private CurrentPerson $person, private CourseDirectory $courses, private StudentDirectory $people, private MarkArrival $arrivals) {}

    /** @return array{result: 'PRESENT'|'LATE'|'ALREADY'|'NO', name: string|null, message: string|null, courses: list<array{title: string, status: string, already: bool}>} */
    public function read(string $code): array
    {
        $card = DB::table('student_cards')->where('code', $code)->first();
        if ($card === null) {
            return self::no(null, 'Ningún carné tiene ese código. Revisa que esté bien escrito.');
        }
        // Los suyos, de los que puede pasar lista quien lee: un docente, los que dicta; la administración, todos
        $shared = $this->courses->sharedWith($card->student_id);
        if ($shared === [] && ! $this->person->isAdministrator()) {
            return self::no(null, 'Este carné no es de un alumno de tus cursos.');
        }
        $person = $this->people->describe([$card->student_id])[$card->student_id] ?? null;
        $name = $person === null ? null : trim("{$person['first_name']} {$person['last_name']}");
        $ended = $card->status === 'REVOKED' ? $card->revoked_at : ($card->ends_at !== null && Carbon::parse($card->ends_at)->isPast() ? $card->ends_at : null);
        if ($ended !== null) {
            return self::no($name, 'Este carné ya no sirve: se cambió o se anuló el '.self::at($ended, 'd/m/Y').'. Pide el nuevo o pasa su asistencia a mano.');
        }

        // Las de hoy y las de una clase que pasa la medianoche
        $now = now();
        $sheets = DB::table('attendance_sheets')->where('mode', 'CARNET')->whereIn('course_id', $shared)
            ->where('opens_at', '<', now()->addDay())->where('closes_at', '>', now()->subDay())->orderBy('opens_at')->get(['id', 'course_id', 'opens_at', 'closes_at']);
        [$his, $others] = $sheets->partition(fn (stdClass $s): bool => Carbon::parse($s->opens_at)->lte($now) && Carbon::parse($s->closes_at)->gte($now));
        if ($his->isEmpty()) {
            return self::no($name, $this->why($others));
        }

        $titles = $this->courses->titles(array_values($his->pluck('course_id')->all()));
        $marked = array_values($his->map(fn (stdClass $s): array => ['title' => $titles[$s->course_id] ?? '', ...$this->arrivals->mark($s->id, $card->student_id, 'CARNET')])->all());
        DB::table('student_cards')->where('id', $card->id)->update(['last_used_at' => $now]);
        $new = array_column(array_filter($marked, fn (array $m): bool => ! $m['already']), 'status');

        return ['result' => match (true) {
            $new === [] => 'ALREADY',
            in_array('LATE', $new, true) => 'LATE',
            default => 'PRESENT',
        }, 'name' => $name, 'message' => null, 'courses' => $marked];
    }

    /** @param  Collection<int, stdClass>  $others  las suyas que no están abiertas */
    private function why(Collection $others): string
    {
        $today = LocalTime::today();
        $next = $others->first(fn (stdClass $s): bool => Carbon::parse($s->opens_at)->isFuture() && self::at($s->opens_at, 'Y-m-d') === $today);
        $last = $others->last(fn (stdClass $s): bool => Carbon::parse($s->closes_at)->isPast() && self::at($s->closes_at, 'Y-m-d') === $today);

        return match (true) {
            $next !== null => 'Todavía es temprano. Su asistencia se abre a las '.self::at($next->opens_at, 'H:i').'.',
            $last !== null => 'Su asistencia cerró a las '.self::at($last->closes_at, 'H:i').'. Si llegó, cámbialo en la lista del curso.',
            $this->anyOpen() => 'No está en el curso que tiene la asistencia abierta ahora.',
            default => 'Ahora no hay ninguna asistencia con carné abierta. Se programa en el curso, en «Asistencia».',
        };
    }

    /** Hay una abierta en otro curso de los que ve quien lee. */
    private function anyOpen(): bool
    {
        return DB::table('attendance_sheets')->where('mode', 'CARNET')->where('opens_at', '<=', now())->where('closes_at', '>=', now())
            ->when(! $this->person->isAdministrator(), fn ($q) => $q->whereIn('course_id', array_keys($this->courses->taught())))->exists();
    }

    private static function at(string $moment, string $format): string
    {
        return Carbon::parse($moment)->setTimezone(LocalTime::zone())->format($format);
    }

    /** @return array{result: 'NO', name: string|null, message: string, courses: array{}} */
    private static function no(?string $name, string $message): array
    {
        return ['result' => 'NO', 'name' => $name, 'message' => $message, 'courses' => []];
    }
}
