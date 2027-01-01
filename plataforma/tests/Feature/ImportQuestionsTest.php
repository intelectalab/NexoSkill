<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->import = fn (string $content, string $name = 'banco.xml', bool $save = true): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/import",
        ['file' => UploadedFile::fake()->createWithContent($name, $content), 'level' => 2, 'unit' => 'Mi materia', ...($save ? ['save' => '1'] : [])]);
    // Las de esta institución: la conexión de las pruebas las ve todas
    $this->table = fn (string $name) => School::db()->table($name)->where('tenant_id', $this->school->tenant);
    // Una pregunta de Moodle, y lo que quedó guardado de ella
    $this->one = function (string $type, string $inside, string $text = '¿Cuál es?'): array {
        $data = ($this->import)(moodle("<question type=\"$type\"><name><text>P</text></name><questiontext format=\"html\"><text><![CDATA[$text]]></text></questiontext>$inside</question>"))->assertOk()->json('data');
        expect($data['errors'])->toBe([]);
        $id = ($this->table)('questions')->orderByDesc('created_at')->orderByDesc('id')->value('id');

        return [...$this->school->call('GET', "/questions/$id")->json('data'), 'notes' => $data['ready'][0]['notes']];
    };
});

function moodle(string $questions): string
{
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<quiz>$questions</quiz>";
}

function answers(array $rows): string
{
    return implode('', array_map(fn (array $a): string => "<answer fraction=\"$a[0]\" format=\"html\"><text><![CDATA[$a[1]]]></text>".(isset($a[2]) ? "<feedback><text>$a[2]</text></feedback>" : '').'</answer>', $rows));
}

const SHEET = <<<'CSV'
tipo,tema,nivel,enunciado,opcion_a,opcion_b,opcion_c,opcion_d,correcta,feedback_a,feedback_b,feedback_c,feedback_d,pista,explicacion,imagen,variables,formula,tolerancia
single,Geometría plana,2,"Un triángulo tiene base 10 cm y altura 6 cm. ¿Cuál es su área?",60 cm²,30 cm²,16 cm²,32 cm²,B,"Faltó dividir entre 2.",,"Sumaste.",,"Recuerda la mitad.","Área = 30 cm².",,,,
multi,Números primos,1,"Marca todos los números primos.",2,9,11,15,"A,C",,"9 = 3 × 3.",,,,"2 y 11 son primos.",,,,
tf,Anatomía cardíaca,1,"El ventrículo izquierdo impulsa la sangre hacia la aorta.",,,,,V,,,,,,"La expulsa a la aorta.",,,,
drag_words,Anatomía cardíaca,1,"El corazón tiene [cuatro] cavidades: dos aurículas y dos [ventrículos].",arterias,tres,,,,,,,,,"Dos y dos.",,,,
order,Ecuaciones lineales,2,"Ordena los pasos para resolver 3x + 4 = 19.",Restar 4,Obtener 3x = 15,Dividir entre 3,Obtener x = 5,,,,,,,"Luego x = 5.",,,,
match,Unidades,1,"Relaciona la magnitud con su unidad.",Fuerza => newton,Energía => joule,Potencia => watt,,,,,,,,"N, J, W.",,,,
parametric_num,Porcentajes,2,"Calcula el {a}% de {b}.",,,,,,,,,,,"({a} / 100) × {b} = {ans}",,a=10|20|25;b=100..400/50,a*b/100,0.01
CSV;

it('trae un banco de Excel o CSV como borrador, con sus temas, y no lo repite si se sube otra vez', function (): void {
    $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Matemática', 'title' => 'Numeros Primos'])->assertCreated();

    // Primero solo mira: no guarda nada
    $seen = ($this->import)(SHEET, 'banco.csv', save: false)->assertOk()->json('data');
    expect($seen)->toMatchArray(['saved' => false, 'errors' => [], 'repeated' => 0])->and($seen['ready'])->toHaveCount(7)->and($seen['new_topics'])->toHaveCount(5)
        ->and(($this->table)('questions')->count())->toBe(0)->and(($this->table)('skills')->count())->toBe(2);

    $done = ($this->import)(SHEET, 'banco.csv')->assertOk()->json('data');
    expect($done['ready'])->toHaveCount(7)->and($done['errors'])->toBe([])
        ->and(($this->table)('questions')->pluck('status')->unique()->all())->toBe(['DRAFT'])
        ->and(($this->table)('skills')->count())->toBe(8)
        ->and(($this->table)('skills')->where('title', 'Unidades')->value('unit_title'))->toBe('Mi materia');

    $rows = $this->school->call('GET', "/banks/{$this->bank}/questions")->json('data');
    // En la lista se distinguen aunque el enunciado sea el mismo
    expect(array_column($rows, 'stem'))->toContain('¿Verdadero o falso? El ventrículo izquierdo impulsa la sangre hacia la aorta.', 'Completa el texto. El corazón tiene ');
    $form = fn (string $kind): array => $this->school->call('GET', '/questions/'.collect($rows)->firstWhere('kind', $kind)['id'])->json('data');
    expect($form('single'))->toMatchArray(['level' => 2, 'hint' => 'Recuerda la mitad.', 'explanation' => 'Área = 30 cm².'])
        ->and($form('single')['content']['options'][1])->toMatchArray(['text' => '30 cm²', 'correct' => true])
        ->and($form('multi')['content']['options'][2]['correct'])->toBeTrue()
        ->and($form('tf')['content']['statements'][0]['value'])->toBeTrue()
        ->and($form('match')['content']['pairs'][2])->toBe(['left' => 'Potencia', 'right' => 'watt'])
        ->and($form('quantity')['content'])->toMatchArray(['formula' => 'a*b/100', 'rules' => 'a != 15'])
        ->and($form('quantity')['explanation'])->toBe('({a} / 100) × {b} = {a*b/100}');

    ($this->import)(SHEET, 'banco.csv')->assertOk()->assertJsonPath('data.repeated', 7)->assertJsonPath('data.ready', []);
    expect(($this->table)('questions')->count())->toBe(7);
});

it('una fila dañada no detiene a las demás, y dice qué tiene', function (): void {
    $done = ($this->import)(<<<'CSV'
        Tipo;Tema;Nivel;Enunciado;Opción A;Opción B;Correcta;Explicación
        Opción múltiple;Capitales;1;¿Capital del Perú?;Lima;Cusco;A;Es Lima.
        Opción múltiple;Capitales;1;¿Capital de Chile?;Santiago;Arica;C;
        Dibujo;Capitales;1;¿Capital de Bolivia?;;;;
        Verdadero o falso;Capitales;9;Quito es la capital de Ecuador.;;;V;
        Número;Capitales;1;¿Cuántas regiones tiene el Perú?;;;muchas;
        Respuesta corta;Capitales;;¿Capital de Ecuador?;;;Quito | San Francisco de Quito;
        CSV, 'banco.csv')->assertOk()->json('data');

    expect(array_column($done['ready'], 'number'))->toBe([2, 7])->and(array_column($done['errors'], 'number'))->toBe([3, 4, 5, 6])
        ->and($done['errors'][0]['message'])->toContain('la letra de una opción')->and($done['errors'][1]['message'])->toContain('«Dibujo»')
        ->and($done['errors'][2]['message'])->toContain('del 1 al 5')->and($done['errors'][3]['message'])->toContain('Escribe un número')
        ->and($done['ready'][1]['notes'][0])->toContain('No traía retroalimentación')
        ->and(($this->table)('questions')->count())->toBe(2)
        // Sin nivel en la fila, vale el que eligió el docente
        ->and(($this->table)('questions')->orderByDesc('id')->value('complexity_level'))->toBe(2);
});

it('la plantilla se puede volver a subir tal cual', function (): void {
    $file = $this->school->call('GET', '/questions/import/template')->assertOk()->baseResponse->getFile()->getContent();
    $done = ($this->import)($file, 'plantilla.xlsx')->assertOk()->json('data');

    expect($done['errors'])->toBe([])->and($done['ready'])->toHaveCount(15)
        ->and(array_values(array_unique(array_column($done['ready'], 'kind'))))->toBe(['single', 'multi', 'tf', 'drag_words', 'order', 'match', 'numeric', 'short_text', 'essay', 'quantity', 'value_set', 'interval', 'symbolic', 'multi_stage']);
    ($this->import)($file, 'plantilla.xlsx')->assertJsonPath('data.repeated', 15);
});

it('«Reglas» vale en cualquier lugar y sin mayúsculas; una imposible dice su fila y no se guarda', function (): void {
    $sheet = <<<'CSV'
        reglas,Tipo,Tema,Enunciado,VARIABLES,Fórmula,Explicación
        a*2 != b,Número con variables,Sistemas,¿Cuánto es {a} por {b}?,a=1|2|4; b=2..9,a*b,Se multiplica.
        a > 100,Número con variables,Sistemas,¿Cuánto es {a} más uno?,a=1..9,a+1,Se suma.
        a >,Número con variables,Sistemas,¿Cuánto es {a} más dos?,a=1..9,a+2,Se suma.
        CSV;
    $done = ($this->import)($sheet, 'banco.csv')->assertOk()->json('data');
    expect(array_column($done['ready'], 'number'))->toBe([2])->and(array_column($done['errors'], 'number'))->toBe([3, 4])
        ->and($done['errors'][0]['message'])->toBe('Fila 3: ningún valor de sus variables cumple «a > 100». Cambia la regla o los valores.')
        ->and($done['errors'][1]['message'])->toStartWith('Fila 4, en «Reglas»: ')
        ->and(($this->table)('questions')->count())->toBe(1);
    $saved = $this->school->call('GET', '/questions/'.$done['ready'][0]['id'])->json('data.content');
    expect($saved['rules'])->toBe('a != 3; a*2 != b')->and($saved['variables'])->toHaveCount(2);
});

it('trae conjuntos, intervalos, expresiones y problemas por etapas, y la fila mala dice qué le falta', function (): void {
    $done = ($this->import)(<<<'CSV'
        Tipo,Tema,Enunciado,Correcta,Variables,Fórmula,Unidad,Explicación
        Conjunto de valores,T,Raíces de x^2 = {a^2},a | -a,a=2..9,,,Son dos.
        Conjunto de valores,T,Raíces de x^2 = 9,,,,,Son dos.
        Intervalo,T,Resuelve {a} <= x < 20,"[a, 20)",a=2..9,,,Se incluye el primero.
        Intervalo,T,Resuelve x < 5,entre 1 y 5,,,,No se incluye.
        Expresión,T,Deriva x^{n},,n=2..5,n*x^(n-1),,Baja el exponente.
        Expresión,T,Deriva x^3,,,,,Baja el exponente.
        Por etapas,T,Un auto recorre {d} km en 2 h. | ¿A qué velocidad va? | ¿Cuánto recorre en 5 h?,,d=60..180/20,d/2 | r1*5,km/h | km,Primero la velocidad.
        Por etapas,T,Un auto recorre 60 km. | ¿A qué velocidad va? | ¿Cuánto recorre?,,,30,,Primero la velocidad.
        CSV, 'banco.csv')->assertOk()->json('data');
    expect(array_column($done['ready'], 'number'))->toBe([2, 4, 6, 8])->and(array_column($done['errors'], 'number'))->toBe([3, 5, 7, 9])
        ->and($done['errors'][0]['message'])->toContain('2 | -3')->and($done['errors'][1]['message'])->toContain('[2, 5)')->and($done['errors'][2]['message'])->toContain('«Fórmula»')->and($done['errors'][3]['message'])->toContain('una fórmula por etapa');
    $form = fn (int $i): array => $this->school->call('GET', "/questions/{$done['ready'][$i]['id']}")->json('data');
    expect($form(0)['content']['items'])->toBe(['a', '-a'])->and($form(1)['content'])->toMatchArray(['low' => 'a', 'high' => '20', 'with_low' => true, 'with_high' => false])
        ->and($form(2)['content']['expected'])->toBe('n*x^(n-1)')->and($form(3)['stem'])->toBe('Un auto recorre {d} km en 2 h.')
        ->and($form(3)['content']['stages'][1])->toMatchArray(['text' => '¿Cuánto recorre en 5 h?', 'formula' => 'r1*5', 'unit' => 'km']);
});

it('lo exportado a Excel se vuelve a traer igual, con sus reglas y sus categorías', function (): void {
    $template = $this->school->call('GET', '/questions/import/template')->baseResponse->getFile()->getContent();
    ($this->import)($template, 'plantilla.xlsx')->assertJsonCount(15, 'data.ready');
    // Una que ninguna hoja sabe decir se cuenta aparte
    $topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['title' => 'Memoria'])->json('topic_id');
    $this->school->call('POST', "/banks/{$this->bank}/questions", question($topic, 'memory_pairs'))->assertCreated();
    $out = $this->school->call('GET', "/banks/{$this->bank}/export?format=xlsx")->assertOk()->json('data');
    expect($out['count'])->toBe(15)->and($out['left_out'])->toBe(['memory_pairs' => 1])->and($out['name'])->toBe('preguntas.xlsx');

    $file = base64_decode($out['text']);
    ($this->import)($file, 'preguntas.xlsx', save: false)->assertJsonPath('data.repeated', 15)->assertJsonPath('data.errors', []);
    $all = fn (): array => School::db()->table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->where('v.tenant_id', $this->school->tenant)->where('v.kind', 'quantity')->get(['s.answer_key_json'])->map(fn ($r): string => json_decode($r->answer_key_json, true)['rules'])->sort()->values()->all();
    expect($all())->toBe(['a != 15', 'd > 40*t']);
});

it('de Moodle trae la materia y el tema de cada categoría', function (): void {
    $category = fn (string $path): string => "<question type=\"category\"><category><text>$path</text></category></question>";
    $question = fn (string $text): string => "<question type=\"numerical\"><name><text>N</text></name><questiontext><text>$text</text></questiontext><answer fraction=\"100\"><text>120</text><tolerance>0.01</tolerance></answer></question>";
    ($this->import)(moodle($question('Uno').$category('$course$/top/Física/Velocidad y km//h').$question('Dos').$category('$course$/Geometría plana').$question('Tres')))->assertOk()
        ->assertJsonPath('data.new_topics', ['Mi materia › banco', 'Física › Velocidad y km/h', 'Geometría plana']);
});

it('convierte cada tipo de Moodle', function (): void {
    $single = ($this->one)('multichoice', '<generalfeedback><text>Es la mitad.</text></generalfeedback><single>true</single>'.answers([['0', '60 cm<sup>2</sup>', 'Faltó dividir.'], ['100', '<p>30 cm<sup>2</sup></p>']]), '<p>Base <b>10&nbsp;cm</b> y altura 6 cm.</p><p>¿Área?</p>');
    expect($single)->toMatchArray(['kind' => 'single', 'stem' => "Base **10 cm** y altura 6 cm.\n\n¿Área?", 'explanation' => 'Es la mitad.', 'status' => 'DRAFT', 'notes' => []])
        ->and($single['content']['options'])->toBe([['text' => '60 cm²', 'correct' => false, 'feedback' => 'Faltó dividir.'], ['text' => '30 cm²', 'correct' => true, 'feedback' => '']]);

    $multi = ($this->one)('multichoice', '<single>false</single>'.answers([['50', '2'], ['50', '3'], ['-100', '4']]));
    expect($multi['kind'])->toBe('multi')->and(array_column($multi['content']['options'], 'correct'))->toBe([true, true, false])->and($multi['explanation'])->toBe('')->and($multi['notes'][0])->toContain('No traía retroalimentación');

    $tf = ($this->one)('truefalse', answers([['0', 'true', 'Refleja la del Sol.'], ['100', 'false']]), 'La Luna tiene luz propia.');
    expect($tf['content']['statements'])->toBe([['text' => 'La Luna tiene luz propia.', 'value' => false, 'feedback' => 'Refleja la del Sol.']]);

    $short = ($this->one)('shortanswer', '<usecase>1</usecase>'.answers([['100', 'Lima'], ['100', '*Ciudad de los Reyes*'], ['50', 'lima']]));
    expect($short['content'])->toMatchArray(['accepted' => ['Lima', 'Ciudad de los Reyes'], 'case_sensitive' => true])->and($short['notes'])->toHaveCount(3);

    $pair = fn (string $a, string $b): string => "<subquestion><text>$a</text><answer><text>$b</text></answer></subquestion>";
    expect(($this->one)('matching', $pair('Perú', 'Lima').$pair('Chile', 'Santiago').$pair('', 'Quito'))['content'])
        ->toBe(['pairs' => [['left' => 'Perú', 'right' => 'Lima'], ['left' => 'Chile', 'right' => 'Santiago']], 'extras' => ['Quito']]);

    $essay = ($this->one)('essay', '<defaultgrade>4.0</defaultgrade><minwordlimit>50</minwordlimit><graderinfo><text>Menciona el ahorro.</text></graderinfo>');
    expect($essay['content'])->toMatchArray(['min_words' => 50, 'max_words' => null, 'model_answer' => 'Menciona el ahorro.', 'criteria' => [['text' => 'Responde lo que se pide', 'points' => 4]]]);

    $box = fn (string $tag, string ...$words): string => implode('', array_map(fn (string $w): string => "<$tag><text>$w</text><group>1</group></$tag>", $words));
    expect(($this->one)('ddwtos', $box('dragbox', 'cuatro', 'tres', 'ventrículos'), 'Tiene [[1]] cavidades [así]: dos son [[3]].')['content'])
        ->toBe(['text' => 'Tiene [cuatro] cavidades (así): dos son [ventrículos].', 'distractors' => ['tres']])
        ->and(($this->one)('gapselect', $box('selectoption', 'es', 'son'), 'Dos [[2]] pares.')['content'])->toBe(['text' => 'Dos [son] pares.', 'distractors' => ['es']])
        ->and(($this->one)('cloze', '', 'La capital es {1:SHORTANSWER:=Lima#Bien~%50%Callao} y 2+2 es {2:NUMERICAL:=4:0.1}, no {1:MULTICHOICE:cinco~=seis\\}}.')['content'])
        ->toHaveKey('text', 'La capital es [Lima] y 2+2 es [4], no [seis}].')->toHaveKey('distractors')
        ->and(($this->table)('audit_events')->where('action', 'question.imported')->count())->toBe(9);
});

it('avisa lo que no llega: imágenes dañadas y tipos que aquí no existen', function (): void {
    $question = fn (string $type, string $text, string $extra = ''): string => "<question type=\"$type\"><name><text>De $type</text></name><questiontext format=\"html\"><text><![CDATA[$text]]></text>$extra</questiontext><generalfeedback><text>Porque sí.</text></generalfeedback>".answers([['100', '5']]).'</question>';
    $done = ($this->import)(moodle(
        $question('numerical', '<img src="@@PLUGINFILE@@/a.png"> ¿Cuántos ves?', '<file name="a.png" encoding="base64">AAAA</file>')
        .$question('numerical', 'Halla «math»«mfrac»«mn»10«/mn»«/mfrac»«/math»').$question('calculated', 'Suma {a}+{b}').$question('raro', 'Hola')
    ))->assertOk()->json('data');

    expect($done['ready'][0]['notes'])->toHaveCount(1)->and($done['ready'][0]['notes'][0])->toContain('imagen')->and($done['ready'][1]['notes'][0])->toContain('fórmula')
        ->and($done['errors'])->toBe([['number' => 3, 'line' => null, 'name' => 'Suma {a}+{b}', 'message' => 'Es una calculada y no trae los valores de sus variables. Expórtala de nuevo desde Moodle.', 'before' => 'Suma {a}+{b}'],
            ['number' => 4, 'line' => null, 'name' => 'Hola', 'message' => 'No se trae este tipo: «raro».', 'before' => 'Hola']]);
});

it('rechaza un archivo peligroso, roto o vacío, y no guarda nada', function (string $content, string $name, string $message): void {
    expect(($this->import)($content, $name)->assertJsonValidationErrorFor('file')->json('errors.file.0'))->toContain($message)
        ->and(($this->table)('questions')->count())->toBe(0)->and(($this->table)('skills')->count())->toBe(0);
})->with([
    'entidad externa' => ['<?xml version="1.0"?><!DOCTYPE quiz [<!ENTITY x SYSTEM "file:///etc/passwd">]><quiz><question type="essay"><name><text>&x;</text></name></question></quiz>', 'a.xml', 'por seguridad'],
    'entidad en otra codificación' => [(string) mb_convert_encoding('<?xml version="1.0" encoding="UTF-16"?><!DOCTYPE quiz [<!ENTITY x "a">]><quiz/>', 'UTF-16', 'UTF-8'), 'a.xml', 'por seguridad'],
    'otro XML' => ['<html/>', 'a.xml', 'No es un banco de Moodle'],
    'XML roto' => ['<quiz><question>', 'a.xml', 'No es un banco de Moodle'],
    'sin preguntas' => ['<quiz></quiz>', 'a.xml', 'no tiene preguntas'],
    'sin columnas' => ["Nombre;Nota\nAna;15", 'a.csv', 'Faltan estas columnas'],
    'no es un Excel' => ['hola', 'a.xlsx', 'No se pudo leer'],
    'otro formato' => ['%PDF-1.4', 'a.pdf', 'Moodle (.xml), Word (.docx), de texto (.txt), Excel'],
    'demasiadas' => ["Tipo;Tema;Enunciado\n".str_repeat("Ordenar;T;E\n", 501), 'a.csv', 'más de 500'],
]);

it('solo trae a un banco quien puede escribir en él', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    ($this->import)(SHEET, 'banco.csv')->assertForbidden();
    $this->school->call('GET', '/questions/import/template')->assertForbidden();
    $this->school->call('POST', '/questions/publish', ['question_ids' => []])->assertForbidden();
});

it('publica varios borradores de una vez, solo los propios', function (): void {
    ($this->import)(SHEET, 'banco.csv')->assertOk();
    $ids = ($this->table)('questions')->pluck('id')->all();
    $this->school->person('TEACHER', 'otra@ejemplo.test');
    $as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();

    $as('otra@ejemplo.test');
    $this->school->call('POST', '/questions/publish', ['question_ids' => $ids])->assertForbidden();
    expect(($this->table)('questions')->where('status', 'PUBLISHED')->count())->toBe(0);

    $as('docente@ejemplo.test');
    $this->school->call('POST', '/questions/publish', ['question_ids' => array_slice($ids, 0, 3)])->assertNoContent();
    $this->school->call('POST', '/questions/publish', ['question_ids' => $ids])->assertNoContent();
    expect(($this->table)('questions')->where('status', 'PUBLISHED')->whereNotNull('current_version_id')->count())->toBe(7)
        ->and(($this->table)('audit_events')->where('action', 'question.published')->count())->toBe(7);
});
