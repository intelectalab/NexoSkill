<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Agenda\Domain\Events\ExcuseDecided;
use App\Modules\Agenda\Domain\Events\ExcuseSent;
use App\Modules\Agenda\Domain\Events\ReminderCame;
use App\Modules\Ai\Domain\Events\CourseWritten;
use App\Modules\Ai\Domain\Events\CreditNews;
use App\Modules\Ai\Domain\Events\StudentAtRisk;
use App\Modules\Assessment\Domain\Events\DeadlineExtended;
use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Assessment\Domain\Events\MissingWritten;
use App\Modules\Billing\Domain\Events\PlanNews;
use App\Modules\Certificates\Domain\Events\CertificateIssued;
use App\Modules\Certificates\Domain\Events\CertificateRevoked;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Courses\Domain\Events\ItemMoved;
use App\Modules\Courses\Domain\Events\MaterialShared;
use App\Modules\Courses\Domain\Events\SeatOffered;
use App\Modules\Courses\Domain\Events\StudentsEnrolled;
use App\Modules\Identity\Application\Contracts\Guardianship;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Identity\Domain\Events\GuardianConfirmed;
use App\Modules\Kinder\Domain\Events\DaySent;
use App\Modules\Messages\Domain\Events\MessageSent;
use App\Modules\MockExams\Domain\Events\MockMoved;
use App\Modules\MockExams\Domain\Events\MockPublished;
use App\Modules\Notices\Domain\AutomaticMail;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Questions\Domain\Events\ExamExcepted;
use App\Modules\Questions\Domain\Events\FilesRead;
use App\Modules\Questions\Domain\Events\LinksDown;
use App\Modules\Reports\Domain\Events\StudentReminded;
use App\Modules\Rewards\Domain\Events\BadgeEarned;
use App\Modules\Sales\Domain\Events\InstallmentDue;
use App\Modules\Sales\Domain\Events\LeadArrived;
use App\Modules\Sales\Domain\Events\LeadNeedsStaff;
use App\Modules\Sales\Domain\Events\MonthlyMoved;
use App\Modules\Sales\Domain\Events\OrderMoved;
use App\Modules\Sales\Domain\Events\PlanEnded;
use App\Modules\Support\Domain\Events\ComplaintFiled;
use App\Modules\Support\Domain\Events\QuestionAnswered;
use App\Modules\Support\Domain\Events\TicketNeedsStaff;
use App\Modules\Teachers\Domain\Events\PresentationAnswered;
use App\Modules\Teachers\Domain\Events\TransferMoved;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Modules\Training\Domain\Events\AreaBehind;
use App\Modules\Training\Domain\Events\CourseAssigned;
use App\Modules\Training\Domain\Events\TrainingDue;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Lo que le pasa a un alumno y vale la pena que sepa. El correo no lleva la nota: se ve al entrar. */
final readonly class WhenToNotify
{
    public function __construct(private Notifier $notifier, private CourseDirectory $courses, private StudentDirectory $people, private Guardianship $families, private TenantContext $context, private CourseStanding $standing) {}

    public function graded(GradeChanged|AnswersGraded $event): void
    {
        $title = $this->courses->items([$event->itemId])[$event->itemId]['title'] ?? 'tu actividad';
        $how = $event instanceof GradeChanged ? $event->how : 'GRADED';
        [$subject, $body] = match ($how) {
            'RETURNED' => ["Tienes algo que corregir en «{$title}»", 'Tu docente te devolvió la tarea con un comentario. Corrígela y envíala de nuevo.'],
            'CHANGED' => ["Tu nota de «{$title}» cambió", 'Tu docente la cambió. Mírala en la actividad.'],
            default => ["Ya tienes nota en «{$title}»", 'Tu docente la calificó. Mira tu nota y su comentario.'],
        };
        $this->notifier->send([$event->studentId], 'GRADE', $subject, $body, "/cursos/{$event->courseId}/{$event->itemId}", 'grade:'.Str::uuid(),
            // Devolverla o corregir la nota no es publicarla: eso siempre se avisa
            mail: in_array($how, ['RETURNED', 'CHANGED'], true) ? null : AutomaticMail::Grade, values: ['actividad' => $title, 'curso' => $this->courses->lastPublished($event->courseId)['course']['title'] ?? '']);
    }

    /** Por una compra, un plan o una asignación ya le llega otro aviso. */
    public function enrolled(StudentsEnrolled $event): void
    {
        if (in_array($event->how, ['person', 'list', 'group', 'company', 'wait'], true)) {
            $this->notifier->send($event->studentIds, 'COURSE', "Ya estás en «{$event->courseTitle}»", $event->how === 'wait' ? 'Se liberó un cupo y te tocaba. Empieza cuando quieras.' : 'Empieza cuando quieras.', "/cursos/{$event->courseId}", "enrolled:{$event->courseId}:".now()->toDateString(),
                mail: AutomaticMail::Enrolled, values: ['curso' => $event->courseTitle]);
        }
    }

    /** Uno por turno: si vuelve a esperar otro día, se le avisa otra vez. */
    public function seat(SeatOffered $event): void
    {
        $this->notifier->send([$event->studentId], 'COURSE', "Hay un cupo en «{$event->courseTitle}»", 'Lo estabas esperando. No queda reservado: tómalo antes de que lo haga otra persona.', '/catalogo', "seat:{$event->courseId}:".now()->toDateString());
    }

    /** Uno por publicación, no uno por archivo. */
    public function material(MaterialShared $event): void
    {
        $this->notifier->send($this->courses->students($event->courseId), 'COURSE', "Hay material nuevo en «{$event->courseTitle}»", Str::limit(implode(' · ', $event->titles), 180), "/cursos/{$event->courseId}", 'material:'.Str::uuid(), email: false);
    }

    public function certificate(CertificateIssued|CertificateRevoked $event): void
    {
        $event instanceof CertificateIssued
            ? $this->notifier->send([$event->studentId], 'CERTIFICATE', $event->finished ? "Terminaste «{$event->courseTitle}»" : "Recibiste un certificado de «{$event->courseTitle}»", 'Tu certificado ya está listo. Puedes verlo y descargarlo.', "/certificado/{$event->code}", "certificate:{$event->code}", mail: AutomaticMail::Certificate, values: ['curso' => $event->courseTitle])
            : $this->notifier->send([$event->studentId], 'CERTIFICATE', "Se anuló tu certificado de «{$event->courseTitle}»", "Motivo: {$event->reason}", '/certificados', "revoked:{$event->code}");
    }

    public function reminded(StudentReminded $event): void
    {
        $this->notifier->send([$event->studentId], 'REMINDER', "Tu docente te espera en «{$event->courseTitle}»", 'Entra y sigue desde donde lo dejaste. Si algo te detiene, pregúntale.', "/cursos/{$event->courseId}", 'reminded:'.Str::uuid());
    }

    /** Lo escribe el docente: se manda tal cual. */
    public function missing(MissingWritten $event): void
    {
        $this->notifier->send($event->studentIds, 'DATE', "Te falta entregar «{$event->title}»", $event->text, "/cursos/{$event->courseId}/{$event->itemId}", 'missing:'.Str::uuid(), action: 'Continuar');
    }

    public function badge(BadgeEarned $event): void
    {
        $this->notifier->send([$event->studentId], 'BADGE', "Ganaste la insignia «{$event->name}»", 'Mírala junto con las demás en tus insignias.', '/mi-ruta/retos/insignias', "badge:{$event->badgeId}", email: false);
    }

    /** A la familia, que ya puede mirar; al alumno, quién lo mira. */
    public function guardian(GuardianConfirmed $event): void
    {
        $this->notifier->send([$event->guardianId], 'FAMILY', "Ya puedes ver cómo va {$event->studentName}", 'La institución confirmó tu cuenta. Entra para ver sus notas, su asistencia y lo que tiene por entregar.', '/', 'family:'.Str::uuid());
        $this->notifier->send([$event->studentId], 'FAMILY', "{$event->guardianName} puede ver tu avance", 'La institución le dio acceso a tus notas, tu asistencia y lo que tienes por entregar. Si no es correcto, avísale a la institución.', '/', 'family:'.Str::uuid(), email: false);
    }

    /** El motivo no va en el correo: puede ser de salud. */
    public function excuse(ExcuseSent $event): void
    {
        $teachers = $this->context->elevate(fn (): array => array_keys($this->courses->teachers([$event->courseId])));
        $this->notifier->send($teachers, 'FAMILY', "Justificaron una falta de {$this->name($event->studentId)}", 'Su familia mandó el motivo de la falta del '.self::date($event->date).'. Ábrela en la asistencia del curso para aceptarla o no.',
            "/cursos/{$event->courseId}", 'excuse:'.Str::uuid(), email: false);
    }

    public function excuseDecided(ExcuseDecided $event): void
    {
        $date = self::date($event->date);
        $event->accepted
            ? $this->notifier->send([$event->guardianId], 'FAMILY', "La falta del $date quedó justificada", "El docente de {$this->name($event->studentId)} aceptó el motivo.", '/asistencia', 'excuse:'.Str::uuid())
            : $this->notifier->send([$event->guardianId], 'FAMILY', "La falta del $date sigue sin justificar", "El docente de {$this->name($event->studentId)} no aceptó el motivo. Puedes escribirle o mandar otro.", '/asistencia', 'excuse:'.Str::uuid());
    }

    public function day(DaySent $event): void
    {
        $this->notifier->send(array_keys($this->families->familiesOf($event->studentIds)), 'FAMILY', 'Ya está la agenda del '.self::date($event->day), 'Mira cómo comió, cómo descansó y qué cuenta su docente.', '/agenda', "day:{$event->courseId}:{$event->day}", email: false);
    }

    /** El correo no lleva el mensaje: se lee al entrar. */
    public function message(MessageSent $event): void
    {
        $this->notifier->send($event->to, 'MESSAGE', "{$event->from} te escribió", "Es sobre {$event->studentName}. Entra para leerlo y responder.", "/mensajes/{$event->threadId}", "message:{$event->messageId}");
    }

    public function ticket(TicketNeedsStaff $event): void
    {
        $title = match ($event->why) {
            'NEW' => "{$event->from} hizo una consulta",
            'REPLY' => "{$event->from} respondió su consulta",
            'ASSIGNED' => "Te asignaron el ticket {$event->code}",
            'MENTION' => "Te mencionaron en el ticket {$event->code}",
            'WARN' => "El ticket {$event->code} está por vencer",
            'LATE' => "Se venció el ticket {$event->code}",
            'VERY_LATE' => "El ticket {$event->code} sigue vencido",
        };
        $this->notifier->send($event->to ?: $this->people->administratorsWho('support.manage'), 'SUPPORT', $title, $event->subject, "/soporte/{$event->ticketId}", 'support:'.Str::uuid(), email: ! in_array($event->why, ['NEW', 'REPLY'], true));
    }

    /** El correo no lleva la respuesta: se lee al entrar. */
    public function answered(QuestionAnswered $event): void
    {
        $this->notifier->send([$event->authorId], 'SUPPORT', $event->solved ? 'Resolvieron tu consulta' : 'Respondieron tu consulta',
            "«{$event->subject}». ".($event->solved ? 'Entra para leer la respuesta y calificarla.' : 'Entra para leer la respuesta.'), "/ayuda/{$event->ticketId}", 'support:'.Str::uuid());
    }

    public function plan(PlanNews $event): void
    {
        // En la cuenta personal de un docente no hay administración: es su dueño
        $this->notifier->send($this->people->administratorsWho('institution.manage') ?: $this->people->withRole('TEACHER'), 'PLAN', $event->title, $event->body, '/plan-y-consumo', $event->key, severity: $event->severity, action: 'Ver mi plan');
    }

    public function credits(CreditNews $event): void
    {
        $to = $this->context->elevate(fn (): array => $this->people->administratorsWho('institution.manage') ?: $this->people->withRole('TEACHER'));
        $this->notifier->send($to, 'CREDITS', $event->title, $event->body, '/creditos-ia', $event->key, severity: $event->severity, action: 'Ver los créditos');
    }

    /** Lo que un alumno le escribió a la IA puede ser una señal de riesgo. Dice quién, dónde y cuándo; nunca qué escribió. Sale también de noche. */
    public function risk(StudentAtRisk $event): void
    {
        $this->context->elevate(function () use ($event): void {
            $who = $this->people->describe([$event->studentId])[$event->studentId] ?? ['first_name' => 'Un alumno', 'last_name' => ''];
            $course = $event->courseId === null ? null : ($this->courses->titles([$event->courseId])[$event->courseId] ?? null);
            $at = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'));
            $this->notifier->send($event->to, 'RISK', 'Un alumno puede necesitar ayuda', trim("{$who['first_name']} {$who['last_name']}").' escribió en la ayuda con IA'.($course === null ? '' : " del curso «{$course}»")
                .", el {$at->format('d/m/Y')} a las {$at->format('H:i')}, algo que puede ser una señal de riesgo. La IA no respondió: vio el mensaje de apoyo. Habla con esta persona cuanto antes.",
                // Si escribe varias veces seguidas, llega un aviso por hora; en el registro quedan todas
                '/creditos-ia/limites', "ai-risk:{$event->studentId}:{$at->format('Y-m-d-H')}", severity: 'URGENT', action: 'Ver los avisos', night: true);
        });
    }

    /** A quien pidió un curso con IA: ya puede volver por él. */
    public function written(CourseWritten $event): void
    {
        $this->notifier->send([$event->userId], 'CREDITS', $event->ready === $event->total ? "Tu curso «{$event->title}» está escrito" : "Tu curso «{$event->title}» quedó a medias",
            $event->ready === $event->total ? 'Ábrelo para revisarlo. Tus alumnos no ven nada hasta que lo apruebes.' : "Se escribieron {$event->ready} de {$event->total} temas. Los demás no se cobraron.", '/cursos/crear-con-ia', 'ai-course:'.$event->key, email: false, severity: $event->ready === $event->total ? 'SUCCESS' : 'WARNING');
    }

    /** A quien subió sus archivos de preguntas y se fue a otra cosa. */
    public function filesRead(FilesRead $event): void
    {
        $all = $event->read + $event->failed;
        $this->notifier->send([$event->userId], 'QUESTIONS', $all === 1 ? 'Terminamos de leer tu archivo de preguntas' : "Terminamos de leer tus $all archivos de preguntas",
            ($event->failed === 0 ? '' : ($event->failed === 1 ? '1 no se pudo leer. ' : "$event->failed no se pudieron leer. ")).'Revisa cómo llegaron y guárdalas en tu banco.', $event->courseId === null ? '/banco' : "/cursos/{$event->courseId}/banco", 'files-read:'.$event->batchId,
            email: false, severity: $event->failed === 0 ? 'SUCCESS' : 'WARNING', action: 'Ver cómo llegaron');
    }

    /** A quien escribió las preguntas, antes de que un alumno encuentre el hueco. */
    public function linksDown(LinksDown $event): void
    {
        $n = count($event->links);
        $urls = array_keys($event->links);
        sort($urls);
        $list = implode("\n", array_map(fn (string $url, string $stem): string => "- «{$stem}»: ".parse_url($url, PHP_URL_HOST), array_keys(array_slice($event->links, 0, 5)), array_slice($event->links, 0, 5)));
        $this->notifier->send([$event->userId], 'QUESTIONS', $n === 1 ? 'Un audio o video enlazado dejó de funcionar' : "$n audios o videos enlazados dejaron de funcionar",
            "Se borró o se hizo privado en su sitio, y tus alumnos ya no lo pueden ver. Cámbialo o súbelo en estas preguntas:\n$list".($n > 5 ? "\ny ".($n - 5).' más.' : ''),
            $event->courseId === null ? '/banco' : "/cursos/{$event->courseId}/banco", 'links-down:'.md5(implode('|', $urls)).':'.now()->format('Y-m'), email: false, severity: 'WARNING', action: 'Ver mis preguntas');
    }

    /** A la administración, que un docente quiere traer sus cursos; al docente, en qué quedó. */
    public function transfer(TransferMoved $event): void
    {
        $several = $event->total === 1 ? '1 curso o banco' : "{$event->total} cursos o bancos";
        [$title, $body, $path] = match ($event->to) {
            'ASKED' => ["{$event->teacher} quiere traer sus cursos", "Son $several que armó en su cuenta personal. Se copian sin alumnos ni notas, y tú decides si entran.", '/traslados'],
            'REJECTED' => ['La administración no aceptó traer tus cursos', 'Conversa con ella si crees que fue un error. En tu cuenta personal siguen igual.', '/cursos'],
            default => [$event->done === $event->total ? 'Tus cursos ya se copiaron' : ($event->done === 0 ? 'No se pudieron copiar tus cursos' : 'Se copió una parte de tus cursos'),
                $event->personal ? 'Mira qué pasó y qué quedó pendiente.' : 'Llegaron ocultos: revísalos y muéstralos cuando quieras.', $event->personal ? '/llevar-cursos' : '/cursos'],
        };
        $to = $event->personId === null ? $this->context->elevate(fn (): array => $this->people->administratorsWho('courses.edit')) : [$event->personId];
        $this->notifier->send($to, 'TRANSFER', $title, $body, $path, "transfer:{$event->id}:{$event->to}", severity: $event->to === 'DONE' && $event->done > 0 ? 'SUCCESS' : 'INFO');
    }

    /** Al docente: su presentación dio resultado. */
    public function presented(PresentationAnswered $event): void
    {
        $this->notifier->send([$event->teacherId], 'PRESENTATION', 'Tu institución pidió información', "{$event->name}, de {$event->institution}, ".($event->wants === 'TRIAL' ? 'quiere probar NexoSkill 30 días.' : 'pidió una demostración.').' Nos ponemos en contacto con esa persona.', '/presentar', "presentation:{$event->presentationId}", severity: 'SUCCESS');
    }

    public function complaint(ComplaintFiled $event): void
    {
        $this->notifier->send($this->people->administratorsWho('support.manage'), 'COMPLAINT', "Llegó la reclamación {$event->code}", 'Respóndela a más tardar el '.self::date($event->dueOn).'.', '/reclamaciones', "complaint:{$event->code}");
    }

    /** A la institución, que alguien avisó un pago; a quien compró, qué pasó con el suyo. */
    public function sale(OrderMoved $event): void
    {
        $key = 'sale:'.Str::uuid();
        if ($event->to === 'REVIEW') {
            $this->notifier->send($this->context->elevate(fn (): array => $this->people->administratorsWho('sales.manage')), 'SALE', "{$this->context->elevate(fn (): string => $this->name($event->studentId))} avisó que pagó", "«{$event->title}», orden {$event->number}. Revisa que el pago haya llegado y confírmalo.", '/ventas', $key);

            return;
        }
        if ($event->to === 'EXTRA') {
            $this->notifier->send($this->context->elevate(fn (): array => $this->people->administratorsWho('sales.manage')), 'SALE', "Revisa el pago en línea de la orden {$event->number}: no abrió nada", "Es de «{$event->title}». La orden ya estaba cerrada, o quien pagó dicta ese curso. Búscalo en la cuenta con la que cobras en línea, con el número {$event->reason} y devuélvelo si no corresponde.", '/ventas', $key);

            return;
        }
        [$title, $body, $path] = match ($event->to) {
            'PAID' => $event->isPlan && $event->part === 1 ? ["Tu plan «{$event->title}» ya está activo", 'Elige tus cursos en «Mis compras».', '/catalogo/compras'] : ($event->part > 1 ? [$event->online ? "Recibimos tu pago de «{$event->title}»" : "Confirmaron tu pago de «{$event->title}»", "Es la orden {$event->number}.", '/catalogo/compras']
                : ["Ya puedes entrar a «{$event->title}»", $event->online ? "Tu pago en línea de la orden {$event->number} se hizo bien." : "La institución confirmó tu pago de la orden {$event->number}.", '/cursos']),
            'MOVED' => ["Cambió la fecha de {$event->title}", (string) $event->reason, '/catalogo/compras'],
            'FORGIVEN' => ["Ya no se te cobra {$event->title}", "Motivo: {$event->reason}", '/catalogo/compras'],
            'UNPAID' => ["Se quitó el pago de {$event->title}", "Motivo: {$event->reason} Está otra vez por pagar. Tu avance se guarda.", '/catalogo/compras'],
            'REJECTED' => ["No encontramos tu pago de «{$event->title}»", "Motivo: {$event->reason} Revisa el número de operación y envíalo otra vez.", '/catalogo/compras'],
            default => ["Se anuló tu compra de «{$event->title}»", "Motivo: {$event->reason}", '/catalogo/compras'],
        };
        $this->notifier->send([$event->studentId], 'SALE', $title, $body, $path, $key, mail: $event->to === 'PAID' ? AutomaticMail::Paid : null, values: ['curso' => $event->title]);
    }

    /** Alguien dejó sus datos en la página de cursos. */
    public function lead(LeadArrived $event): void
    {
        $admins = $this->context->elevate(fn (): array => $this->people->administratorsWho('sales.manage'));
        $this->notifier->send($admins, 'SALE', "{$event->name} quiere información", $event->interest === null ? 'Dejó sus datos en tu página de cursos.' : "Le interesa «{$event->interest}».", "/ventas/prospectos/{$event->leadId}", "lead:{$event->leadId}");
    }

    public function leadStaff(LeadNeedsStaff $event): void
    {
        $this->notifier->send($event->to, 'SALE', $event->why === 'MENTION' ? 'Te mencionaron en un interesado' : 'Te asignaron un interesado', $event->lead, "/ventas/prospectos/{$event->leadId}", 'lead:'.Str::uuid());
    }

    /** Una vez antes de que venza y otra si ya venció. */
    public function installment(InstallmentDue $event): void
    {
        $day = self::date($event->dueOn);
        $money = LocalMoney::write(...);
        if ($event->name !== null) {
            $what = "{$event->name} de «{$event->title}»";
            $body = "Son {$money((string) $event->amount)}.".($event->opens === [] ? '' : ' Con este pago se abre '.implode(', ', array_map(fn (string $m): string => "«{$m}»", $event->opens)).'.').($event->late ? " Venció el $day. Conservas lo que ya abriste. Si ya pagaste, avísalo en «Mis compras»." : " Vence el $day. En «Mis compras» ves cómo pagar.");
            $when = $event->late ? 'late' : ($event->today ? 'today' : 'soon');
            $this->notifier->send([$event->studentId], 'SALE', match ($when) {
                'late' => "Venció $what", 'today' => "Hoy vence $what", default => "Pronto vence $what"
            }, $body, '/catalogo/compras', "installment:{$event->orderId}:{$event->dueOn}:$when".($event->byHand ? ':'.now()->toDateString() : ''), mail: $when === 'soon' ? AutomaticMail::Installment : null, values: ['curso' => $event->title, 'fecha' => $day]);

            return;
        }
        $what = $event->parts === 1 ? "el pago de este mes de «{$event->title}»" : "la cuota {$event->part} de {$event->parts} de «{$event->title}»";
        $this->notifier->send([$event->studentId], 'SALE', $event->late ? "Venció $what" : "Pronto vence $what", $event->late ? "Venció el $day. Si ya pagaste, avísalo en «Mis compras»." : "Vence el $day. En «Mis compras» ves cómo pagar.", '/catalogo/compras', "installment:{$event->orderId}:".($event->late ? 'late' : 'soon'),
            mail: $event->late ? null : AutomaticMail::Installment, values: ['curso' => $event->title, 'fecha' => $day]);
    }

    /** Lo que se paga cada mes. Va solo a quien paga: en un colegio, a la familia. */
    public function monthly(MonthlyMoved $event): void
    {
        $what = $event->name.($event->child === null ? '' : ", de {$event->child}");
        $day = self::date($event->dueOn);
        $money = LocalMoney::write(...);
        $stops = $event->stops === null ? '' : ' Si no se paga, tu acceso a los cursos queda en pausa desde el '.self::date($event->stops).'. Tus notas y tu avance se conservan.';
        [$title, $body] = match ($event->what) {
            'SOON' => ["Pronto vence: $what", "Son {$money($event->amount)}. Vence el $day."],
            'TODAY' => ["Hoy vence: $what", "Son {$money($event->amount)}.$stops"],
            'LATE' => ["Venció: $what", "Son {$money($event->amount)}. Venció el $day.$stops"],
            'PAID' => ["Pago recibido: $what", "Tu institución recibió {$money($event->amount)}. Queda en tu historial."],
        };
        $this->notifier->send($event->to, 'SALE', $title, $body, '/pagos', "monthly:{$event->chargeId}:".mb_strtolower($event->what), severity: $event->what === 'LATE' ? 'WARNING' : 'INFO');
    }

    public function planEnded(PlanEnded $event): void
    {
        $this->notifier->send([$event->studentId], 'SALE', "Terminó tu plan «{$event->title}»", ($event->unpaid ? 'No llegó el pago de este mes. ' : '').'Tu avance se guarda: si tomas un plan otra vez, sigues donde estabas.', '/catalogo', "plan:{$event->subscriptionId}:ended");
    }

    public function assigned(CourseAssigned $event): void
    {
        foreach (self::byDay($event->dueBy) as $day => $people) {
            $this->notifier->send($people, 'TRAINING', "Te toca el curso «{$event->courseTitle}»", ($event->required ? 'Es obligatorio. ' : 'Es recomendado. ').'Tienes hasta el '.self::date($day).'.', "/cursos/{$event->courseId}", "training:{$event->assignmentId}:assigned");
        }
    }

    public function training(TrainingDue $event): void
    {
        foreach (self::byDay($event->dueBy) as $day => $people) {
            $late = $event->why === 'BY_HAND';
            $title = match (true) {
                $event->renewal => "Vence tu curso «{$event->courseTitle}»",
                $event->why === 'TODAY' => "Hoy vence el plazo de «{$event->courseTitle}»",
                $late => "Te falta terminar «{$event->courseTitle}»",
                default => "Pronto vence el plazo de «{$event->courseTitle}»",
            };
            $body = $event->renewal ? 'Vale hasta el '.self::date($day).'. En tu inicio puedes llevarlo otra vez.' : 'La fecha límite es el '.self::date($day).'.';
            $this->notifier->send($people, 'TRAINING', $title, $body, $event->renewal ? '/' : "/cursos/{$event->courseId}", "training:{$event->assignmentId}:$day:{$event->why}".($late ? ':'.now()->toDateString() : ''));
        }
    }

    public function areaBehind(AreaBehind $event): void
    {
        $people = $event->missing === 1 ? 'falta 1 persona' : "faltan {$event->missing} personas";
        $this->notifier->send([$event->responsibleId], 'TRAINING', "En {$event->areaName} $people por terminar «{$event->courseTitle}»", 'Hoy es la fecha límite. Es obligatorio.', '/', "training:{$event->assignmentId}:{$event->areaId}:{$event->dueOn}:area");
    }

    /**
     * @param  array<string, string>  $dueBy
     * @return array<string, list<string>>
     */
    private static function byDay(array $dueBy): array
    {
        $days = [];
        foreach ($dueBy as $person => $day) {
            $days[$day][] = $person;
        }

        return $days;
    }

    private function name(string $id): string
    {
        $p = $this->people->describe([$id])[$id] ?? null;

        return $p === null ? '' : "{$p['first_name']} {$p['last_name']}";
    }

    private static function date(string $day): string
    {
        return Carbon::parse($day)->settings(['locale' => 'es'])->isoFormat('D [de] MMMM');
    }

    /** La fecha anterior y la nueva: con una sola, quien ya la tenía anotada no sabe qué cambió. */
    public function moved(ItemMoved|MockMoved $event): void
    {
        $isClass = $event->kind === 'CLASS';
        $verb = ['OPENS' => 'Se abre', 'CLOSES' => 'Se cierra', 'DUE' => 'Se entrega', 'CLASS' => 'Será'][$event->kind];
        $body = ($event->from === null ? '' : 'Antes: '.$this->moment($event->from).'. ')."$verb el ".$this->moment($event->to).'.';
        $path = $event instanceof MockMoved ? "/cursos/{$event->courseId}/simulacros" : "/cursos/{$event->courseId}/{$event->itemId}";
        $item = $event instanceof MockMoved ? null : array_column($this->standing->items([$event->courseId]), null, 'id')[$event->itemId] ?? null;
        $this->notifier->send($this->standing->among($item['groups'] ?? null, $this->courses->students($event->courseId)), 'DATE', ($isClass ? 'Cambió la hora de la clase' : 'Cambió la fecha de')." «{$event->title}»", $body, $path, 'moved:'.Str::uuid());
    }

    /** Solo la fecha: el motivo puede ser de salud y en un grupo lo leerían los demás. */
    public function extended(DeadlineExtended $event): void
    {
        $this->notifier->send($event->studentIds, 'DATE', "Tienes más plazo en «{$event->title}»", 'Antes: '.$this->moment($event->from).'. Ahora se entrega el '.$this->moment($event->to).'.', "/cursos/{$event->courseId}/{$event->itemId}", 'extended:'.Str::uuid(), action: 'Verlo');
    }

    public function excepted(ExamExcepted $event): void
    {
        $gets = array_filter([$event->percent > 0 ? "{$event->percent} % más de tiempo" : null, match ($event->attempts) {
            0 => null, 1 => '1 intento más', default => "{$event->attempts} intentos más"
        }]);
        $body = implode(' ', array_filter([$event->to === null ? null : ($event->from === null ? '' : 'Antes: '.$this->moment($event->from).'. ').'Ahora se cierra el '.$this->moment($event->to).'.', $gets === [] ? null : 'Tienes '.implode(' y ', $gets).'.']));
        $this->notifier->send($event->studentIds, 'DATE', $event->to === null ? "Cambió tu examen «{$event->title}»" : "Tienes otra fecha para «{$event->title}»", $body, "/cursos/{$event->courseId}/{$event->itemId}", 'excepted:'.Str::uuid(), action: 'Verlo');
    }

    public function remind(ReminderCame $event): void
    {
        $this->notifier->send([$event->userId], 'REMINDER', $event->title, 'Es un recordatorio que pusiste en tu calendario.', '/calendario', "reminder:{$event->id}:".now()->timestamp, email: false);
    }

    private function moment(string $at): string
    {
        $zone = (string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima');

        return Carbon::parse($at)->setTimezone($zone)->settings(['locale' => 'es'])->isoFormat('dddd D [de] MMMM [a las] HH:mm');
    }

    /** Ocultarlo y publicarlo otra vez no avisa de nuevo. */
    public function mock(MockPublished $event): void
    {
        $this->notifier->send($this->courses->students($event->courseId), 'MOCK', "Nuevo simulacro: «{$event->title}»",
            $event->open ? 'Ya lo puedes rendir.' : 'Mira cuándo empieza y qué áreas trae.', "/cursos/{$event->courseId}/simulacros", "mock:{$event->mockId}", email: false);
    }
}
