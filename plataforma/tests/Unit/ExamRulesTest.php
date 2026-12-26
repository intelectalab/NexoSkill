<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\ExamRules;

it('una pregunta vale según las reglas del intento', function (array $rules, array $fractions, float $worth): void {
    expect(ExamRules::of($rules)->worth($fractions))->toEqualWithDelta($worth, 0.0001);
})->with([
    'bien' => [[], [1.0], 1.0],
    'a medias' => [[], [0.5], 0.5],
    'a medias, sin puntaje por partes' => [['partial' => false], [0.5], 0.0],
    'mal, sin descuento' => [[], [0.0], 0.0],
    'mal, con descuento' => [['wrong_penalty' => 25], [0.0], -0.25],
    'a medias no se descuenta' => [['wrong_penalty' => 25], [0.4], 0.4],
    'a medias no se descuenta aunque no valga' => [['wrong_penalty' => 25, 'partial' => false], [0.4], 0.0],
    'al segundo intento' => [['behaviour' => 'INTERACTIVE'], [0.0, 1.0], 0.66667],
    'al tercero' => [['behaviour' => 'INTERACTIVE'], [0.0, 0.0, 1.0], 0.33333],
    'cuenta lo mejor' => [['behaviour' => 'INTERACTIVE'], [0.9, 1.0], 0.9],
    'los tres mal, con descuento' => [['behaviour' => 'INTERACTIVE', 'wrong_penalty' => 50], [0.0, 0.0, 0.0], -0.5],
]);

it('dice el mensaje que toca según la nota', function (): void {
    $bands = [['from' => 0, 'text' => 'Repasa'], ['from' => 80, 'text' => 'Muy bien'], ['from' => 50, 'text' => 'Vas bien']];
    expect(ExamRules::message($bands, 100.0))->toBe('Muy bien')->and(ExamRules::message($bands, 79.9))->toBe('Vas bien')->and(ExamRules::message($bands, 0.0))->toBe('Repasa')
        ->and(ExamRules::message($bands, null))->toBeNull()->and(ExamRules::message([], 50.0))->toBeNull();
});

it('reparte las preguntas en páginas', function (): void {
    $three = ExamRules::of(['per_page' => 3]);
    expect([$three->page(1), $three->page(3), $three->page(4)])->toBe([1, 1, 2])->and(ExamRules::of(['per_page' => 0])->page(40))->toBe(1);
});
