<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application;

use App\Modules\Billing\Application\Contracts\ActiveStudents;
use App\Shared\Files\ListSheet;
use Illuminate\Database\Connection;
use stdClass;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

final class StudentMonths implements ActiveStudents
{
    private const int MOST = 24;

    private const array NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

    public function months(Connection $db, string $tenant): array
    {
        return array_values(array_map(fn (stdClass $m): array => ['month' => (string) $m->month, 'students' => (int) $m->students, 'unnamed' => (int) $m->unnamed], $db->select(
            "select to_char(m.month, 'YYYY-MM') as month, app.month_total(?, m.month) as students,
                    coalesce((select g.people from student_months_gone g where g.tenant_id = ? and g.month = m.month), 0) as unnamed
               from (select month from student_months where tenant_id = ? union select month from student_months_gone where tenant_id = ? union select date_trunc('month', app.plan_today(?))::date) m order by 1 desc limit ".self::MOST, [$tenant, $tenant, $tenant, $tenant, $tenant])));
    }

    public function sheet(Connection $db, string $tenant, string $month): BinaryFileResponse
    {
        $rows = $db->select('select u.last_name, u.first_name, p.student_code, u.email from app.month_students(?, ?::date) as m(id) join users u on u.tenant_id = ? and u.id = m.id
            left join learner_profiles p on p.tenant_id = u.tenant_id and p.user_id = u.id order by lower(u.last_name), lower(u.first_name), u.id', [$tenant, "$month-01", $tenant]);
        $gone = (int) $db->table('student_months_gone')->where('tenant_id', $tenant)->where('month', "$month-01")->value('people');
        $name = $db->table('tenants')->where('id', $tenant)->value('name');

        return ListSheet::download("alumnos-activos-$month.xlsx", 'Alumnos que entraron en '.self::NAMES[(int) substr($month, 5) - 1].' de '.substr($month, 0, 4),
            [['Institución', is_string($name) ? $name : ''], ['Alumnos', count($rows) + $gone], ...($gone === 0 ? [] : [['Ya eliminados, sin nombre', $gone]])], ['Apellidos', 'Nombres', 'Código', 'Correo'],
            array_map(fn (stdClass $r): array => [$r->last_name, $r->first_name, $r->student_code, $r->email], $rows));
    }
}
