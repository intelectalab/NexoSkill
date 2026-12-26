<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

/** Cada acción de la auditoría dicha en palabras. Empieza después del nombre de quien la hizo. */
final class AuditSentences
{
    public const array GROUPS = ['access' => 'Ingreso', 'people' => 'Personas', 'courses' => 'Cursos', 'grades' => 'Notas y certificados', 'questions' => 'Preguntas y simulacros', 'sales' => 'Ventas', 'institution' => 'Institución'];

    /** @var array<string, array{string, string}> grupo y frase */
    public const array ALL = [
        'person.activated' => ['access', 'activó su cuenta'],
        'person.password_reset' => ['access', 'eligió otra contraseña con un enlace'],
        'person.password_changed' => ['access', 'cambió su contraseña'],
        'person.phone_linked' => ['access', 'vinculó su teléfono'],
        'person.access_renewed' => ['access', 'dio un acceso nuevo a {person}'],
        'person.phone_forgotten' => ['access', 'quitó el teléfono de {person}, para que vincule otro'],
        'classroom.opened' => ['access', 'abrió el ingreso con dibujos de un aula'],
        'classroom.closed' => ['access', 'cerró el ingreso con dibujos de un aula'],

        'person.created' => ['people', 'agregó a {person}'],
        'person.signed_up' => ['people', 'creó su propia cuenta: {person}'],
        'person.updated' => ['people', 'cambió los datos de {person}'],
        'person.suspended' => ['people', 'suspendió la cuenta de {person}'],
        'person.reactivated' => ['people', 'reactivó la cuenta de {person}'],
        'person.authorized' => ['people', 'registró la autorización del apoderado de {person}'],
        'person.authorization_withdrawn' => ['people', 'retiró la autorización del apoderado de {person}'],
        'guests.link_opened' => ['people', 'compartió un curso con un enlace para invitados, hasta el {until}'],
        'guests.link_closed' => ['people', 'cerró un enlace para invitados'],
        'presentation.opened' => ['courses', 'presentó «{course}» a {institution}'],
        'presentation.closed' => ['courses', 'retiró la presentación de «{course}» a {institution}'],
        'transfer.asked' => ['courses', 'pidió llevar {count} cursos o bancos a su institución'],
        'transfer.accepted' => ['courses', 'aceptó traer {count} cursos o bancos de la cuenta personal de {person}'],
        'transfer.rejected' => ['courses', 'no aceptó traer {count} cursos o bancos de la cuenta personal de {person}'],
        'person.role_changed' => ['people', 'dio a {person} el rol «{name}»'],
        'family.linked' => ['people', 'agregó a {student} en la cuenta de {person}'],
        'family.confirmed' => ['people', 'confirmó que {person} puede ver lo de {student}'],
        'family.unlinked' => ['people', 'quitó a {student} de la cuenta de {person}'],
        'role.created' => ['people', 'creó el rol «{name}»'],
        'role.updated' => ['people', 'cambió el rol «{name}»'],
        'role.deleted' => ['people', 'eliminó el rol «{name}»'],
        'group.created' => ['people', 'creó la sección «{name}»'],
        'group.renamed' => ['people', 'cambió el nombre de una sección a «{name}»'],
        'group.deleted' => ['people', 'eliminó la sección «{name}»'],

        'course.published' => ['courses', 'publicó el curso «{course}»'],
        'course.copied' => ['courses', 'creó el curso «{course}» desde «{from}»'],
        'course.date_moved' => ['courses', 'cambió la fecha de «{name}»'],
        'course.reminders_on' => ['courses', 'encendió los recordatorios de «{course}»'],
        'course.reminders_off' => ['courses', 'apagó los recordatorios de «{course}»'],
        'course.archived' => ['courses', 'archivó el curso «{course}»'],
        'course.restored' => ['courses', 'sacó del archivo el curso «{course}»'],
        'course.enrolled' => ['courses', 'inscribió en «{course}» (alumnos: {students})'],
        'course.unenrolled' => ['courses', 'retiró a {student} de «{course}»'],
        'path.saved' => ['courses', 'guardó la ruta «{name}»'],
        'path.deleted' => ['courses', 'eliminó la ruta «{name}»'],
        'schedule.changed' => ['courses', 'cambió el horario de {person}'],
        'announcement.published' => ['courses', 'publicó el anuncio «{name}»'],
        'announcement.removed' => ['courses', 'retiró el anuncio «{name}»'],

        'course.weights_changed' => ['grades', 'cambió cuánto vale cada nota en «{course}»'],
        'grade.changed' => ['grades', 'cambió la nota de {person} en «{name}»'],
        'task.extended' => ['grades', 'le dio más plazo a {person} en «{name}»'],
        'exam.exception' => ['grades', 'cambió el tiempo, los intentos o la fecha de {person} en «{name}»'],
        'exam.closed' => ['grades', 'cerró el examen de {person} en «{name}». Motivo: {reason}'],
        'exam.code' => ['grades', 'cambió la clave de «{name}»'],
        'certificate.revoked' => ['grades', 'anuló un certificado. Motivo: {reason}'],
        'certificate.template_saved' => ['grades', 'guardó la plantilla de certificado «{name}»'],
        'certificate.template_deleted' => ['grades', 'quitó la plantilla de certificado «{name}»'],
        'institution.grade_scale_changed' => ['grades', 'cambió la escala de notas'],
        'institution.substitute_rule_changed' => ['grades', 'cambió la regla del sustitutorio'],

        'question.published' => ['questions', 'publicó una pregunta'],
        'question.archived' => ['questions', 'archivó una pregunta'],
        'question.imported' => ['questions', 'importó preguntas al banco (cantidad: {count})'],
        'mock.published' => ['questions', 'publicó el simulacro «{name}»'],
        'mock.withdrawn' => ['questions', 'retiró el simulacro «{name}»'],

        'sale.registered' => ['sales', 'registró la venta de «{name}» a {student}'],
        'sale.confirmed' => ['sales', 'confirmó el pago de la orden {name}'],
        'sale.rejected' => ['sales', 'no aceptó el pago de la orden {name}. Motivo: {reason}'],
        'sale.annulled' => ['sales', 'anuló la orden {name}. Motivo: {reason}'],
        'sale.price_changed' => ['sales', 'puso el curso «{name}» a S/ {price}'],
        'sale.trial_started' => ['sales', 'empezó a probar gratis el curso «{name}»'],
        'sale.bundle_saved' => ['sales', 'guardó el paquete «{name}» a S/ {price}'],
        'sale.plan_saved' => ['sales', 'guardó el plan por mes «{name}» a S/ {price}'],
        'sale.plan_cancelled' => ['sales', 'dejó de renovar el plan «{name}» de {student}'],
        'sale.coupon_saved' => ['sales', 'guardó el cupón {name}, de {percent} %'],
        'sale.overdue_changed' => ['sales', 'cambió qué pasa cuando vence una cuota'],
        'sale.web_opened' => ['sales', 'publicó la página de cursos y precios'],
        'sale.web_closed' => ['sales', 'cerró la página de cursos y precios'],
        'sale.lead_deleted' => ['sales', 'borró los datos de un prospecto'],
        'sale.company_saved' => ['sales', 'guardó los datos de la empresa «{name}»'],
        'sale.company_deleted' => ['sales', 'eliminó la empresa «{name}»'],
        'sale.company_enrolled' => ['sales', 'inscribió a trabajadores de «{company}» en «{name}» (cantidad: {count})'],
        'sale.company_worker_removed' => ['sales', 'quitó a {student} de lo que «{company}» contrató: «{name}»'],
        'sale.company_paid' => ['sales', 'confirmó que «{company}» pagó «{name}»'],
        'sale.part_moved' => ['sales', 'cambió al {due} la fecha de la orden {name}. Motivo: {reason}'],
        'sale.part_dropped' => ['sales', 'dejó de cobrar la orden {name}. Motivo: {reason}'],
        'sale.part_unpaid' => ['sales', 'quitó el pago de la orden {name}. Motivo: {reason}'],
        'sale.company_charge_moved' => ['sales', 'cambió al {due} la fecha de «{name}» de «{company}». Motivo: {reason}'],
        'sale.company_charge_dropped' => ['sales', 'dejó de cobrar «{name}» a «{company}». Motivo: {reason}'],
        'sale.company_charge_unpaid' => ['sales', 'quitó el pago de «{name}» de «{company}». Motivo: {reason}'],
        'sale.company_worker_left' => ['sales', 'retiró a {student} de los cobros de «{company}»: «{name}»'],
        'sale.company_annulled' => ['sales', 'anuló «{name}», contratado por «{company}». Motivo: {reason}'],
        'sale.paid_online' => ['sales', 'pagó en línea la orden {name}'],
        'sale.paid_twice' => ['sales', 'pagó en línea la orden {name}, que ya estaba cerrada'],
        'sale.online_connected' => ['sales', 'conectó Culqi para cobrar en línea'],
        'sale.online_tested' => ['sales', 'conectó Culqi con llaves de prueba'],
        'sale.online_disconnected' => ['sales', 'desconectó Culqi: ya no se cobra en línea'],
        'sale.instructions_changed' => ['sales', 'cambió a dónde se paga'],

        'support.closed' => ['institution', 'cerró la consulta «{name}»'],
        'complaint.answered' => ['institution', 'respondió la reclamación {name}'],
        'campus.saved' => ['institution', 'guardó la sede «{name}»'],
        'campus.deleted' => ['institution', 'eliminó la sede «{name}»'],
        'institution.created' => ['institution', 'creó la institución'],
        'institution.signed_up' => ['institution', 'abrió el aula al confirmarse su registro'],
        'institution.updated' => ['institution', 'cambió los datos de la institución'],
        'institution.plan_set' => ['institution', 'puso el plan {plan}'],
        'institution.plan_paid' => ['institution', 'registró el pago del plan {plan}'],
        'institution.plan_payment_voided' => ['institution', 'anuló un pago del plan'],
        'institution.plan_change_announced' => ['institution', 'anunció un cambio en los límites del plan'],
        'institution.limit_granted' => ['institution', 'cambió un límite del plan'],
        'institution.limit_removed' => ['institution', 'quitó una excepción del plan'],
        'institution.suspended' => ['institution', 'suspendió la institución'],
        'institution.reactivated' => ['institution', 'reactivó la institución'],
        'institution.administrator_invited' => ['institution', 'invitó a un administrador'],
        'institution.administrator_phone_forgotten' => ['institution', 'quitó el teléfono de un administrador, para que vincule otro'],
        'institution.details_changed' => ['institution', 'cambió los datos de la institución o su ingreso'],
        'institution.web_published' => ['institution', 'publicó la página pública, {name}'],
        'institution.web_opened' => ['institution', 'encendió la página pública'],
        'institution.web_closed' => ['institution', 'apagó la página pública'],
        'institution.web_photo_changed' => ['institution', 'cambió la imagen de la página de cursos'],
        'institution.web_photo_removed' => ['institution', 'quitó la imagen de la página de cursos'],
        'training.area_saved' => ['people', 'guardó el área «{name}»'],
        'training.area_deleted' => ['people', 'eliminó el área «{name}»'],
        'training.members_added' => ['people', 'agregó personas al área «{name}»: {people}'],
        'training.member_removed' => ['people', 'quitó a {person} de su área'],
        'training.assigned' => ['courses', 'asignó el curso «{course}»'],
        'training.unassigned' => ['courses', 'dejó de asignar el curso «{course}»'],
        'training.reminded' => ['courses', 'recordó el curso «{course}» a quienes les falta: {people}'],
        'institution.appearance_changed' => ['institution', 'cambió la apariencia'],
        'institution.mail_changed' => ['institution', 'cambió el correo automático «{name}»'],
        'institution.mail_turned_on' => ['institution', 'encendió el correo automático «{name}»'],
        'institution.mail_turned_off' => ['institution', 'apagó el correo automático «{name}»'],
        'institution.reminders_changed' => ['institution', 'cambió cuándo se recuerda lo que está por cerrar'],
        'institution.setup_finished' => ['institution', 'terminó de crear el sitio'],
        'institution.logo_changed' => ['institution', 'cambió el logo'],
        'institution.logo_removed' => ['institution', 'quitó el logo'],
        'institution.template_changed' => ['institution', 'cambió la plantilla'],
        'institution.template_reset' => ['institution', 'volvió a la plantilla de su tipo'],
        'institution.entrance_changed' => ['institution', 'cambió el mensaje de la entrada'],
        'institution.entrance_photo_changed' => ['institution', 'cambió la foto de la entrada'],
        'institution.entrance_photo_removed' => ['institution', 'quitó la foto de la entrada'],
        'institution.welcome_changed' => ['institution', 'cambió la bienvenida del inicio'],
        'institution.welcome_photo_changed' => ['institution', 'cambió la imagen del inicio'],
        'institution.welcome_photo_removed' => ['institution', 'quitó la imagen del inicio'],
    ];

    /** @return list<string> */
    public static function actionsOf(string $group): array
    {
        return array_keys(array_filter(self::ALL, fn (array $a): bool => $a[0] === $group));
    }

    /** @param array<string, string> $values */
    public static function say(string $action, array $values): string
    {
        $text = self::ALL[$action][1] ?? 'hizo un cambio';

        return (string) preg_replace_callback('/\{(\w+)\}/', fn (array $m): string => $values[$m[1]] ?? '—', $text);
    }
}
