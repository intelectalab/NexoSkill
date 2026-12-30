<?php

declare(strict_types=1);

namespace App\Modules\Notices\Domain;

/** Los correos que salen solos: cuándo, qué dicen de fábrica y qué datos puede llevar cada uno. */
enum AutomaticMail: string
{
    case Welcome = 'WELCOME';
    case Enrolled = 'ENROLLED';
    case Due = 'DUE';
    case Grade = 'GRADE';
    case Paid = 'PAID';
    case Installment = 'INSTALLMENT';
    case Missed = 'MISSED';
    case Certificate = 'CERTIFICATE';

    public function name(): string
    {
        return match ($this) {
            self::Welcome => 'Bienvenida', self::Enrolled => 'Matrícula', self::Due => 'Algo está por cerrar', self::Grade => 'Nota publicada',
            self::Paid => 'Pago confirmado', self::Installment => 'Cuota por vencer', self::Missed => 'Te extrañamos', self::Certificate => 'Certificado',
        };
    }

    public function when(): string
    {
        return match ($this) {
            self::Welcome => 'Cuando se crea la cuenta', self::Enrolled => 'Cuando alguien queda inscrito', self::Due => 'Días antes del cierre', self::Grade => 'Al calificar',
            self::Paid => 'Al confirmar el pago', self::Installment => '3 días antes', self::Missed => '10 días sin entrar', self::Certificate => 'Al terminar un curso',
        };
    }

    /** @return array{subject: string, body: string} */
    public function usual(): array
    {
        [$subject, $body] = match ($this) {
            self::Welcome => ['Bienvenido a {institucion}, {nombre}', 'Ya puedes entrar a {institucion}. Toca el botón para crear tu contraseña.'],
            self::Enrolled => ['Ya estás en {curso}', 'Tu curso {curso} te espera. Empieza cuando quieras.'],
            self::Due => ['{actividad}: {cuando}', '{detalle}'],
            self::Grade => ['Ya tienes nota en {actividad}', 'Revisa tu nota y el comentario de tu docente.'],
            self::Paid => ['Recibimos tu pago', 'Confirmamos tu pago de {curso}.'],
            self::Installment => ['Tu cuota vence pronto', 'Tu próxima cuota de {curso} vence el {fecha}.'],
            self::Missed => ['{curso} sigue aquí', 'Te quedaste a mitad de camino. Retoma donde lo dejaste.'],
            self::Certificate => ['Tu certificado de {curso}', 'Felicitaciones, {nombre}. Ya puedes descargar tu certificado.'],
        };

        return ['subject' => $subject, 'body' => $body];
    }

    /** @return list<string> */
    public function variables(): array
    {
        return ['nombre', ...match ($this) {
            self::Welcome => [],
            self::Due => ['actividad', 'cuando', 'detalle'],
            self::Grade => ['actividad', 'curso'],
            self::Installment => ['curso', 'fecha'],
            default => ['curso'],
        }, 'institucion'];
    }

    /** @return array<string, string> datos de muestra, para ver cómo llega */
    public static function sample(): array
    {
        return ['nombre' => 'Camila', 'curso' => 'Circuitos eléctricos I', 'actividad' => 'Problemas resueltos', 'fecha' => '15 de marzo', 'cuando' => 'se cierra mañana a las 23:59',
            'detalle' => 'Es de Circuitos eléctricos I, tiene 10 preguntas y todavía no lo empiezas. A tu grupo le toma unos 40 minutos.'];
    }

    public function startsOn(): bool
    {
        return $this !== self::Missed;
    }

    /** El de bienvenida lleva el enlace para entrar: sin él nadie podría crear su contraseña. */
    public function canStop(): bool
    {
        return $this !== self::Welcome;
    }

    public function isAboutSales(): bool
    {
        return $this === self::Paid || $this === self::Installment;
    }
}
