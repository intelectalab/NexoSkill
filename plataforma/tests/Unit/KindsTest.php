<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\NumberText;
use App\Modules\Questions\Domain\PlainText;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

function built(string $kind, ?array $content = null): object
{
    $built = KindCatalog::get($kind)->build($content ?? sampleContent($kind), new Ids(7));

    // Como queda después de pasar por la base
    return (object) json_decode(json_encode($built, JSON_THROW_ON_ERROR), true);
}

/** Responde con textos, para que la prueba se lea. */
function respond(string $kind, array $prompt, mixed $answer): array
{
    $slots = array_column(array_filter($prompt['segments'] ?? [], is_array(...)), 'slot');

    return match ($kind) {
        'single' => ['selected' => idOf($prompt['options'], $answer)],
        'multi' => ['selected' => array_map(fn (string $t): string => idOf($prompt['options'], $t), $answer)],
        'tf' => ['values' => array_combine(array_column($prompt['statements'], 'id'), $answer)],
        'match' => ['pairs' => collect($answer)->mapWithKeys(fn (string $r, string $l): array => [idOf($prompt['left'], $l) => idOf($prompt['right'], $r)])->all()],
        'order' => ['sequence' => array_map(fn (string $t): string => idOf($prompt['items'], $t), $answer)],
        'drag_words' => ['slots' => collect($answer)->mapWithKeys(fn (string $t, int $i): array => [$slots[$i] => idOf($prompt['bank'], $t)])->all()],
        'numeric' => ['value' => $answer],
        'short_text', 'essay' => ['text' => $answer],
    };
}

it('corrige cada tipo: correcto, parcial e incorrecto', function (string $kind, mixed $answer, ?float $expected): void {
    $q = built($kind);
    $type = KindCatalog::get($kind);
    $response = $type->read($q->prompt, respond($kind, $q->prompt, $answer));
    $fraction = $type->grade($q->prompt, $q->secret, $response);

    expect($fraction === null ? null : round($fraction, 4))->toBe($expected);
})->with([
    'única, correcta' => ['single', 'Lima', 1.0],
    'única, incorrecta' => ['single', 'Cusco', 0.0],
    'varias, correcta' => ['multi', ['3', '2'], 1.0],
    'varias, falta una' => ['multi', ['2'], 0.5],
    'varias, un acierto y un error' => ['multi', ['2', '4'], 0.0],
    'varias, dos aciertos y un error' => ['multi', ['2', '3', '4'], 0.5],
    'varias, marcar todo no da puntos' => ['multi', ['2', '3', '4', '9'], 0.0],
    'verdadero o falso, correcta' => ['tf', [true, false], 1.0],
    'verdadero o falso, parcial' => ['tf', [true, true], 0.5],
    'verdadero o falso, incorrecta' => ['tf', [false, true], 0.0],
    'relacionar, correcta' => ['match', ['Perú' => 'Lima', 'Chile' => 'Santiago'], 1.0],
    'relacionar, parcial' => ['match', ['Perú' => 'Lima', 'Chile' => 'Quito'], 0.5],
    'relacionar, incorrecta' => ['match', ['Perú' => 'Santiago', 'Chile' => 'Lima'], 0.0],
    'ordenar, correcta' => ['order', ['Uno', 'Dos', 'Tres', 'Cuatro'], 1.0],
    'ordenar, parcial' => ['order', ['Dos', 'Tres', 'Cuatro', 'Uno'], 0.6667],
    'ordenar, incorrecta' => ['order', ['Cuatro', 'Tres', 'Dos', 'Uno'], 0.0],
    'completar, correcta' => ['drag_words', ['cuatro', 'aurículas'], 1.0],
    'completar, parcial' => ['drag_words', ['tres', 'aurículas'], 0.5],
    'completar, incorrecta' => ['drag_words', ['aurículas', 'cuatro'], 0.0],
    'numérica, con coma' => ['numeric', '3,5', 1.0],
    'numérica, como fracción' => ['numeric', '7/2', 1.0],
    'numérica, en el borde del margen' => ['numeric', '3.6', 1.0],
    'numérica, fuera del margen' => ['numeric', '3.61', 0.0],
    'corta, sin tilde ni mayúsculas' => ['short_text', '  LA   Fotosintesis ', 1.0],
    'corta, incorrecta' => ['short_text', 'respiración', 0.0],
    'abierta, la califica el docente' => ['essay', 'Tres palabras bastan', null],
]);

it('una respuesta vacía no es una respuesta', function (string $kind): void {
    foreach ([[], ['selected' => null, 'values' => [], 'pairs' => [], 'sequence' => [], 'slots' => [], 'value' => ' ', 'text' => '  ']] as $empty) {
        $type = KindCatalog::get($kind);
        expect($type->read(built($kind)->prompt, $empty))->toBeNull();
    }
})->with(KindCatalog::codes());

it('rechaza una respuesta manipulada', function (string $kind, Closure $response): void {
    $q = built($kind);
    expect(fn () => KindCatalog::get($kind)->read($q->prompt, $response($q->prompt)))->toThrow(InvalidResponse::class);
})->with([
    'opción inventada' => ['single', fn () => ['selected' => 'correct']],
    'lista donde va una' => ['single', fn (array $p) => ['selected' => array_column($p['options'], 'id')]],
    'opción inventada entre varias' => ['multi', fn (array $p) => ['selected' => [$p['options'][0]['id'], 'x']]],
    'lista dentro de la lista' => ['multi', fn () => ['selected' => [['a']]]],
    'texto donde va sí o no' => ['tf', fn (array $p) => ['values' => [$p['statements'][0]['id'] => 'true']]],
    'afirmación inventada' => ['tf', fn () => ['values' => ['x' => true]]],
    'la misma ficha en dos lugares' => ['match', fn (array $p) => ['pairs' => array_fill_keys(array_column($p['left'], 'id'), $p['right'][0]['id'])]],
    'pareja inventada' => ['match', fn (array $p) => ['pairs' => [$p['left'][0]['id'] => 'x']]],
    'falta un elemento' => ['order', fn (array $p) => ['sequence' => array_slice(array_column($p['items'], 'id'), 1)]],
    'un elemento repetido' => ['order', fn (array $p) => ['sequence' => array_fill(0, 4, $p['items'][0]['id'])]],
    'espacio inventado' => ['drag_words', fn (array $p) => ['slots' => ['x' => $p['bank'][0]['id']]]],
    'no es un número' => ['numeric', fn () => ['value' => 'tres y medio']],
    'división entre cero' => ['numeric', fn () => ['value' => '1/0']],
    'fórmula' => ['numeric', fn () => ['value' => 'system("ls")']],
    'texto larguísimo' => ['short_text', fn () => ['text' => str_repeat('a', 101)]],
    'abierta muy corta' => ['essay', fn () => ['text' => 'Dos palabras']],
    'abierta muy larga' => ['essay', fn () => ['text' => 'uno dos tres cuatro cinco seis siete']],
]);

it('lo que ve el alumno no trae la respuesta ni la deja adivinar', function (string $kind): void {
    $content = sampleContent($kind);
    $q = built($kind);
    $type = KindCatalog::get($kind);
    $shown = $type->present($q->prompt, $q->secret, new Randomizer(new Mt19937(3)));
    $keys = [];
    array_walk_recursive($shown, function (mixed $v, int|string $k) use (&$keys): void {
        $keys[] = $k;
    });

    expect(array_diff(array_filter($keys, is_string(...)), ['id', 'text', 'slot', 'points', 'max_length', 'min_words', 'max_words']))->toBe([])
        ->and(json_encode($shown))->not->toContain('secreto')->not->toContain('capital inca');
    // La misma semilla da lo mismo: recargar no vuelve a barajar
    expect($type->present($q->prompt, $q->secret, new Randomizer(new Mt19937(3))))->toBe($shown);
    // Y el formulario recupera lo que escribió el docente
    expect($type->form($q->prompt, $q->secret, $q->feedback))->toMatchArray(match ($kind) {
        'match', 'order', 'drag_words' => $content,
        'short_text' => [...$content, 'case_sensitive' => false],
        default => [],
    });
})->with(KindCatalog::codes());

it('los identificadores no siguen el orden en que se escribió', function (): void {
    $orders = [];
    foreach (range(1, 30) as $seed) {
        $built = KindCatalog::get('order')->build(sampleContent('order'), new Ids($seed));
        $orders[] = array_column($built->prompt['items'], 'text') === sampleContent('order')['items'];
        foreach (range(1, 20) as $shuffle) {
            $shown = KindCatalog::get('order')->present($built->prompt, $built->secret, new Randomizer(new Mt19937($shuffle)));
            expect(array_column($shown['items'], 'id'))->not->toBe($built->secret['sequence']);
        }
    }
    expect(count(array_filter($orders)))->toBeLessThan(8);
});

it('dos fichas con el mismo texto valen lo mismo', function (): void {
    $q = built('drag_words', ['text' => '[la] mesa y [la] silla', 'distractors' => ['el']]);
    [$a, $b] = array_values(array_column(array_filter($q->prompt['bank'], fn (array $c): bool => $c['text'] === 'la'), 'id'));
    $slots = array_keys($q->secret['slots']);
    $type = KindCatalog::get('drag_words');

    foreach ([[$a, $b], [$b, $a]] as $chips) {
        expect($type->grade($q->prompt, $q->secret, ['slots' => array_combine($slots, $chips)]))->toEqual(1);
    }
});

it('explica solo el error que cometió', function (): void {
    $q = built('multi');
    $wrong = KindCatalog::get('multi')->mistakes($q->secret, respond('multi', $q->prompt, ['2', '4']));
    expect(array_values(array_intersect_key($q->feedback, array_flip($wrong))))->toBe(['Es 2 × 2.']);
});

it('no da otra oportunidad cuando fallar ya dice la respuesta', function (): void {
    $two = built('single', ['options' => [['text' => 'Sí', 'correct' => true], ['text' => 'No']]]);
    $one = built('tf', ['statements' => [['text' => 'x', 'value' => true]]]);
    expect(KindCatalog::get('single')->tries($two->prompt))->toBe(1)->and(KindCatalog::get('tf')->tries($one->prompt))->toBe(1)
        ->and(KindCatalog::get('single')->tries(built('single')->prompt))->toBe(2);
});

it('rechaza lo que el docente dejó a medias, y dice dónde', function (string $kind, array $content, string $field): void {
    try {
        built($kind, $content);
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toContain("content.$field");

        return;
    }
    $this->fail('Aceptó un contenido inválido.');
})->with([
    'sin correcta' => ['single', ['options' => [['text' => 'a'], ['text' => 'b']]], 'options'],
    'dos correctas' => ['single', ['options' => [['text' => 'a', 'correct' => true], ['text' => 'b', 'correct' => true]]], 'options'],
    'opción vacía' => ['single', ['options' => [['text' => 'a', 'correct' => true], ['text' => '']]], 'options.1.text'],
    'opción repetida' => ['multi', ['options' => [['text' => 'a', 'correct' => true], ['text' => ' a']]], 'options.1.text'],
    'todas correctas' => ['multi', ['options' => [['text' => 'a', 'correct' => true], ['text' => 'b', 'correct' => true]]], 'options'],
    'afirmación sin valor' => ['tf', ['statements' => [['text' => 'a', 'value' => null]]], 'statements.0.value'],
    'una sola pareja' => ['match', ['pairs' => [['left' => 'a', 'right' => 'b']]], 'pairs'],
    'sobra una que no sobra' => ['match', ['pairs' => [['left' => 'a', 'right' => 'b'], ['left' => 'c', 'right' => 'd']], 'extras' => ['b']], 'extras.0'],
    'dos elementos para ordenar' => ['order', ['items' => ['a', 'b']], 'items'],
    'elemento repetido' => ['order', ['items' => ['a', 'b', 'a']], 'items.2'],
    'sin espacios' => ['drag_words', ['text' => 'Hola'], 'text'],
    'corchete suelto' => ['drag_words', ['text' => 'El [gato duerme'], 'text'],
    'corchetes vacíos' => ['drag_words', ['text' => 'El [] duerme'], 'text'],
    'una sola ficha' => ['drag_words', ['text' => 'El [gato] duerme'], 'distractors'],
    'resultado que no es número' => ['numeric', ['value' => 'cinco'], 'value'],
    'resultado de dos lecturas' => ['numeric', ['value' => '1,500'], 'value'],
    'margen negativo' => ['numeric', ['value' => '5', 'tolerance' => '-1'], 'tolerance'],
    'sin respuesta válida' => ['short_text', ['accepted' => []], 'accepted'],
    'sin criterios' => ['essay', ['criteria' => []], 'criteria'],
    'máximo menor que mínimo' => ['essay', ['min_words' => 50, 'max_words' => 10, 'criteria' => [['text' => 'a', 'points' => 1]]], 'max_words'],
]);

it('lee los números como los escribe una persona', function (string $text, array $readings): void {
    expect(NumberText::readings($text))->toEqualWithDelta($readings, 1e-12);
})->with([
    ['12', [12.0]], ['-3.5', [-3.5]], ['−3,5', [-3.5]], [' 3 / 4 ', [0.75]], ['.5', [0.5]], ['1 500', [1500.0]], ['1,234.5', [1234.5]], ['1.234,5', [1234.5]],
    ['1,500', [1.5, 1500.0]], ['1.500.000', [1500000.0]], ['0,125', [0.125]], ['6.02e3', [6020.0]], ['6,02 × 10^3', [6020.0]], ['2·10^-3', [0.002]],
    ['1/0', []], ['', []], ['abc', []], ['1.2.3', []], ['--1', []], ['1e999', []],
]);

it('quita tildes, pero no confunde la eñe', function (): void {
    expect(PlainText::same('año', 'ano', false, false))->toBeFalse()
        ->and(PlainText::same('Pingüino', 'pinguino', false, false))->toBeTrue()
        ->and(PlainText::same('mamá', 'mama', false, true))->toBeFalse()
        ->and(PlainText::words('Hola, ¿qué tal? 3.5 m²'))->toBe(5);
});
