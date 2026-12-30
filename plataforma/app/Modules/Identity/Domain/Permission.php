<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/** Lo que un rol del personal puede tener o no. Alumnos y familias no tienen permisos que elegir. */
enum Permission: string
{
    case CreateCourses = 'courses.create';
    case EditCourses = 'courses.edit';
    case PublishCourses = 'courses.publish';
    case Enroll = 'courses.enroll';
    case Groups = 'groups.manage';
    case Attendance = 'attendance.take';
    case Calendar = 'calendar.edit';
    case Bank = 'bank.edit';
    case Exams = 'exams.manage';
    case Grades = 'grades.change';
    case Reports = 'reports.view';
    case Certificates = 'certificates.manage';
    case Rewards = 'rewards.manage';
    case Announcements = 'announcements.send';
    case Messages = 'messages.send';
    case Support = 'support.manage';
    case Sales = 'sales.manage';
    case People = 'people.manage';
    case Roles = 'roles.manage';
    case Institution = 'institution.manage';
    case Audit = 'audit.view';

    public function label(): string
    {
        return match ($this) {
            self::CreateCourses => 'Crear cursos',
            self::EditCourses => 'Editar los cursos',
            self::PublishCourses => 'Mostrar los cursos a los alumnos',
            self::Enroll => 'Inscribir y retirar alumnos',
            self::Groups => 'Crear secciones y elegir a sus alumnos',
            self::Attendance => 'Asistencia, faltas y agenda del aula',
            self::Calendar => 'Calendario y horarios',
            self::Bank => 'Banco de preguntas e imágenes',
            self::Exams => 'Crear y publicar simulacros',
            self::Grades => 'Calificar y cambiar notas',
            self::Reports => 'Ver avance, riesgo y reportes',
            self::Certificates => 'Certificados',
            self::Rewards => 'Retos e insignias',
            self::Announcements => 'Publicar anuncios',
            self::Messages => 'Escribir a las familias',
            self::Support => 'Atender consultas y reclamaciones',
            self::Sales => 'Vender cursos y confirmar pagos',
            self::People => 'Agregar y editar personas',
            self::Roles => 'Roles, permisos y cuentas de administradores',
            self::Institution => 'Apariencia, escala de notas y sedes',
            self::Audit => 'Ver la auditoría',
        };
    }

    public function group(): string
    {
        return match ($this) {
            self::CreateCourses, self::EditCourses, self::PublishCourses, self::Enroll, self::Groups, self::Attendance, self::Calendar => 'Cursos',
            self::Bank, self::Exams, self::Grades => 'Evaluación',
            self::Reports => 'Reportes',
            self::Certificates, self::Rewards => 'Reconocimientos',
            self::Announcements, self::Messages, self::Support => 'Comunicación',
            self::Sales => 'Ventas',
            self::People, self::Roles => 'Personas',
            self::Institution, self::Audit => 'Institución',
        };
    }

    /** Un docente nunca llega a estas pantallas, así que no se le ofrecen. */
    public function onlyAdministrators(): bool
    {
        return in_array($this, [self::Groups, self::Support, self::Sales, self::People, self::Roles, self::Institution, self::Audit], true);
    }

    /** @return list<self> */
    public static function for(Role $role): array
    {
        return match ($role) {
            Role::Administrator => self::cases(),
            Role::Teacher => array_values(array_filter(self::cases(), fn (self $p): bool => ! $p->onlyAdministrators())),
            default => [],
        };
    }
}
