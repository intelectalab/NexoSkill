<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Judge;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Units;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

/** Los ids por su texto, para que la prueba se lea. */
function workIds(array $rows, array $texts): array
{
    return array_map(fn (string $t): string => idOf($rows, $t), $texts);
}

function workResult(string $kind, array $response, int $try = 1, ?array $content = null): array
{
    return app(Judge::class)->check((array) dealt($kind, $content), $response, $try)['result'];
}

it('el formulario de los seis tipos devuelve lo que escribió el docente', function (string $kind): void {
    $q = built($kind);
    expect(KindCatalog::get($kind)->form($q->prompt, $q->secret, $q->feedback))->toEqual(sampleContent($kind));
})->with(['unit_calc', 'compare_docs', 'critical_order', 'priority_order', 'range_check', 'label_image']);

it('ningún plan los bloquea y sirven para practicar y evaluar', function (): void {
    foreach (['unit_calc', 'compare_docs', 'critical_order', 'priority_order', 'range_check', 'label_image'] as $kind) {
        expect(KindCatalog::practicable())->toContain($kind)->and(KindCatalog::examinable())->toContain($kind)->and(KindCatalog::MATH)->not->toContain($kind);
    }
});

it('en un cálculo la unidad es parte de la respuesta', function (string $value, string $unit, float $expected, string $said = ''): void {
    $result = workResult('unit_calc', ['value' => $value, 'unit' => $unit]);
    expect((float) $result['fraction'])->toBe($expected)->and(implode(' ', $result['feedback']))->toContain($said);
})->with([
    'correcta' => ['150', 'mcg', 1.0],
    'dentro del margen' => ['151', 'mcg', 1.0],
    'otra unidad que el docente anotó' => ['0.15', 'mg', 1.0],
    'el número bien y la unidad mal' => ['150', 'g', 0.0, 'El número está bien, pero la unidad no'],
    'la misma cantidad en una unidad que nadie anotó' => ['0.00015', 'g', 0.0, 'pasa tu resultado'],
    'punto decimal corrido' => ['15000', 'mcg', 0.0, 'punto decimal'],
    'total por valor de cada uno' => ['15', 'mcg', 0.0, 'el total o el valor de cada uno'],
]);

it('sin unidad no gasta el intento, y una inventada no entra en la lista', function (): void {
    $kind = KindCatalog::get('unit_calc');
    expect(fn () => $kind->read(built('unit_calc')->prompt, ['value' => '150', 'unit' => ' ']))->toThrow(InvalidResponse::class, 'Falta la unidad')
        ->and(fn () => $kind->read(built('unit_calc')->prompt, ['value' => '150', 'unit' => 'kg']))->toThrow(InvalidResponse::class);
});

it('el dato sale de la fila de la tabla que le toca, y usar el de otra se reconoce', function (): void {
    $content = [...sampleContent('unit_calc'), 'formula' => '120*f/60', 'unit' => 'gotas/min', 'others' => [], 'equal' => [['unit' => 'gtt/min', 'rate' => 1.0]], 'per' => '', 'wrong' => [], 'tolerance' => '',
        'table' => ['name' => 'f', 'title' => 'Factor de goteo', 'rows' => [['text' => 'Macrogoteo', 'value' => 20], ['text' => 'Microgoteo', 'value' => 60], ['text' => 'Sangre', 'value' => 15]]]];
    $seen = [];
    foreach (range(0, 2) as $seed) {
        $q = dealt('unit_calc', $content, $seed);
        $shown = KindCatalog::get('unit_calc')->present($q->prompt, $q->secret, new Randomizer(new Mt19937(1)));
        $right = ['Macrogoteo' => 40, 'Microgoteo' => 120, 'Sangre' => 30][$shown['table']['mine']];
        $seen[] = $shown['table']['mine'];
        $judge = fn (string $value, string $unit): array => app(Judge::class)->check((array) $q, ['value' => $value, 'unit' => $unit], 1)['result'];
        expect((float) $judge((string) $right, 'Gotas / min')['fraction'])->toBe(1.0)->and((float) $judge((string) $right, 'gtt/min')['fraction'])->toBe(1.0)
            ->and((float) $judge((string) $right, 'mL/h')['fraction'])->toBe(0.0)
            ->and($judge($right === 40 ? '120' : '40', 'gotas/min')['feedback'])->toBe(['Revisa «Factor de goteo»: usaste el dato de otra fila.']);
    }
    expect(array_unique($seen))->toHaveCount(3);
});

it('dos formas de escribir una unidad son la misma; dos que solo miden lo mismo, no', function (string $a, string $b, bool $same): void {
    expect(Units::alike($a, $b))->toBe($same);
})->with([['mcg', 'µg', true], ['ml', 'mL', true], ['m/s²', 'm / s^2', true], ['Soles', 'soles', true], ['Mg', 'mg', false], ['L', 'mL', false], ['km/h', 'm/s', false], ['mol', 'mL', false]]);

it('un paso crítico que falta o se mueve anula la pregunta aunque lo demás esté bien', function (array $order, float $expected): void {
    $q = dealt('critical_order');
    $result = app(Judge::class)->check((array) $q, ['sequence' => workIds($q->prompt['items'], $order)], 2)['result'];
    expect(round((float) $result['fraction'], 4))->toBe($expected);
    // La explicación del crítico sale solo si falló en él, y en su sitio
    expect($result['notes'] ?? [])->toBe($expected === 0.0 && ! str_contains(implode(' ', $order), 'Cortar Avisar') ? [idOf($q->prompt['items'], 'Verificar') => 'RESERVADO: puede quedar energía.'] : []);
})->with([
    'todo bien' => [['Avisar', 'Cortar', 'Verificar', 'Reparar'], 1.0],
    'falta el crítico' => [['Avisar', 'Cortar', 'Reparar'], 0.0],
    'el crítico, un lugar después' => [['Avisar', 'Cortar', 'Reparar', 'Verificar'], 0.0],
    'el crítico, primero' => [['Verificar', 'Avisar', 'Cortar', 'Reparar'], 0.0],
    'otros dos cambiados, el crítico en su sitio' => [['Cortar', 'Avisar', 'Verificar', 'Reparar'], 0.3333],
    'dejó uno que sobra' => [['Avisar', 'Cortar', 'Verificar', 'Reparar', 'Correr'], 0.6667],
    'falta uno que no es crítico' => [['Cortar', 'Verificar', 'Reparar'], 0.6667],
]);

it('al primer fallo avisa que un crítico está mal, sin decir cuál', function (): void {
    $q = dealt('critical_order');
    $result = app(Judge::class)->check((array) $q, ['sequence' => workIds($q->prompt['items'], ['Avisar', 'Cortar', 'Reparar'])], 1)['result'];
    expect($result['state'])->toBe('RETRY')->and($result)->not->toHaveKey('notes')->and(json_encode($result))->not->toContain('RESERVADO')->not->toContain('Verificar')
        ->and($result['feedback'][0])->toStartWith('Un paso crítico falta');
    $shown = KindCatalog::get('critical_order')->present($q->prompt, $q->secret, new Randomizer(new Mt19937(2)));
    expect(json_encode($shown))->not->toContain('critic')->and($q->prompt)->not->toHaveKey('critical');
});

it('acertar el primero vale más que acertar el último', function (array $order, float $expected): void {
    $q = dealt('priority_order');
    $result = app(Judge::class)->check((array) $q, ['sequence' => workIds($q->prompt['items'], $order)], 2)['result'];
    expect(round((float) $result['fraction'], 4))->toBe($expected);
    if ($order[0] !== 'Sin sistema') {
        expect($result['notes'])->toHaveKey(idOf($q->prompt['items'], 'Sin sistema'), 'RESERVADO: para a todos.');
    }
})->with([
    'todo bien' => [['Sin sistema', 'Sin correo', 'Sin tinta'], 1.0],
    'solo el primero' => [['Sin sistema', 'Sin tinta', 'Sin correo'], 0.5],
    'solo el último' => [['Sin correo', 'Sin sistema', 'Sin tinta'], 0.1667],
    'nada' => [['Sin tinta', 'Sin sistema', 'Sin correo'], 0.0],
]);

it('un valor está dentro, fuera o crítico según el rango de su caso', function (): void {
    $q = dealt('range_check');
    $say = fn (string ...$states): array => ['states' => array_combine(workIds($q->prompt['rows'], ['Potasio', 'Presión', 'Frío']), $states)];
    $judge = fn (array $r): array => app(Judge::class)->check((array) $q, $r, 2)['result'];
    expect($judge($say('critical', 'out', 'in'))['state'])->toBe('CORRECT');
    $wrong = $judge($say('out', 'out', 'in'));
    expect(round((float) $wrong['fraction'], 4))->toBe(0.6667)->and($wrong['feedback'][0])->toContain('crítico')->and(array_values($wrong['notes']))->toBe(['RESERVADO: se llama al médico.']);

    // Los límites críticos solo se ven si el docente lo pide
    $shown = fn (object $q): string => (string) json_encode(KindCatalog::get('range_check')->present($q->prompt, $q->secret, new Randomizer(new Mt19937(1))));
    expect($shown($q))->not->toContain('critical')->and($shown(dealt('range_check', [...sampleContent('range_check'), 'show_critical' => true])))->toContain('"critical_high":6.5');
    expect(fn () => KindCatalog::get('range_check')->read($q->prompt, $say('critical', 'out', 'grave')))->toThrow(InvalidResponse::class);
});

it('rotular: cada nombre en su punto, y sobran nombres', function (): void {
    $q = dealt('label_image');
    [$motor, $belt] = array_column($q->prompt['points'], 'id');
    $grade = fn (array $texts): float => (float) app(Judge::class)->check((array) $q, ['labels' => array_combine([$motor, $belt], workIds($q->prompt['labels'], $texts))], 2)['result']['fraction'];
    expect($grade(['Motor', 'Faja']))->toBe(1.0)->and($grade(['Motor', 'Polea']))->toBe(0.5)->and($grade(['Faja', 'Motor']))->toBe(0.0);
    expect(fn () => $grade(['Motor', 'Motor']))->toThrow(ValidationException::class);
});

it('cotejar: dice si cuadran y en qué campo no', function (): void {
    $q = dealt('compare_docs');
    $judge = fn (bool $matches, array $fields = [], int $try = 2): array => app(Judge::class)->check((array) $q, ['matches' => $matches, 'fields' => workIds($q->prompt['rows'], $fields)], $try)['result'];
    expect($judge(false, ['Peso', 'Bultos'])['state'])->toBe('CORRECT')
        ->and((float) $judge(true)['fraction'])->toBe(0.0)
        ->and((float) $judge(false, ['Peso'])['fraction'])->toBe(0.5)
        // Escrito de otra forma no es una diferencia, y marcar todo no da puntos
        ->and((float) $judge(false, ['Peso', 'Cliente'])['fraction'])->toBe(0.0)
        ->and((float) $judge(false, ['Cliente', 'Peso', 'Destino', 'Bultos'])['fraction'])->toBe(0.0)
        ->and(array_values($judge(true)['notes']))->toBe(['RESERVADO: están al revés.'])
        ->and($judge(false, ['Peso'], 1))->toMatchArray(['state' => 'RETRY', 'feedback' => ['Queda al menos un campo que no cuadra.']]);
    expect(fn () => $judge(false))->toThrow(ValidationException::class);

    $equal = ['left' => 'A', 'right' => 'B', 'rows' => [['field' => 'x', 'left' => '1', 'right' => '1'], ['field' => 'y', 'left' => 'Perú', 'right' => 'PERÚ', 'same' => true]]];
    expect(workResult('compare_docs', ['matches' => true], 1, $equal)['state'])->toBe('CORRECT');
});

it('dice en qué campo está el problema', function (string $kind, array $change, string $field): void {
    try {
        built($kind, [...sampleContent($kind), ...$change]);
        $this->fail('Se guardó.');
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toContain("content.$field");
    }
})->with([
    'sin unidad' => ['unit_calc', ['unit' => ''], 'unit'],
    'equivalencia que no se puede calcular' => ['unit_calc', ['equal' => [['unit' => 'frascos', 'rate' => '']]], 'equal.0.rate'],
    'equivalencia repetida' => ['unit_calc', ['equal' => [['unit' => 'µg', 'rate' => 1]]], 'equal.0.unit'],
    'unidad incorrecta que sí vale' => ['unit_calc', ['others' => ['mg']], 'others.0'],
    'letra de la tabla ya usada' => ['unit_calc', ['table' => ['name' => 'a', 'title' => 'T', 'rows' => [['text' => 'x', 'value' => 1], ['text' => 'y', 'value' => 2]]]], 'table.name'],
    'error que es la correcta' => ['unit_calc', ['wrong' => [['formula' => 'f*a', 'message' => 'No']]], 'wrong.0.formula'],
    'sin paso crítico' => ['critical_order', ['steps' => [['text' => 'a'], ['text' => 'b'], ['text' => 'c']]], 'steps'],
    'crítico sin explicación' => ['critical_order', ['steps' => [['text' => 'a', 'critical' => true], ['text' => 'b'], ['text' => 'c']]], 'steps.0.why'],
    'dos casos' => ['priority_order', ['cases' => [['text' => 'a'], ['text' => 'b']]], 'cases'],
    'sin rango' => ['range_check', ['rows' => [['name' => 'a', 'value' => 1]]], 'rows.0.low'],
    'crítico dentro de lo normal' => ['range_check', ['rows' => [['name' => 'a', 'value' => 1, 'low' => 1, 'high' => 5, 'critical_high' => 4]]], 'rows.0.critical_high'],
    'un nombre que está y sobra' => ['label_image', ['extras' => ['Motor']], 'extras'],
    'campo vacío en los dos' => ['compare_docs', ['rows' => [['field' => 'a', 'left' => '', 'right' => ''], ['field' => 'b', 'left' => '1', 'right' => '1']]], 'rows.0.left'],
]);
