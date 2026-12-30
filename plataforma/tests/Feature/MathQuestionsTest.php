<?php

declare(strict_types=1);

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Álgebra', 'title' => 'Ecuaciones'])->json('topic_id');
    $this->create = fn (string $kind, array $over = []) => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, $over));
    // El servicio de matemática, apagado o encendido
    $this->down = fn () => Http::fake(fn () => throw new ConnectionException('apagado'));
    $this->up = function (): void {
        Http::swap(new Factory);
        Cache::flush();
    };
    $this->answer = fn (string $path, string $q, array $response, ?string $key = null) => $this->school->call('POST', "$path/questions/$q", ['key' => $key ?? (string) Str::uuid(), 'response' => $response]);
});

it('si el servicio de matemática se cae, no se pierde el intento ni se marca incorrecto', function (string $kind, array $right): void {
    [$course, $item] = activity($this->school, [($this->create)($kind)->assertCreated()->json('data.id')], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $shown = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
    $key = (string) Str::uuid();

    ($this->down)();
    // Apagado, y también mientras se da por caído
    foreach ([1, 2] as $_) {
        ($this->answer)($path, $shown['id'], $right, $key)->assertStatus(503)->assertJsonPath('code', 'EVALUATOR_UNAVAILABLE');
    }
    expect(School::db()->table('submission_answers')->where('user_id', $this->ana)->count())->toBe(0);
    // La pregunta se sigue viendo, abierta y sin resultado
    $this->school->call('GET', $path)->assertOk()->assertJsonPath('data.content.activity.questions.0.result', null)->assertJsonPath('data.content.activity.finished', false);

    ($this->up)();
    ($this->answer)($path, $shown['id'], $right, $key)->assertOk()->assertJsonPath('data.finished', true);
    expect(School::db()->table('submission_answers')->where('user_id', $this->ana)->pluck('attempt_number')->all())->toBe([1]);
})->with([
    'fórmula' => ['symbolic', ['text' => '3x + x^2']],
    'paso a paso' => ['stepwise', ['lines' => ['3x = 15', 'x = 5']]],
    'desarrollo' => ['worked_solution', ['lines' => ['a', 'b'], 'final' => 'x^2/2']],
]);

it('una torre de potencias se rechaza sin gastar el intento, y quien insiste con cálculos eternos espera', function (): void {
    [$course, $item] = activity($this->school, [($this->create)('symbolic')->assertCreated()->json('data.id')], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $shown = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
    ($this->answer)($path, $shown['id'], ['text' => 'x+(((((9^20)^20)^20)^20)^20)^20'])->assertUnprocessable()->assertJsonPath('errors.response.0', 'Ese número es demasiado grande. No gastaste el intento.');
    expect(School::db()->table('submission_answers')->where('user_id', $this->ana)->count())->toBe(0);

    Http::fake(['*' => Http::response(['message' => 'Esa expresión es demasiado larga de calcular.', 'too_hard' => true], 422)]);
    foreach (range(1, 5) as $_) {
        ($this->answer)($path, $shown['id'], ['text' => 'x'])->assertUnprocessable();
    }
    Http::assertSentCount(5);
    ($this->answer)($path, $shown['id'], ['text' => 'x'])->assertUnprocessable()->assertSee('Espera un minuto');
    Http::assertSentCount(5);
});

it('un circuito ya preparado se rinde aunque el servicio esté caído', function (): void {
    [$course, $item] = activity($this->school, [($this->create)('multi_part')->assertCreated()->json('data.id')], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    ($this->down)();
    $shown = $this->school->call('GET', $path)->assertOk()->json('data.content.activity.questions.0');
    $parts = array_column($shown['prompt']['parts'], 'id');
    ($this->answer)($path, $shown['id'], ['parts' => [$parts[0] => ['value' => '8', 'unit' => ''], $parts[1] => ['value' => '1.333', 'unit' => 'kΩ'], $parts[2] => ['value' => '16', 'unit' => '']]])
        ->assertOk()->assertJsonPath('data.result.state', 'CORRECT');
});

it('con el servicio caído no se guarda una pregunta a medias', function (): void {
    ($this->down)();
    ($this->create)('symbolic')->assertStatus(503);
    expect(School::db()->table('questions')->where('skill_id', $this->topic)->count())->toBe(0);
    ($this->up)();
    ($this->create)('symbolic')->assertCreated();
});

it('cada alumno recibe sus números, y al recargar son los mismos', function (): void {
    $content = ['variables' => [['name' => 'a', 'from' => 2, 'to' => 400, 'step' => 1]], 'rules' => '', 'formula' => '3*a', 'unit' => 'm'];
    $id = ($this->create)('quantity', ['stem' => 'El triple de {a} metros', 'hint' => 'Multiplica {a}', 'explanation' => 'Es {3*a}', 'content' => $content])->assertCreated()
        ->assertJsonPath('data.stem', 'El triple de {a} metros')->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->beto]]);
    $path = "/learn/courses/$course/items/$item";

    foreach (['ana', 'beto'] as $who) {
        ($this->as)("$who@ejemplo.test");
        $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
        expect(sscanf($q['prompt']['stem'], 'El triple de %d metros'))->toBe([$a = (int) filter_var($q['prompt']['stem'], FILTER_SANITIZE_NUMBER_INT)])
            ->and($this->school->call('GET', $path)->json('data.content.activity.questions.0.prompt'))->toBe($q['prompt']);
        ($this->answer)($path, $q['id'], ['value' => '1', 'unit' => 'm'])->assertJsonPath('data.result.hint', "Multiplica $a");
        // Unidad olvidada: se avisa y sigue teniendo su segunda oportunidad
        ($this->answer)($path, $q['id'], ['value' => (string) (3 * $a), 'unit' => ''])->assertJsonValidationErrorFor('response');
        ($this->answer)($path, $q['id'], ['value' => (string) (0.003 * $a), 'unit' => 'km'])->assertJsonPath('data.result.state', 'CORRECT')->assertJsonPath('data.result.explanation', 'Es '.(3 * $a));
    }
});

it('dice en qué línea se equivocó, sin decir la respuesta', function (): void {
    [$course, $item] = activity($this->school, [($this->create)('stepwise')->json('data.id')], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->assertJsonPath('data.content.activity.questions.0.prompt.equation', '3*x + 4 = 19')->json('data.content.activity.questions.0.id');

    // Mal escrita o sin terminar: no gasta el intento
    ($this->answer)($path, $q, ['lines' => ['3x = 15', 'x = = 5']])->assertStatus(422)->assertJsonPath('errors.response.0', 'Línea 2: Cada línea lleva un solo signo «=». No gastaste el intento.');
    ($this->answer)($path, $q, ['lines' => ['3x = 19 - 4', '3x = 15']])->assertJsonValidationErrorFor('response');
    $retry = ($this->answer)($path, $q, ['lines' => ['3x = 15', 'x = 12']])->assertJsonPath('data.result.state', 'RETRY')->json('data.result');
    expect($retry['feedback'][0])->toContain('línea 2')->and($retry)->not->toHaveKey('solution');
    ($this->answer)($path, $q, ['lines' => ['3x = 15', 'x = 5']])->assertJsonPath('data.result.state', 'CORRECT');
});

it('un desarrollo queda para el docente, con su resultado final ya comprobado', function (): void {
    [$course, $item] = activity($this->school, [($this->create)('worked_solution')->json('data.id')], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0.id');
    ($this->answer)($path, $q, ['lines' => ['Integro', 'Evalúo'], 'final' => 'x^2'])->assertJsonPath('data.result.state', 'SENT')->assertJsonPath('data.result.feedback', ['Tu resultado final no es el esperado.'])->assertJsonPath('data.percent', null);
    expect(School::db()->table('manual_reviews')->where('user_id', $this->ana)->count())->toBe(1);
});

it('avisa al docente antes de publicar algo que no se puede corregir', function (string $kind, array $over, string $field): void {
    $content = [...sampleContent($kind), ...$over['content'] ?? []];
    ($this->create)($kind, [...$over, 'content' => $content])->assertJsonValidationErrorFor($field);
    expect(School::db()->table('questions')->where('skill_id', $this->topic)->count())->toBe(0);
})->with([
    'ecuación sin solución' => ['stepwise', ['content' => ['equation' => 'x^2 = -a']], 'content.equation'],
    'ecuación que vale siempre' => ['stepwise', ['content' => ['equation' => 'x + a = a + x']], 'content.equation'],
    'llaves con una letra que no existe' => ['quantity', ['stem' => 'Mide {z}'], 'stem'],
    'explicación que divide entre cero' => ['quantity', ['explanation' => 'Es {1/(a-3)}'], 'explanation'],
    'código donde va una fórmula' => ['symbolic', ['content' => ['expected' => '__import__("os")']], 'content.expected'],
]);

it('lo escrito en el editor visual se corrige igual que lo escrito como texto', function (string $kind, array $response, array $over = []): void {
    ($this->up)();
    $this->school->call('POST', '/questions/preview', [...question($this->topic, $kind, $over), 'seed' => 7, 'response' => $response])->assertOk()->assertJsonPath('data.result.state', 'CORRECT');
})->with([
    'fórmula' => ['symbolic', ['text' => '\(x\left(x+3\right)\)']],
    'paso a paso' => ['stepwise', ['lines' => ['\(3x=15\)', '\(x=\frac{15}{3}\)', 'x = 5']]],
    'con letras' => ['letter_formula', ['text' => '\(\frac{PL}{4}\)']],
    'función que cumple' => ['satisfies', ['text' => '\(y\left(x\right)=2e^{3x}\)']],
    'integral' => ['integral', ['text' => '\(5x^3+C\)'], ['content' => ['variables' => [], 'rules' => '', 'integrand' => '15*x^2', 'letter' => 'x', 'expected' => '5*x^3', 'positive' => false, 'wrong' => []]]],
    'f(t)' => ['time_function', ['text' => '\(v\left(t\right)=12-12e^{-\frac{t}{2}}\)'], ['content' => ['variables' => [], 'rules' => '', 'ask' => 'formula', 'name' => 'v', 'unit' => 'V', 'start' => '0', 'end' => '12', 'tau' => '2']]],
]);

it('una fórmula que solo se puede mostrar no gasta el intento', function (string $kind, array $response): void {
    [$course, $item] = activity($this->school, [($this->create)($kind)->assertCreated()->json('data.id')], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $shown = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
    ($this->answer)($path, $shown['id'], $response)->assertUnprocessable()->assertJsonPath('errors.response.0', 'No entendemos esa fórmula. No gastaste el intento.');
    expect(School::db()->table('submission_answers')->where('user_id', $this->ana)->count())->toBe(0);
})->with([
    'integral' => ['symbolic', ['text' => '\(\int x\,dx\)']],
    'a medias' => ['symbolic', ['text' => '\(\frac{}{4}\)']],
    'un renglón' => ['stepwise', ['lines' => ['3x = 15', '\(\sum x\)']]],
]);

it('convierte una fórmula del editor visual para quien prefiere escribir como texto', function (): void {
    ($this->as)('ana@ejemplo.test');
    $this->school->call('POST', '/formulas/line', ['latex' => '\frac{PL}{4}'])->assertOk()->assertJsonPath('data.line', '((P*L)/(4))');
    $this->school->call('POST', '/formulas/line', ['latex' => '\int x'])->assertJsonValidationErrors('latex');
    $this->school->call('DELETE', '/session');
    $this->school->call('POST', '/formulas/line', ['latex' => 'x'])->assertUnauthorized();
});

it('una pregunta no guarda en sus fórmulas nada que se pueda ejecutar o abrir', function (string $latex): void {
    ($this->create)('symbolic', ['stem' => "Mira \\($latex\\)"])->assertJsonValidationErrors('stem');
})->with(['\href{javascript:alert(1)}{x}', '\input{/etc/passwd}', '\htmlData{a=b}{x}']);

it('«tal cual» pide la forma, y lo que vale lo mismo escrito de otra manera recibe un aviso', function (string $kind, array $content, string $text, string $state, string $formula): void {
    ($this->up)();
    $asked = [...question($this->topic, $kind), 'content' => [...sampleContent($kind), 'variables' => [], ...$content]];
    $seen = $this->school->call('POST', '/questions/preview', [...$asked, 'seed' => 7, 'response' => ['text' => $text]])->assertOk()->assertJsonPath('data.result.state', $state)->json('data.result');
    if ($state !== 'CORRECT') {
        expect($seen)->not->toHaveKey('solution')->and(implode($seen['feedback']))->toContain($state === 'RETRY' && $formula !== '' ? 'Vale lo mismo' : '');
    } else {
        expect($seen['solution']['formula'])->toBe($formula);
    }
})->with([
    'simplifica 2/4, sin simplificar' => ['symbolic', ['expected' => '1/2', 'criterion' => 'exact'], '2/4', 'RETRY', '1/2'],
    'simplifica 2/4' => ['symbolic', ['expected' => '1/2', 'criterion' => 'exact'], '\(\frac{1}{2}\)', 'CORRECT', '1/2'],
    'por omisión valen las dos' => ['symbolic', ['expected' => '1/2'], '2/4', 'CORRECT', '1/2'],
    'factoriza' => ['symbolic', ['expected' => '2(x+1)(x-1)', 'criterion' => 'exact'], '(x-1)*2*(x+1)', 'CORRECT', '2(x+1)(x-1)'],
    'factoriza, sin factorizar' => ['symbolic', ['expected' => '2(x+1)(x-1)', 'criterion' => 'exact'], '2x^2 - 2', 'RETRY', 'x'],
    'factoriza, mal' => ['symbolic', ['expected' => '(x+1)(x-1)', 'criterion' => 'exact'], '(x+1)(x-2)', 'RETRY', ''],
    'con la constante' => ['symbolic', ['expected' => 'x^3/3', 'constant' => true, 'criterion' => 'exact'], 'C + x^3/3', 'CORRECT', 'x^3/3 + C'],
    'con letras' => ['letter_formula', ['expected' => 'P*L/4', 'criterion' => 'exact'], '0.25*P*L', 'RETRY', 'x'],
    'con números complejos' => ['symbolic', ['expected' => '2i', 'complex' => true], '(1+i)^2', 'CORRECT', '2*i'],
    'fasores' => ['letter_formula', ['expected' => 'R + j*w*L', 'complex' => true, 'wrong' => [['formula' => 'R + w*L', 'message' => 'Falta la j.']]], 'w L i + R', 'CORRECT', 'R + j*w*L'],
    'funciones nuevas' => ['symbolic', ['expected' => 'sinh(x)'], '\(\frac{e^x-e^{-x}}{2}\)', 'CORRECT', 'sinh(x)'],
]);

it('sin marcarlo, la i es una letra que la pregunta no usa', function (): void {
    ($this->up)();
    $this->school->call('POST', '/questions/preview', [...question($this->topic, 'symbolic'), 'seed' => 7, 'response' => ['text' => 'x + i']])->assertUnprocessable();
});

it('el alumno recibe el criterio y dónde escribir, y nunca la respuesta', function (): void {
    ($this->up)();
    $content = [...sampleContent('symbolic'), 'variables' => [], 'expected' => '(x+1)(x-7)', 'criterion' => 'exact', 'field' => 'plain'];
    $id = ($this->create)('symbolic', ['content' => $content])->assertCreated()->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $prompt = $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk()->json('data.content.activity.questions.0.prompt');
    expect($prompt)->toMatchArray(['letters' => ['x'], 'criterion' => 'exact', 'field' => 'plain'])->and(json_encode($prompt))->not->toContain('x-7');
});

it('el mensaje de un error típico llega al cerrar la pregunta, con el número de cada quien, y no antes', function (): void {
    $content = ['variables' => [['name' => 'a', 'from' => 3, 'to' => 9, 'step' => 1]], 'rules' => '', 'formula' => '3*a', 'unit' => '', 'others' => [], 'tolerance' => '',
        'wrong' => [['formula' => '3+a', 'message' => 'Sumaste 3 y {a}.'], ['formula' => 'a/3', 'message' => 'Dividiste.'], ['formula' => 'a^3', 'message' => 'Elevaste.']]];
    $id = ($this->create)('quantity', ['stem' => 'El triple de {a}', 'explanation' => '[[video:https://www.youtube.com/watch?v=aqz-KE-bpKQ]]', 'content' => $content])->assertCreated()->assertJsonPath('data.content.wrong.1.message', 'Dividiste.')->json('data.id');
    ($this->create)('quantity', ['content' => [...$content, 'wrong' => [['formula' => 'a + 6', 'message' => 'Igual si a = 3']]]])->assertJsonValidationErrorFor('content.wrong.0.formula');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $shown = $this->school->call('GET', $path);
    $q = $shown->json('data.content.activity.questions.0');
    expect($shown->getContent())->not->toContain('Sumaste')->not->toContain('Dividiste');

    $a = (int) filter_var($q['prompt']['stem'], FILTER_SANITIZE_NUMBER_INT);
    $falls = ['value' => (string) (3 + $a), 'unit' => ''];
    expect(($this->answer)($path, $q['id'], $falls)->assertJsonPath('data.result.state', 'RETRY')->getContent())->not->toContain('Sumaste');
    ($this->answer)($path, $q['id'], $falls)->assertJsonPath('data.result.state', 'WRONG')->assertJsonPath('data.result.feedback', ["Sumaste 3 y $a."])->assertJsonPath('data.result.explanation', '[[video:https://www.youtube.com/watch?v=aqz-KE-bpKQ]]');
    // Al volver a mirarla sigue ahí
    expect($this->school->call('GET', $path)->json('data.content.activity.questions.0.result.feedback'))->toBe(["Sumaste 3 y $a."]);
});
