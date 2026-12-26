<?php

declare(strict_types=1);

use App\Modules\Practice\Domain\Answer;
use App\Modules\Practice\Domain\LevelState;
use App\Modules\Practice\Domain\PathOrder;
use App\Modules\Practice\Domain\Placement;
use App\Modules\Practice\Domain\Review;
use App\Modules\Practice\Domain\Streak;
use Carbon\CarbonImmutable;

it('un nivel se domina con dos aciertos seguidos a la primera', function (string $answers, string $state): void {
    $kinds = ['c' => Answer::Clean, 'h' => Answer::Helped, 'w' => Answer::Wrong];
    $level = new LevelState;
    foreach (str_split($answers) as $answer) {
        $level = $level->after($kinds[$answer]);
    }
    expect($level->state)->toBe($state);
})->with([
    ['c', 'STARTED'], ['cc', 'MASTERED'], ['chc', 'STARTED'], ['chcc', 'MASTERED'], ['w', 'REVIEW'], ['wc', 'REVIEW'], ['wcc', 'MASTERED'],
    // Acertar con pista no quita lo dominado; fallar sí
    ['cch', 'MASTERED'], ['ccw', 'REVIEW'], ['ccwc', 'REVIEW'],
]);

it('solo un acierto completo a la primera cuenta como limpio', function (): void {
    expect([Answer::of(1.0, 1), Answer::of(1.0, 2), Answer::of(0.5, 2), Answer::of(0.0, 1)])->toBe([Answer::Clean, Answer::Helped, Answer::Wrong, Answer::Wrong]);
});

it('el estado de un tema resume sus niveles', function (array $levels, string $state): void {
    expect(LevelState::ofTopic($levels))->toBe($state);
})->with([[[], 'NONE'], [['NONE', 'NONE'], 'NONE'], [['MASTERED', 'NONE'], 'STARTED'], [['MASTERED', 'REVIEW'], 'REVIEW'], [['MASTERED', 'MASTERED'], 'MASTERED']]);

it('la ruta respeta el orden del docente y pone antes lo que hace falta', function (): void {
    expect(PathOrder::sort(['a' => [], 'b' => ['d'], 'c' => [], 'd' => []]))->toBe(['a', 'd', 'b', 'c'])
        // Uno que no está en la lista no estorba, y un círculo no la cuelga
        ->and(PathOrder::sort(['a' => ['fuera'], 'b' => ['c'], 'c' => ['b']]))->toBe(['a', 'c', 'b']);
});

it('la racha cuenta semanas, perdona dos días y no da por perdida la de hoy', function (): void {
    // El 1 de marzo de 2027 es lunes
    $week = fn (string $monday, int $days): array => array_map(fn (int $n): string => CarbonImmutable::parse($monday)->addDays($n)->toDateString(), range(0, $days - 1));
    $two = [...$week('2027-02-15', 5), ...$week('2027-02-22', 7)];
    expect(Streak::count($two, '2027-03-01'))->toBe(['weeks' => 2, 'days' => 0])
        ->and(Streak::count([...$two, ...$week('2027-03-01', 4)], '2027-03-07'))->toBe(['weeks' => 2, 'days' => 4])
        ->and(Streak::count([...$two, ...$week('2027-03-01', 5)], '2027-03-05'))->toBe(['weeks' => 3, 'days' => 5])
        // Con cuatro días, esa semana no vale y la cuenta vuelve a empezar
        ->and(Streak::count([...$week('2027-02-15', 7), ...$week('2027-02-22', 4)], '2027-03-01'))->toBe(['weeks' => 0, 'days' => 0])
        ->and(Streak::count([], '2027-03-01'))->toBe(['weeks' => 0, 'days' => 0]);
});

it('lo fallado vuelve al día siguiente, a los 3 y a los 7 días', function (): void {
    $first = (new Review)->after(Answer::Wrong, '2027-03-01');
    expect($first)->toEqual(new Review(0, '2027-03-02'))
        // Acertarla antes de su día no la adelanta
        ->and($first->after(Answer::Clean, '2027-03-01'))->toEqual($first)
        ->and($second = $first->after(Answer::Clean, '2027-03-02'))->toEqual(new Review(1, '2027-03-05'))
        ->and($second->after(Answer::Helped, '2027-03-06'))->toEqual(new Review(1, '2027-03-07'))
        ->and($third = $second->after(Answer::Clean, '2027-03-05'))->toEqual(new Review(2, '2027-03-12'))
        ->and($third->after(Answer::Clean, '2027-03-12'))->toEqual(new Review)
        ->and($third->after(Answer::Wrong, '2027-03-12'))->toEqual(new Review(0, '2027-03-13'))
        ->and((new Review)->after(Answer::Clean, '2027-03-12'))->toEqual(new Review);
});

it('la prueba de nivel propone según los aciertos', function (): void {
    expect(array_map(Placement::of(...), range(0, 5)))->toBe(['BASIC', 'BASIC', 'MIDDLE', 'MIDDLE', 'ADVANCED', 'ADVANCED']);
});
