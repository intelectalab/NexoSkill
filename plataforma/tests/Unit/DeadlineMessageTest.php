<?php

declare(strict_types=1);

use App\Modules\Notices\Domain\DeadlineFacts;
use App\Modules\Notices\Domain\DeadlineMessage;
use App\Modules\Notices\Domain\ReminderMoments;

function lima(string $at): DateTimeImmutable
{
    return new DateTimeImmutable($at, new DateTimeZone('America/Lima'));
}

/** @param array<string, mixed> $with */
function deadline(array $with = []): DeadlineMessage
{
    return DeadlineMessage::write(new DeadlineFacts(...['kind' => 'QUIZ', 'title' => 'Cinemática', 'course' => 'Física I', 'due' => lima('2027-03-11 23:59'), ...$with]), lima('2027-03-10 09:00'));
}

it('dice el día como lo diría una persona', function (string $due, string $now, string $expected): void {
    expect(DeadlineMessage::when(lima($due), lima($now)))->toBe($expected);
})->with([
    'hoy' => ['2027-03-10 18:00', '2027-03-10 09:00', 'se cierra hoy a las 18:00'],
    'mañana aunque falten dos horas' => ['2027-03-11 00:30', '2027-03-10 22:30', 'se cierra mañana a las 00:30'],
    'medianoche es el día anterior' => ['2027-03-11 00:00', '2027-03-10 22:30', 'se cierra hoy a las 23:59'],
    'esta semana' => ['2027-03-14 20:00', '2027-03-10 09:00', 'se cierra el domingo a las 20:00'],
    'más lejos' => ['2027-04-02 20:00', '2027-03-10 09:00', 'se cierra el 2 de abril a las 20:00'],
    'cambia el año' => ['2027-01-01 10:00', '2026-12-31 10:00', 'se cierra mañana a las 10:00'],
    'vencida' => ['2027-03-10 08:00', '2027-03-10 09:00', 'ya venció'],
]);

it('usa la hora de la institución aunque el servidor esté en otra', function (): void {
    expect(DeadlineMessage::when(lima('2027-03-10 23:00'), new DateTimeImmutable('2027-03-11 02:00', new DateTimeZone('UTC'))))->toBe('se cierra hoy a las 23:00');
});

it('a quien empezó le dice cuánto le falta', function (): void {
    $m = deadline(['done' => 7, 'total' => 10, 'minutes' => 40, 'weakTopic' => 'Vectores']);
    expect($m->title)->toBe('«Cinemática»: se cierra mañana a las 23:59')
        ->and($m->body)->toBe('Llevas 7 de 10 preguntas en Física I. Te faltan 3. A tu grupo le toma unos 15 minutos lo que te falta.')
        ->and($m->action)->toBe('Continuar');
});

it('a quien no empezó le dice por dónde empezar', function (): void {
    $m = deadline(['total' => 10, 'minutes' => 38, 'weakTopic' => 'Vectores']);
    expect($m->body)->toBe('Es de Física I, tiene 10 preguntas y todavía no lo empiezas. A tu grupo le toma unos 40 minutos. Te conviene repasar antes «Vectores».')
        ->and($m->action)->toBe('Repasar primero');
});

it('no menciona lo que no sabe', function (): void {
    expect(deadline(['kind' => 'TASK'])->body)->toBe('Es de Física I y todavía no la empiezas.');
});

it('a quien respondió todo solo le pide enviarlo', function (): void {
    expect(deadline(['done' => 10, 'total' => 10, 'minutes' => 40])->body)->toBe('Ya respondiste todo en Física I: solo falta enviarlo.');
});

it('avisa que una tarea en borrador no se envió', function (): void {
    expect(deadline(['kind' => 'TASK', 'done' => 2, 'late' => true])->body)
        ->toBe('Tu entrega de Física I está en borrador: falta enviarla. Si se te pasa, todavía puedes entregarla después, con el descuento que indicó tu docente.');
});

it('si se acepta tarde sin descuento, no habla de descuento', function (): void {
    expect(deadline(['kind' => 'TASK', 'late' => true, 'penalty' => false])->body)->toBe('Es de Física I y todavía no la empiezas. Si se te pasa, todavía puedes entregarla después.');
});

it('a la familia le habla de su hijo', function (): void {
    $m = deadline(['done' => 7, 'total' => 10, 'minutes' => 40, 'child' => 'Ana']);
    expect($m->title)->toBe('«Cinemática», de Ana: se cierra mañana a las 23:59')->and($m->body)->toBe('Lleva 7 de 10 preguntas en Física I. Le faltan 3. A su grupo le toma unos 15 minutos lo que le falta.')->and($m->action)->toBe('Ver cómo va')
        ->and(deadline(['kind' => 'OTHER', 'child' => 'Ana'])->body)->toBe('Es de Física I y le falta completarlo.')
        ->and(deadline(['total' => 1, 'child' => 'Ana', 'weakTopic' => 'Vectores'])->body)->toBe('Es de Física I, tiene 1 pregunta y todavía no lo empieza. Le conviene repasar antes «Vectores».');
});

it('fuera de la plataforma dice el día completo', function (): void {
    expect(DeadlineMessage::exact(lima('2027-03-12 00:00')))->toBe('jueves 11 de marzo a las 23:59');
});

it('elige el momento que toca', function (string $now, ?array $expected): void {
    $slot = ReminderMoments::today(lima('2027-03-12 23:59'), lima($now), [24, 72]);
    expect($slot === null ? null : [$slot['hours'], $slot['ripe'], $slot['last']])->toBe($expected);
})->with([
    'todavía falta' => ['2027-03-08 12:00', null],
    'es hoy, más tarde: lo que caía a las 23:59 se adelanta a las 18:00' => ['2027-03-09 10:00', [72, false, false]],
    'ya es hora' => ['2027-03-09 18:00', [72, true, false]],
    'el servidor estuvo caído medio día' => ['2027-03-10 09:00', [72, true, false]],
    'ya no sirve: se espera al siguiente' => ['2027-03-10 19:00', null],
    'un día antes, por la tarde' => ['2027-03-11 18:15', [24, true, true]],
    'el mismo día, si nadie avisó' => ['2027-03-12 12:00', [24, true, true]],
    'ya cerró' => ['2027-03-13 09:00', null],
]);

it('un título larguísimo no tapa cuándo se cierra', function (): void {
    expect(deadline(['title' => str_repeat('á', 160)])->title)->toBe('«'.str_repeat('á', 79).'…»: se cierra mañana a las 23:59');
});
