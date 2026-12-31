<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Courses\Application\Contracts\Placement;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Lleva a cada alumno de una lista a su sección y a sus cursos, por el nombre con que alguien los escribió. */
final readonly class PlaceStudents implements Placement
{
    private const int LONGEST_SECTION = 80;

    public function __construct(private Groups $groups, private Enrollments $enrollments, private CourseSales $sales) {}

    public function problems(array $asked): array
    {
        $sections = $this->sections();
        $courses = $this->courses();
        $problems = [];

        foreach ($asked as $row => $a) {
            if (mb_strlen($a['section']) > self::LONGEST_SECTION) {
                $problems[$row][] = 'El nombre de la sección lleva hasta '.self::LONGEST_SECTION.' letras.';
            } elseif ($a['section'] !== '' && count(self::named($a['section'], $sections)) > 1) {
                $problems[$row][] = "Hay más de una sección que se llama como «{$a['section']}». Escribe su nombre exacto.";
            }
            foreach (self::split($a['course'], $courses) as $title) {
                $found = count(self::named($title, $courses));
                if ($found !== 1) {
                    $title = Str::limit($title, 80);
                    $problems[$row][] = $found === 0 ? "No hay un curso que se llame «{$title}»." : "Hay más de un curso que se llama «{$title}». Inscríbelo desde el curso.";
                }
            }
        }

        return $problems;
    }

    public function inParts(array $asked): array
    {
        $courses = $this->courses();
        $sections = $this->sections();
        $ids = $groups = [];
        foreach ($asked as $a) {
            array_push($ids, ...$this->coursesOf($a['course'], $courses));
            $a['section'] === '' || array_push($groups, ...array_slice(self::named($a['section'], $sections), 0, 1));
        }
        // Quien entra a una sección entra también a sus cursos
        array_push($ids, ...array_map(strval(...), DB::table('course_groups')->whereIn('group_id', array_unique($groups))->pluck('course_id')->all()));

        $sold = array_intersect_key($this->sales->inParts(array_values(array_unique($ids))), $courses);

        return array_map(fn (string $id, string $how): array => ['title' => $courses[$id], 'how' => $how], array_keys($sold), array_values($sold));
    }

    public function withoutSeat(array $asked, array $who): array
    {
        $courses = $this->courses();
        $rows = [];
        foreach ($who as $row => $id) {
            foreach ($this->coursesOf($asked[$row]['course'] ?? '', $courses) as $course) {
                $rows[$course][$row] = $id;
            }
        }
        $refused = [];
        foreach (DB::table('courses')->whereIn('id', array_keys($rows))->whereNotNull('seats')->orderBy('id')->lockForUpdate()->pluck('seats', 'id') as $course => $seats) {
            $inside = array_fill_keys(DB::table('enrollments')->where('course_id', $course)->where('status', 'ACTIVE')->pluck('student_id')->all(), true);
            $free = $seats - count($inside);
            foreach ($rows[$course] as $row => $id) {
                if (($id !== null && isset($inside[$id])) || isset($refused[$row])) {
                    continue;
                }
                if ($free < 1) {
                    $refused[$row] = "El curso «{$courses[$course]}» ya no tiene cupos. Puedes subirlos en sus Ajustes.";

                    continue;
                }
                $free--;
                $id === null || $inside[$id] = true;
            }
        }

        return $refused;
    }

    public function place(array $asked, array $who, HandPay $pay = new HandPay): array
    {
        return DB::transaction(function () use ($asked, $who, $pay): array {
            $courses = $this->courses();
            $sections = $this->sections();
            $inCourse = $inSection = $new = [];

            foreach ($who as $row => $id) {
                foreach ($this->coursesOf($asked[$row]['course'] ?? '', $courses) as $course) {
                    $inCourse[$course][] = $id;
                }
                $name = $asked[$row]['section'] ?? '';
                if ($name === '') {
                    continue;
                }
                $section = self::named($name, $sections)[0] ?? null;
                if ($section === null) {
                    $section = $this->groups->create($name);
                    $sections[$section] = $name;
                    $new[$section] = true;
                }
                $inSection[$section][] = $id;
            }

            $done = ['sections' => [], 'courses' => []];
            // Primero los cursos: una sección ya vinculada a uno los inscribiría y la cuenta saldría en cero
            foreach ($inCourse as $course => $ids) {
                $done['courses'][] = ['title' => $courses[$course], 'added' => $this->enrollments->enroll($course, $ids, 'list', withinSeats: true, pay: $pay)];
            }
            foreach ($inSection as $section => $ids) {
                $done['sections'][] = ['name' => $sections[$section], 'added' => $this->groups->addMembers($section, $ids, $pay), 'created' => isset($new[$section])];
            }

            return $done;
        });
    }

    public function teach(array $asked, array $who): array
    {
        $courses = $this->courses();
        $tenant = DB::table('tenants')->value('id');
        $added = [];
        foreach ($who as $row => $id) {
            foreach ($this->coursesOf($asked[$row]['course'] ?? '', $courses) as $course) {
                $added[$course] = ($added[$course] ?? 0) + DB::table('course_teachers')->insertOrIgnore(['tenant_id' => $tenant, 'course_id' => $course, 'user_id' => $id]);
            }
        }

        return array_map(fn (string $course, int $n): array => ['title' => $courses[$course], 'added' => $n], array_map(strval(...), array_keys($added)), array_values($added));
    }

    public function whereIs(string $personId): array
    {
        $teaches = DB::table('course_teachers as t')->join('courses as c', 'c.id', '=', 't.course_id')->where('t.user_id', $personId)->select(['c.id', 'c.title', 't.role']);

        /** @var list<array{id: string, title: string, role: string}> */
        return $teaches->unionAll(DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->where('e.student_id', $personId)->where('e.status', 'ACTIVE')->selectRaw("c.id, c.title, 'STUDENT'"))
            ->orderBy('title')->get()->map(fn (object $c): array => (array) $c)->all();
    }

    public function roleIn(string $personId, string $courseId): ?string
    {
        return match (true) {
            DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $personId)->whereIn('status', Enrollments::INSIDE)->exists() => 'STUDENT',
            DB::table('course_teachers')->where('course_id', $courseId)->where('user_id', $personId)->exists() => 'TEACHER',
            default => null,
        };
    }

    public function studies(string $personId): int
    {
        return DB::table('enrollments')->where('student_id', $personId)->whereIn('status', Enrollments::INSIDE)->count();
    }

    public function stopTeaching(string $personId): void
    {
        DB::table('course_teachers')->where('user_id', $personId)->delete();
    }

    /** @return array<string, string> */
    private function sections(): array
    {
        /** @var array<string, string> */
        return DB::table('groups')->orderBy('name')->pluck('name', 'id')->all();
    }

    /** @return array<string, string> */
    private function courses(): array
    {
        /** @var array<string, string> */
        return DB::table('courses')->where('status', '<>', 'ARCHIVED')->orderBy('title')->pluck('title', 'id')->all();
    }

    /**
     * @param  array<string, string>  $courses
     * @return list<string>
     */
    private function coursesOf(string $cell, array $courses): array
    {
        $found = array_map(fn (string $title): ?string => self::named($title, $courses)[0] ?? null, self::split($cell, $courses));

        return array_values(array_unique(array_filter($found)));
    }

    /**
     * Varios cursos van en una celda, separados por punto y coma. Si un curso lleva uno en su nombre, es ese.
     *
     * @param  array<string, string>  $courses
     * @return list<string>
     */
    private static function split(string $cell, array $courses): array
    {
        return self::named($cell, $courses) !== []
            ? [$cell]
            : array_values(array_filter(array_map(trim(...), preg_split('/[;|\r\n]+/u', $cell) ?: []), fn (string $title): bool => $title !== ''));
    }

    /**
     * El que se llama igual; si no, los que solo cambian en tildes, mayúsculas o signos: «4° a» es «4.º A».
     *
     * @param  array<string, string>  $all
     * @return list<string>
     */
    private static function named(string $name, array $all): array
    {
        $exact = array_keys($all, $name, true);
        $plain = self::plain($name);

        return $exact !== [] || $plain === '' ? $exact : array_keys(array_filter($all, fn (string $other): bool => self::plain($other) === $plain));
    }

    private static function plain(string $name): string
    {
        return Str::of($name)->replaceMatches('/[º°ª.]+/u', '')->ascii()->lower()->replaceMatches('/[^a-z0-9]+/', ' ')->trim()->value();
    }
}
