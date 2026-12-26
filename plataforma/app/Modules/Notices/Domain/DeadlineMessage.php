<?php

declare(strict_types=1);

namespace App\Modules\Notices\Domain;

use DateTimeImmutable;

/** Escribe el aviso de lo que está por cerrar: cuándo, qué falta, cuánto toma y por dónde empezar. Nunca inventa ni regaña. */
final readonly class DeadlineMessage
{
    private const array DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

    private const array MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

    /** @param string $when «se cierra mañana a las 23:59» */
    private function __construct(public string $title, public string $body, public string $action, public string $when) {}

    public static function write(DeadlineFacts $f, DateTimeImmutable $now): self
    {
        $started = $f->done !== null && $f->done > 0;
        $you = $f->child === null;
        $when = self::when($f->due, $now);

        return new self(
            self::quote($f->title).($you ? '' : ", de {$f->child}").": $when",
            implode(' ', array_filter([
                self::state($f, $you),
                self::effort($f, $started, $you),
                $f->weakTopic === null || $started ? null : ($you ? 'Te' : 'Le')." conviene repasar antes «{$f->weakTopic}».",
                self::afterwards($f, $you),
            ])),
            match (true) {
                ! $you => 'Ver cómo va',
                $started => 'Continuar',
                $f->weakTopic !== null => 'Repasar primero',
                default => 'Empezar',
            },
            $when,
        );
    }

    /** Un título larguísimo no tapa lo demás. */
    public static function quote(string $title): string
    {
        return '«'.(mb_strlen($title) > 80 ? mb_substr($title, 0, 79).'…' : $title).'»';
    }

    /** La hora de cierre a medianoche confunde: se dice el día en que de verdad termina. */
    public static function when(DateTimeImmutable $due, DateTimeImmutable $now): string
    {
        $now = $now->setTimezone($due->getTimezone());
        $end = $due->format('H:i') === '00:00' ? $due->modify('-1 minute') : $due;
        $days = (int) $now->setTime(0, 0)->diff($end->setTime(0, 0))->format('%r%a');
        $hour = $end->format('H:i');

        return match (true) {
            $due <= $now => 'ya venció',
            $days === 0 => "se cierra hoy a las $hour",
            $days === 1 => "se cierra mañana a las $hour",
            $days < 7 => 'se cierra el '.self::DAYS[(int) $end->format('w')]." a las $hour",
            default => 'se cierra el '.self::day($end)." a las $hour",
        };
    }

    /** El día y la hora sin depender de cuándo se lee: «lunes 3 de marzo a las 23:59». */
    public static function exact(DateTimeImmutable $at): string
    {
        $end = $at->format('H:i') === '00:00' ? $at->modify('-1 minute') : $at;

        return self::DAYS[(int) $end->format('w')].' '.self::day($end).' a las '.$end->format('H:i');
    }

    private static function day(DateTimeImmutable $at): string
    {
        return $at->format('j').' de '.self::MONTHS[(int) $at->format('n') - 1];
    }

    private static function state(DeadlineFacts $f, bool $you): string
    {
        if ($f->kind === 'OTHER') {
            return "Es de {$f->course} y ".($you ? 'te falta completarlo.' : 'le falta completarlo.');
        }
        $begin = $you ? 'empiezas' : 'empieza';
        if ($f->done === null || $f->done === 0) {
            return $f->total === null ? "Es de {$f->course} y todavía no la $begin." : "Es de {$f->course}, tiene ".self::count($f->total, 'pregunta', 'preguntas')." y todavía no lo $begin.";
        }
        if ($f->total === null) {
            return ($you ? 'Tu' : 'Su')." entrega de {$f->course} está en borrador: falta enviarla.";
        }
        $left = max(0, $f->total - $f->done);

        return $left === 0
            ? ($you ? 'Ya respondiste' : 'Ya respondió')." todo en {$f->course}: solo falta enviarlo."
            : ($you ? 'Llevas' : 'Lleva')." {$f->done} de {$f->total} preguntas en {$f->course}. ".($you ? 'Te' : 'Le').($left === 1 ? ' falta 1.' : " faltan $left.");
    }

    private static function effort(DeadlineFacts $f, bool $started, bool $you): ?string
    {
        if ($f->minutes === null || $f->minutes < 1) {
            return null;
        }
        $minutes = $started && $f->total !== null && $f->total > 0 ? $f->minutes * max(0, $f->total - (int) $f->done) / $f->total : $f->minutes;
        if ($minutes <= 0) {
            return null;
        }
        $rounded = max(5, (int) (ceil($minutes / 5) * 5));

        return ($you ? 'A tu' : 'A su')." grupo le toma unos $rounded minutos".($started ? ($you ? ' lo que te falta.' : ' lo que le falta.') : '.');
    }

    private static function afterwards(DeadlineFacts $f, bool $you): ?string
    {
        if (! $f->late) {
            return null;
        }

        return ($you ? 'Si se te pasa, todavía puedes entregarla después' : 'Si se le pasa, todavía puede entregarla después').($f->penalty ? ', con el descuento que indicó '.($you ? 'tu' : 'su').' docente.' : '.');
    }

    private static function count(int $n, string $one, string $many): string
    {
        return $n === 1 ? "1 $one" : "$n $many";
    }
}
