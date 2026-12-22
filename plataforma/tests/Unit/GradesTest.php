<?php

declare(strict_types=1);

use App\Modules\Assessment\Domain\CourseGrade;
use App\Modules\Assessment\Domain\GradingScale;

it('la nota final coincide con CourseGrade.php en 300 cursos al azar', function (): void {
    // course_grades.json: cada curso con la nota que da referencia/CourseGrade.php del kit
    $courses = json_decode((string) file_get_contents(dirname(__DIR__).'/fixtures/course_grades.json'), true, flags: JSON_THROW_ON_ERROR);
    expect($courses)->toHaveCount(300);
    foreach ($courses as $n => [$course, $expected]) {
        $got = CourseGrade::final(...$course)['percent'];
        expect($got === null ? null : (float) $got)->toBe($expected === null ? null : (float) $expected, "curso $n");
    }
});

it('una misma nota se ve en cada escala, y lo que se escribe vuelve igual', function (): void {
    $letters = GradingScale::letters([['label' => 'C', 'from' => 0], ['label' => 'AD', 'from' => 90], ['label' => 'B', 'from' => 55], ['label' => 'A', 'from' => 70]]);
    expect(GradingScale::points(20)->show(80.0))->toBe('16 de 20')
        ->and(GradingScale::points(10)->show(80.0))->toBe('8 de 10')
        ->and($letters->show(80.0))->toBe('A')
        ->and($letters->toPercent('A'))->toBe(80.0)
        ->and(GradingScale::points(20)->toPercent('17,5'))->toBe(87.5)
        ->and(GradingScale::points(20)->input(87.5))->toBe('17.5')
        ->and(GradingScale::late(80.0, 1, 10))->toBe(72.0)
        ->and(GradingScale::points(20)->atLeast(66.7))->toBe('13.4 de 20')
        ->and($letters->atLeast(72.0))->toBe('A');
});

it('rechaza una nota fuera de la escala', function (string $input): void {
    GradingScale::points(20)->toPercent($input);
})->with(['21', '-1', 'A', '', '1e1', '15.555'])->throws(InvalidArgumentException::class);
