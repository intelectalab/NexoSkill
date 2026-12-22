<?php

declare(strict_types=1);

use App\Modules\Practice\Domain\Answer;
use App\Modules\Practice\Domain\LevelState;
use App\Modules\Practice\Domain\PathOrder;
use App\Modules\Practice\Domain\Streak;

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

it('la racha sigue si hoy todavía no practica, y se corta al saltar un día', function (): void {
    expect(Streak::count(['2027-03-01', '2027-02-28', '2027-02-26'], '2027-03-01'))->toBe(2)
        ->and(Streak::count(['2027-02-28', '2027-02-27'], '2027-03-01'))->toBe(2)
        ->and(Streak::count(['2027-02-27'], '2027-03-01'))->toBe(0)->and(Streak::count([], '2027-03-01'))->toBe(0);
});
