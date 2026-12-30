<?php

declare(strict_types=1);

use App\Modules\LiveGames\Domain\Score;

it('acertar vale la mitad y la rapidez hasta otro tanto', function (float $fraction, int $spent, int $points): void {
    expect(Score::of($fraction, $spent, 20_000))->toBe($points);
})->with([
    'al instante' => [1.0, 0, 1000],
    'a la mitad' => [1.0, 10_000, 750],
    'al final' => [1.0, 20_000, 500],
    'un reloj raro no da de más ni de menos' => [1.0, 90_000, 500],
    'antes de tiempo' => [1.0, -5, 1000],
    'media respuesta' => [0.5, 10_000, 375],
    'rápido y mal' => [0.0, 0, 0],
]);
