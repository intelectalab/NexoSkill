<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;
use stdClass;

/** Los datos de la institución en un Excel: personas, cursos y notas. Son suyos y se los lleva cuando quiera. */
final readonly class DataExport
{
    private const array ROLES = ['STUDENT' => 'Alumno', 'TEACHER' => 'Docente', 'COORDINATOR' => 'Administración', 'PARENT' => 'Apoderado'];

    private const array STATES = ['ACTIVE' => 'Activa', 'INVITED' => 'Invitada', 'SUSPENDED' => 'Suspendida'];

    private const array COURSES = ['DRAFT' => 'Oculto', 'PUBLISHED' => 'Visible', 'ARCHIVED' => 'Archivado'];

    public function __construct(private TenantContext $context, private CourseStanding $standing, private CourseResults $results, private AuditTrail $audit) {}

    public function write(string $path): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $this->context->elevate(function () use ($writer): void {
            $names = $this->people($writer);
            $this->courses($writer, $names);
        });
        $writer->close();
        $this->audit->note('institution.data_downloaded', 'institution', (string) $this->context->tenantId());
    }

    /** @return array<string, array{string, string, string}> apellidos, nombres y correo o código, por persona */
    private function people(Writer $writer): array
    {
        $writer->getCurrentSheet()->setName('Personas');
        self::row($writer, ['Apellidos', 'Nombres', 'Correo', 'Código', 'Documento', 'Teléfono', 'Rol', 'Cuenta', 'Último ingreso']);
        $names = [];
        $rows = DB::table('users as u')->leftJoin('learner_profiles as p', 'p.user_id', '=', 'u.id')->where('u.status', '<>', 'ERASED')->orderBy('u.last_name')->orderBy('u.first_name')->orderBy('u.id')
            ->select(['u.id', 'u.last_name', 'u.first_name', 'u.email', 'p.student_code', 'u.document_number', 'u.phone', 'u.status', 'u.last_seen_at'])
            ->selectRaw("(select string_agg(distinct r.base_role, ',') from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id) as roles")->get();
        foreach ($rows as $u) {
            $names[(string) $u->id] = [(string) $u->last_name, (string) $u->first_name, (string) ($u->email ?? $u->student_code)];
            $roles = array_map(fn (string $r): string => self::ROLES[$r] ?? $r, array_filter(explode(',', (string) $u->roles)));
            self::row($writer, [$u->last_name, $u->first_name, $u->email, $u->student_code, $u->document_number, $u->phone, implode(', ', $roles), self::STATES[$u->status] ?? $u->status, $this->day($u->last_seen_at)]);
        }

        return $names;
    }

    /** @param array<string, array{string, string, string}> $names */
    private function courses(Writer $writer, array $names): void
    {
        $teachers = DB::table('course_teachers')->get(['course_id', 'user_id'])->groupBy('course_id');
        $courses = DB::table('courses')->orderBy('title')->orderBy('id')->get(['id', 'title', 'status', 'starts_on', 'ends_on', DB::raw('exists (select 1 from course_versions v where v.tenant_id = courses.tenant_id and v.course_id = courses.id) as shown')]);
        $standings = [];

        $writer->addNewSheetAndMakeItCurrent()->setName('Cursos');
        self::row($writer, ['Curso', 'Estado', 'Docentes', 'Empieza', 'Termina', 'Alumnos']);
        foreach ($courses as $c) {
            $standings[$c->id] = $this->standing->of((string) $c->id);
            $who = ($teachers[$c->id] ?? collect())->map(fn (stdClass $t): string => trim(($names[$t->user_id][1] ?? '').' '.($names[$t->user_id][0] ?? '')))->implode(', ');
            self::row($writer, [$c->title, self::COURSES[$c->status] ?? $c->status, $who, $c->starts_on, $c->ends_on, count($standings[$c->id])]);
        }

        $final = $writer->addNewSheetAndMakeItCurrent()->setName('Avance y promedio');
        self::row($writer, ['Curso', 'Apellidos', 'Nombres', 'Correo o código', 'Avance (%)', 'Promedio', 'Aprueba']);
        $marks = $writer->addNewSheetAndMakeItCurrent()->setName('Notas');
        self::row($writer, ['Curso', 'Apellidos', 'Nombres', 'Correo o código', 'Actividad', 'Nota']);
        foreach ($courses as $c) {
            if (! $c->shown || $standings[$c->id] === []) {
                continue;
            }
            $table = $this->results->table((string) $c->id, array_column($standings[$c->id], 'student_id'));
            foreach ($standings[$c->id] as $s) {
                $who = $names[$s['student_id']] ?? ['', '', ''];
                $own = $table[$s['student_id']] ?? ['final' => null, 'passes' => false, 'marks' => []];
                $writer->setCurrentSheet($final);
                self::row($writer, [$c->title, ...$who, $s['percent'], $own['final'], $own['final'] === null ? '' : ($own['passes'] ? 'Sí' : 'No')]);
                $writer->setCurrentSheet($marks);
                foreach ($own['marks'] as $mark) {
                    self::row($writer, [$c->title, ...$who, $mark['title'], $mark['shown'] ?? 'Sin nota']);
                }
            }
        }
    }

    private function day(mixed $at): string
    {
        return is_string($at) ? now()->parse($at)->setTimezone('America/Lima')->format('Y-m-d') : '';
    }

    /** @param list<mixed> $cells */
    private static function row(Writer $writer, array $cells): void
    {
        // Un texto que empieza con «=» no es una fórmula: OpenSpout lo tomaría por una
        $writer->addRow(Row::fromValues(array_map(fn (mixed $v): string|int|float => match (true) {
            is_int($v) => $v,
            // «15.5 de 20»: solo el número, para poder promediarlo
            is_string($v) && preg_match('/^(\d+(?:\.\d+)?) de \d+$/', $v, $m) === 1 => (float) $m[1],
            is_string($v) => preg_match('/^[=+\-@\t\r]/', $v) === 1 ? "'$v" : $v,
            default => '',
        }, $cells)));
    }
}
