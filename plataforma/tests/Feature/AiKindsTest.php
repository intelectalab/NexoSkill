<?php

declare(strict_types=1);

use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\QuestionShapes;
use Illuminate\Support\Str;
use Tests\Support\FakeAi;
use Tests\Support\School;

beforeEach(function (): void {
    config(['services.ai.key' => 'de-prueba']);
    app()->instance(AiProvider::class, $this->ai = new FakeAi);
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    School::db()->table('ai_credit_lots')->insert(['tenant_id' => $this->school->tenant, 'source' => 'GIFT', 'credits' => 40, 'remaining' => 40, 'reason' => 'Prueba', 'expires_at' => now()->addDays(9)]);
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    /** Lo que escribió la IA, ya comprobado. */
    $this->write = function (array $questions, array $answers): array {
        $this->ai->answers['WRITE'] = fn (): array => ['questions' => array_map(fn (array $q): array => ['explanation' => 'Porque sí.', ...$q], $questions)];
        $this->ai->answers['CHECK'] = fn (): array => ['answers' => array_map(fn (int $n, string $a): array => ['number' => $n, 'answer' => $a, 'problem' => ''], array_keys($answers), $answers)];
        $id = $this->school->call('POST', '/ai/questions', ['key' => (string) Str::uuid(), 'bank_id' => $this->bank, 'topic' => 'Tema', 'level' => 2, 'count' => 8, 'kinds' => array_values(array_unique(array_column($questions, 'kind'))), 'material' => ''])->assertCreated()->json('data.id');

        return $this->school->call('GET', "/ai/jobs/$id")->assertOk()->json('data');
    };
});

it('escribe problemas por etapas, funciones, tangentes y cantidades con unidad, y el motor aparta las que no cuadran', function (): void {
    $a = ['name' => 'a', 'from' => 2, 'to' => 9, 'step' => 1];
    $case = fn (string $answer, array $values = []): array => ['example' => ['values' => $values, 'answer' => $answer]];
    $with = [['name' => 'a', 'value' => 3]];
    $stages = ['kind' => 'multi_stage', 'stem' => 'Un piso mide {a} m por 4 m.', 'variables' => [$a], 'rules' => '', 'stages' => [['text' => '¿Cuál es su área?', 'formula' => '4*a', 'unit' => 'm^2'], ['text' => '¿Cuánto cuesta a 5 soles el metro?', 'formula' => '5*r1', 'unit' => '']]];
    $function = ['kind' => 'satisfies', 'stem' => 'Resuelve la ecuación.', 'function' => 'y', 'letters' => ['x'], 'equation' => "y' - 3*y = 0", 'conditions' => ['y(0) = 2'], 'constants' => [], 'expected' => '2*e^(3*x)'];
    $job = ($this->write)([
        [...$stages, ...$case('12; 60', $with)],
        [...$stages, 'stem' => 'Una pared mide {a} m por 4 m.', ...$case('12; 50', $with)],
        ['kind' => 'split_quantity', 'stem' => 'Pasa {a} km a metros.', 'variables' => [$a], 'rules' => '', 'formula' => '1000*a', 'unit' => 'm', 'others' => ['km', 'cm'], 'decimals' => 0, ...$case('3000', $with)],
        ['kind' => 'time_function', 'stem' => 'Un condensador se carga hasta {a} V.', 'variables' => [$a], 'rules' => '', 'name' => 'v', 'unit' => 'V', 'start' => '0', 'end' => 'a', 'tau' => '2', ...$case('3*(1 - e^(-t/2))', $with)],
        [...$function, ...$case('2*e^(3*x)')],
        [...$function, 'stem' => 'Resuelve otra vez.', ...$case('e^(3*x)')],
        ['kind' => 'tangent', 'stem' => 'Lleva el punto a donde la pendiente es 0.', 'curve' => 'x^2 - 2*x', 'size' => 5, 'slope' => 0, ...$case('1')],
        ['kind' => 'tangent', 'stem' => 'Lleva el punto a donde la pendiente es 2.', 'curve' => 'x^2 - 2*x', 'size' => 5, 'slope' => 2, ...$case('-3')],
    ], [1 => 'mal', 3 => '1', 5 => '2 e^(3x)', 7 => '1']);

    expect(array_column($job['questions'], 'kind', 'number'))->toBe([1 => 'multi_stage', 3 => 'split_quantity', 4 => 'time_function', 5 => 'satisfies', 7 => 'tangent'])->and($job['charged'])->toBe(5)
        // Las que no cuadran no desaparecen: se dice cuál y por qué
        ->and($job['discarded'])->toHaveCount(3)->and($job['discarded'][0]['message'])->toBe('No cuadra: con a = 3, su respuesta da 12 m^2; 60 y, resuelta paso a paso, sale 12; 50.')
        ->and($job['discarded'][2]['message'])->toBe('No cuadra: su respuesta da 2 y, resuelta paso a paso, sale -3.')
        ->and(array_column($job['questions'], 'doubt', 'number'))->toMatchArray([5 => null, 7 => null, 1 => 'Al resolverla aparte salió otra respuesta.'])
        ->and($this->ai->asked[1]->text)->toContain('¿Cuánto cuesta')->toContain('En m^2.')->toContain('y(0) = 2')->not->toContain('{a}')->not->toContain('r1');
    $kept = $this->school->call('POST', "/ai/jobs/{$job['id']}/questions", ['numbers' => [1, 4]])->assertOk()->json('data.questions');
    expect(array_column($kept, 'published'))->toBe([false, false])
        ->and($this->school->call('GET', "/questions/{$kept[1]['id']}")->json('data.content.ask'))->toBe('both');
});

it('escribe juegos, crucigramas, líneas del tiempo y gráficos, y otro los resuelve sin ver la clave', function (): void {
    $job = ($this->write)([
        ['kind' => 'memory_pairs', 'stem' => 'Junta cada país con su capital.', 'pairs' => [['a' => 'Perú', 'b' => 'Lima'], ['a' => 'Chile', 'b' => 'Santiago'], ['a' => 'Ecuador', 'b' => 'Quito']]],
        ['kind' => 'recall_cards', 'stem' => 'Repasa.', 'cards' => [['front' => '¿2 + 2?', 'back' => '4'], ['front' => '¿3 + 3?', 'back' => '6'], ['front' => '¿4 + 4?', 'back' => '8']]],
        ['kind' => 'crossword', 'stem' => 'Completa.', 'words' => [['answer' => 'casa', 'clue' => 'Donde se vive'], ['answer' => 'saco', 'clue' => 'Prenda de vestir'], ['answer' => 'cama', 'clue' => 'Donde se duerme']]],
        ['kind' => 'timeline', 'stem' => 'Ubica cada hecho.', 'events' => [['text' => 'Independencia del Perú', 'year' => 1821], ['text' => 'Llegada a la Luna', 'year' => 1969]], 'from' => 1800, 'to' => 2000, 'margin' => 5],
        ['kind' => 'build_chart', 'stem' => 'Llovió 10 mm el lunes y 30 mm el martes.', 'bars' => [['label' => 'Lunes', 'value' => 10], ['label' => 'Martes', 'value' => 30]], 'max' => 40, 'step' => 5, 'unit' => 'mm'],
        // La IA olvidó la mitad: no entra
        ['kind' => 'timeline', 'stem' => 'Ubica.', 'events' => [['text' => 'Uno']]],
    ], [1 => 'A, C, B', 2 => 'listo', 3 => 'casa, saco, cama', 4 => '1821; 1960', 5 => '10; 30']);
    expect(array_column($job['questions'], 'number'))->toBe([1, 2, 3, 4, 5])->and($job['discarded'])->toHaveCount(1)
        ->and(array_column($job['questions'], 'doubt', 'number'))->toBe([1 => null, 2 => null, 3 => null, 4 => 'Al resolverla aparte salió otra respuesta.', 5 => null])
        ->and($job['questions'][2]['shown']['lines'][0])->toMatchArray(['text' => 'Donde se vive', 'to' => 'casa'])->and($job['questions'][4]['shown']['lines'][1]['to'])->toBe('30 mm')
        ->and($this->ai->asked[1]->text)->not->toContain('1821')->not->toContain('casa');
    $this->school->call('POST', "/ai/jobs/{$job['id']}/questions", ['numbers' => [1, 3]])->assertOk()->assertJsonPath('data.questions.0.published', true);
});

it('cada tipo tiene su forma y su explicación', function (): void {
    $list = QuestionShapes::list(QuestionShapes::KINDS)['items']['anyOf'];
    expect(array_map(fn (array $s): string => $s['properties']['kind']['const'], $list))->toBe(QuestionShapes::KINDS);
    foreach (QuestionShapes::KINDS as $kind) {
        expect(QuestionShapes::guide([$kind]))->toStartWith("- $kind: ");
    }
    // Solo con opciones de verdad
    expect(array_filter($list, fn (array $s): bool => isset($s['properties']['options'])))->toHaveCount(2);
});
