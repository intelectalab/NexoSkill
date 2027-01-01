<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamStore;
use App\Modules\Questions\Application\MathService;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Variants;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\School;
use Tests\TestCase;

const EXPLANATION = 'EXPLICACION-RESERVADA';
const HINT = 'PISTA-RESERVADA';
const PLATFORM = 'http://admin.nexoskill.test/api/v1/platform';
const LANDING = 'http://nexoskill.test/api/v1/landing';

pest()->extend(TestCase::class)->in('Feature', 'Isolation');
// Sin base de datos: solo lo que calcula el código
pest()->extend(Illuminate\Foundation\Testing\TestCase::class)->in('Unit');

/** @return list<string> tablas con tenant_id que la aplicación puede leer */
function tenantTables(): array
{
    return array_column(DB::select("select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
        where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and has_table_privilege('nexo_app', c.oid, 'SELECT') order by 1"), 'name');
}

/** Contenido válido de cada tipo, como lo envía el formulario. Lo que no debe llegar al alumno lleva RESERVADO. */
function sampleContent(string $kind): array
{
    $audio = ['id' => School::$audio, 'name' => 'dialogo.mp3'];
    $image = ['id' => School::$image, 'ratio' => 1.5];
    $spots = [['name' => 'Aurícula', 'x' => 30.0, 'y' => 20.0, 'r' => 6.0], ['name' => 'Ventrículo', 'x' => 60.0, 'y' => 70.0, 'r' => 10.0]];
    $questions = [
        ['text' => '¿Dónde nació?', 'feedback' => 'RESERVADO: vuelve al inicio.', 'options' => [['text' => 'Ica', 'correct' => true], ['text' => 'Tacna', 'correct' => false], ['text' => 'Piura', 'correct' => false]]],
        ['text' => '¿Volvió?', 'feedback' => '', 'options' => [['text' => 'Sí', 'correct' => false], ['text' => 'No', 'correct' => true]]],
    ];

    // Con una sola combinación posible, para saber qué debe salir
    $a = [['name' => 'a', 'from' => 3, 'to' => 3, 'step' => 1]];

    return match ($kind) {
        'symbolic' => ['variables' => $a, 'rules' => '', 'expected' => 'x^2 + a*x', 'positive' => false, 'constant' => false],
        'stepwise' => ['variables' => $a, 'rules' => '', 'equation' => 'a*x + 4 = 19', 'min_lines' => 2],
        'balance' => ['left' => ['boxes' => 3, 'weights' => 2], 'right' => ['boxes' => 1, 'weights' => 10]],
        'paint_parts' => ['shape' => 'bar', 'parts' => 8, 'needed' => 6],
        'curve_drag' => ['family' => 'parabola', 'h' => 2.0, 'v' => -1.0, 'c' => 1.0],
        'quantity' => ['variables' => $a, 'rules' => '', 'formula' => '24*a', 'unit' => 'km/h', 'others' => [], 'tolerance' => 1.0],
        'multi_stage' => ['variables' => $a, 'rules' => '', 'stages' => [
            ['text' => 'Área de {a} por 4', 'formula' => '4*a', 'unit' => 'm^2', 'others' => ['m', 'm^3'], 'tolerance' => ''],
            ['text' => 'Costo, a 5 soles', 'formula' => '5*r1', 'unit' => '', 'others' => [], 'tolerance' => '']]],
        'match_chart' => ['type' => 'curve', 'size' => 5, 'pairs' => [['text' => 'Sube', 'data' => 'x'], ['text' => 'Baja', 'data' => '-x'], ['text' => 'Es una parábola', 'data' => 'x^2 - 1']]],
        'worked_solution' => ['min_lines' => 2, 'final' => 'x^2/2', 'criteria' => [['text' => 'Plantea', 'points' => 2], ['text' => 'Concluye', 'points' => 3]], 'model_answer' => 'Modelo secreto'],
        'multi_part' => ['variables' => $a, 'rules' => '', 'elements' => [
            ['type' => 'V', 'name' => 'V1', 'from' => [0, 0], 'to' => [0, 2], 'value' => '4*a', 'unit' => 'V', 'control' => ''],
            ['type' => 'R', 'name' => 'R1', 'from' => [0, 0], 'to' => [2, 0], 'value' => '2', 'unit' => 'kΩ', 'control' => ''],
            ['type' => 'R', 'name' => 'R2', 'from' => [2, 0], 'to' => [2, 2], 'value' => '4', 'unit' => 'kΩ', 'control' => ''],
            ['type' => 'W', 'name' => '', 'from' => [0, 2], 'to' => [2, 2], 'value' => '', 'unit' => '', 'control' => '']],
            'terminals' => [[2, 0], [2, 2]], 'parts' => [
                ['ask' => 'v', 'text' => 'Voltaje en R2', 'element' => 'R2', 'formula' => '', 'unit' => 'V', 'show_unit' => true, 'tolerance' => 1.0, 'points' => 2],
                ['ask' => 'rth', 'text' => 'Resistencia', 'element' => '', 'formula' => '', 'unit' => 'Ω', 'show_unit' => false, 'tolerance' => 1.0, 'points' => 1],
                ['ask' => 'own', 'text' => 'El doble del voltaje', 'element' => '', 'formula' => '2*r1', 'unit' => 'V', 'show_unit' => true, 'tolerance' => '', 'points' => 1]]],
        'trace_mark' => ['rhythm' => 'regular', 'rate' => 75, 'ask' => 'all'],
        'heart_sound' => ['rhythm' => 'irregular', 'rate' => 80, 'options' => [['text' => 'Regular', 'correct' => false, 'feedback' => 'RESERVADO: escucha los espacios.'], ['text' => 'Irregular', 'correct' => true, 'feedback' => ''], ['text' => 'No late', 'correct' => false, 'feedback' => '']]],
        'trace_measure' => ['ask' => 'rr', 'rate' => 60, 'pr' => 0.16, 'margin' => 1],
        'fold_box' => ['side' => 24.0, 'margin' => 0.5, 'show_volume' => false],
        'tangent' => ['curve' => 'x^3/3 - x', 'size' => 5, 'slope' => 0.0, 'margin' => 0.15, 'show_slope' => true],
        'integral' => ['variables' => $a, 'rules' => '', 'integrand' => '3*a*x^2', 'letter' => 'x', 'expected' => 'a*x^3', 'positive' => false, 'wrong' => [['formula' => '3*a*x^3', 'message' => 'RESERVADO: divide entre el exponente nuevo.']]],
        'letter_formula' => ['variables' => [], 'rules' => '', 'expected' => 'P*L/4', 'positive' => true, 'wrong' => [['formula' => 'P*L/2', 'message' => 'RESERVADO: la reacción es la mitad.']]],
        'split_quantity' => ['variables' => $a, 'rules' => '', 'formula' => '100*a/9', 'unit' => 'MPa', 'others' => ['kN', 'm'], 'decimals' => 1],
        'param_single' => ['variables' => $a, 'rules' => '', 'formula' => '12/a', 'unit' => 'A', 'wrong' => [['formula' => 'a/12', 'message' => 'RESERVADO: invertiste la división.'], ['formula' => '12*a', 'message' => ''], ['formula' => '4', 'message' => '']]],
        'param_tf' => ['variables' => $a, 'rules' => '', 'statement' => 'El apoyo está a {a} m: soporta más.', 'condition' => 'a < 5', 'message' => 'RESERVADO: el más cercano soporta más.'],
        'matrix' => ['variables' => $a, 'rules' => '', 'operation' => 'multiply', 'given' => [['cells' => [['1', 'a'], ['0', '2']]], ['cells' => [['4'], ['1/2']]]], 'result' => [['', ''], ['', '']]],
        'value_set' => ['variables' => $a, 'rules' => '', 'items' => ['-1 + a*i', '-1 - a*i']],
        'interval' => ['variables' => $a, 'rules' => '', 'low' => 'a - 1', 'high' => 'a + 1', 'with_low' => true, 'with_high' => false],
        'diagram_draw' => ['diagram' => 'shear', 'length' => 6.0, 'loads' => [['at' => 2.0, 'force' => 30.0]]],
        'surface_3d' => ['surface' => 'x^2 - y^2', 'size' => 2, 'options' => [['text' => 'Una silla de montar', 'correct' => true, 'feedback' => ''], ['text' => 'Un cuenco', 'correct' => false, 'feedback' => 'RESERVADO: mira los dos cortes.'], ['text' => 'Un plano', 'correct' => false, 'feedback' => '']]],
        'time_function' => ['variables' => $a, 'rules' => '', 'ask' => 'both', 'name' => 'v', 'unit' => 'V', 'start' => '0', 'end' => '4*a', 'tau' => '2'],
        'satisfies' => ['function' => 'y', 'letters' => ['x'], 'equation' => "y' - 3*y = 0", 'conditions' => ['y(0) = 2'], 'constants' => [], 'expected' => '2*e^(3*x)'],
        'single' => ['options' => [['text' => 'Lima', 'correct' => true], ['text' => 'Cusco', 'feedback' => 'Fue la capital inca.'], ['text' => 'Puno']]],
        'multi' => ['options' => [['text' => '2', 'correct' => true], ['text' => '3', 'correct' => true], ['text' => '4', 'feedback' => 'Es 2 × 2.'], ['text' => '9']]],
        'tf' => ['statements' => [['text' => 'El agua hierve a 100 °C al nivel del mar', 'value' => true], ['text' => 'La Luna tiene luz propia', 'value' => false, 'feedback' => 'Refleja la del Sol.']]],
        'match' => ['pairs' => [['left' => 'Perú', 'right' => 'Lima'], ['left' => 'Chile', 'right' => 'Santiago']], 'extras' => ['Quito']],
        'order' => ['items' => ['Uno', 'Dos', 'Tres', 'Cuatro']],
        'drag_words' => ['text' => 'El corazón tiene [cuatro] cavidades: dos [aurículas] y dos ventrículos.', 'distractors' => ['tres']],
        'numeric' => ['value' => '3.5', 'tolerance' => '0.1'],
        'short_text' => ['accepted' => ['fotosíntesis', 'la fotosíntesis']],
        'essay' => ['min_words' => 3, 'max_words' => 6, 'criteria' => [['text' => 'Usa un ejemplo', 'points' => 2], ['text' => 'Concluye', 'points' => 3]], 'model_answer' => 'Modelo secreto'],
        'reading' => ['passage' => 'Nació en Ica y nunca volvió.', 'questions' => $questions],
        'audio_single' => ['audio' => $audio, 'options' => [['text' => 'Ica', 'correct' => true, 'feedback' => ''], ['text' => 'Tacna', 'correct' => false, 'feedback' => 'RESERVADO: está al sur.'], ['text' => 'Piura', 'correct' => false, 'feedback' => '']], 'transcript' => 'RESERVADO: nació en Ica.'],
        'dictation' => ['audio' => $audio, 'text' => 'Mamá, el RESERVADO año llegó.'],
        'audio_dialog' => ['audio' => $audio, 'questions' => $questions, 'transcript' => 'RESERVADO: hola.'],
        'speak' => ['text' => 'Lee esto en voz alta.', 'max_seconds' => 60, 'criteria' => [['text' => 'Se entiende', 'points' => 2], ['text' => 'Buen ritmo', 'points' => 3]]],
        'drag_classify' => ['groups' => [['name' => 'Frutas', 'items' => ['Mango', 'Uva']], ['name' => 'Verduras', 'items' => ['Apio', 'Nabo']]]],
        'mark_words' => ['text' => 'El [gato] negro [duerme] en la silla.'],
        'crossword' => ['words' => [['answer' => 'Corazón', 'clue' => 'Bombea la sangre'], ['answer' => 'riñón', 'clue' => 'Filtra la sangre'], ['answer' => 'piel', 'clue' => 'Cubre el cuerpo']]],
        'wordsearch' => ['words' => [['word' => 'Ñandú', 'clue' => ''], ['word' => 'puma', 'clue' => 'Felino de los Andes'], ['word' => 'llama', 'clue' => 'Da lana']]],
        'memory_pairs' => ['pairs' => [['a' => 'RESERVADO a1', 'b' => 'RESERVADO b1'], ['a' => 'RESERVADO a2', 'b' => 'RESERVADO b2'], ['a' => 'RESERVADO a3', 'b' => 'RESERVADO b3']]],
        'recall_cards' => ['cards' => [['front' => 'Uno', 'back' => 'RESERVADO one'], ['front' => 'Dos', 'back' => 'RESERVADO two'], ['front' => 'Tres', 'back' => 'RESERVADO three']]],
        'time_attack' => ['operations' => ['add', 'multiply'], 'level' => 1, 'seconds' => 60, 'goal' => 4],
        'word_wheel' => ['words' => [['word' => 'Órgano', 'has' => '', 'clue' => 'RESERVADO: parte del cuerpo'], ['word' => 'riñón', 'has' => 'Ñ', 'clue' => 'RESERVADO: filtra la sangre'], ['word' => 'célula', 'has' => '', 'clue' => 'RESERVADO: unidad de la vida'], ['word' => 'nervio', 'has' => '', 'clue' => 'RESERVADO: lleva señales']], 'seconds' => 60],
        'puzzle' => ['image' => $image, 'size' => 3, 'show' => false, 'seconds' => null],
        'hotspot' => ['image' => $image, 'spots' => $spots],
        'find_image' => ['image' => $image, 'spots' => array_map(fn (array $s): array => [...$s, 'name' => "RESERVADO {$s['name']}"], $spots)],
        'compare_slider' => ['before' => ['image' => $image, 'label' => '1990'], 'after' => ['image' => $image, 'label' => '2020'],
            'options' => [['text' => 'Hay menos hielo', 'correct' => true, 'feedback' => ''], ['text' => 'Hay más hielo', 'correct' => false, 'feedback' => 'RESERVADO: mira la cumbre.'], ['text' => 'Nada', 'correct' => false, 'feedback' => '']]],
        'board' => ['background' => 'meadow', 'image' => null, 'elements' => [
            ['key' => 'e0', 'type' => 'image', 'image' => $image, 'x' => 20.0, 'y' => 70.0, 'size' => 25.0, 'turn' => 0.0, 'role' => 'target', 'to' => null],
            ['key' => 'e1', 'type' => 'drawing', 'drawing' => 'pond', 'x' => 80.0, 'y' => 70.0, 'size' => 30.0, 'turn' => 0.0, 'role' => 'target', 'to' => null],
            ['key' => 'e2', 'type' => 'drawing', 'drawing' => 'fish', 'x' => 30.0, 'y' => 20.0, 'size' => 15.0, 'turn' => 10.0, 'role' => 'move', 'to' => 'e1'],
            ['key' => 'e3', 'type' => 'text', 'text' => 'Mapa', 'color' => 'ink', 'plate' => true, 'x' => 50.0, 'y' => 20.0, 'size' => 7.0, 'turn' => 0.0, 'role' => 'move', 'to' => 'e0'],
            ['key' => 'e4', 'type' => 'drawing', 'drawing' => 'sun', 'x' => 90.0, 'y' => 10.0, 'size' => 8.0, 'turn' => 0.0, 'role' => 'decor', 'to' => null],
            ['key' => 'e5', 'type' => 'drawing', 'drawing' => 'ball', 'x' => 70.0, 'y' => 20.0, 'size' => 15.0, 'turn' => 0.0, 'role' => 'wrong', 'to' => null],
        ]],
        'timeline' => ['events' => [['text' => 'Independencia', 'year' => 1821], ['text' => 'Batalla de Ayacucho', 'year' => 1824]], 'from' => 1800, 'to' => 1850, 'margin' => 1],
        'build_chart' => ['bars' => [['label' => 'Enero', 'value' => 20], ['label' => 'Febrero', 'value' => 35]], 'max' => 50, 'step' => 5, 'unit' => 'mm'],
        'unit_calc' => ['variables' => $a, 'rules' => '', 'formula' => 'a*f', 'unit' => 'mcg', 'others' => ['g'], 'tolerance' => 1.0, 'equal' => [['unit' => 'mg', 'rate' => '']], 'per' => '10',
            'table' => ['name' => 'f', 'title' => 'Dosis por kilo', 'rows' => [['text' => 'Adulto', 'value' => 50.0], ['text' => 'Niño', 'value' => 50.0]]],
            'wrong' => [['formula' => 'a + f', 'message' => 'RESERVADO: se multiplica.']]],
        'compare_docs' => ['left' => 'Factura', 'right' => 'Guía', 'rows' => [
            ['field' => 'Cliente', 'left' => 'Andina SAC', 'right' => 'ANDINA S.A.C.', 'same' => true, 'why' => ''],
            ['field' => 'Peso', 'left' => '120 kg', 'right' => '210 kg', 'same' => false, 'why' => 'RESERVADO: están al revés.'],
            ['field' => 'Destino', 'left' => 'Callao', 'right' => 'Callao', 'same' => false, 'why' => ''],
            ['field' => 'Bultos', 'left' => '8', 'right' => '', 'same' => false, 'why' => '']]],
        'critical_order' => ['steps' => [['text' => 'Avisar', 'critical' => false, 'why' => ''], ['text' => 'Cortar', 'critical' => false, 'why' => ''], ['text' => 'Verificar', 'critical' => true, 'why' => 'RESERVADO: puede quedar energía.'], ['text' => 'Reparar', 'critical' => false, 'why' => '']], 'extras' => ['Correr']],
        'priority_order' => ['cases' => [['text' => 'Sin sistema', 'why' => 'RESERVADO: para a todos.'], ['text' => 'Sin correo', 'why' => ''], ['text' => 'Sin tinta', 'why' => 'RESERVADO: puede esperar.']]],
        'range_check' => ['rows' => [
            ['name' => 'Potasio', 'case' => 'Adulto', 'value' => 6.8, 'unit' => 'mmol/L', 'low' => 3.5, 'high' => 5.0, 'critical_low' => 2.5, 'critical_high' => 6.5, 'why' => 'RESERVADO: se llama al médico.'],
            ['name' => 'Presión', 'case' => '', 'value' => 31.0, 'unit' => '', 'low' => '', 'high' => 30.0, 'critical_low' => '', 'critical_high' => '', 'why' => ''],
            ['name' => 'Frío', 'case' => 'Lote 2', 'value' => 8.0, 'unit' => '°C', 'low' => 2.0, 'high' => 8.0, 'critical_low' => '', 'critical_high' => '', 'why' => '']], 'show_critical' => false],
        'label_image' => ['image' => $image, 'spots' => [['name' => 'Motor', 'x' => 30.0, 'y' => 20.0], ['name' => 'Faja', 'x' => 60.0, 'y' => 70.0]], 'extras' => ['Polea']],
        'slider_lab' => ['height' => 6, 'margin' => 0.2],
        'paused_scene' => ['scenes' => [
            ['image' => $image, 'text' => 'El agua hierve.', 'question' => ['text' => '¿Qué sale?', 'feedback' => 'RESERVADO: es vapor.', 'options' => [['text' => 'Vapor', 'correct' => true], ['text' => 'Humo', 'correct' => false]]]],
            ['image' => null, 'text' => 'RESERVADO: sube.', 'question' => null],
            ['image' => $image, 'text' => 'RESERVADO: llega arriba.', 'question' => ['text' => 'RESERVADO ¿Y luego?', 'feedback' => '', 'options' => [['text' => 'Llueve', 'correct' => true], ['text' => 'Nada', 'correct' => false]]]],
        ]],
        'branched_story' => ['scenes' => [
            ['image' => $image, 'text' => 'Ves humo.', 'ending' => '', 'options' => [['text' => 'Avisar', 'result' => 'RESERVADO: suena la alarma.', 'to' => 1], ['text' => 'Seguir', 'result' => '', 'to' => 2]]],
            ['image' => null, 'text' => 'RESERVADO: todos salen.', 'ending' => '', 'options' => [['text' => 'Salir', 'result' => '', 'to' => 3], ['text' => 'Volver por la mochila', 'result' => '', 'to' => 4]]],
            ['image' => null, 'text' => 'RESERVADO: el fuego crece.', 'ending' => 'bad', 'options' => []],
            ['image' => $image, 'text' => 'RESERVADO: a salvo.', 'ending' => 'good', 'options' => []],
            ['image' => null, 'text' => 'RESERVADO: te rescatan.', 'ending' => 'fair', 'options' => []],
        ]],
        'branched_clinical' => ['image' => $image, 'text' => 'Rosa, 20 años, está cansada.', 'exams' => [
            ['name' => 'Hemograma', 'result' => 'RESERVADO: hemoglobina 9.', 'useful' => true], ['name' => 'Ferritina', 'result' => 'RESERVADO: baja.', 'useful' => true], ['name' => 'Radiografía', 'result' => 'RESERVADO: normal.', 'useful' => false]],
            'options' => [['text' => 'Anemia', 'correct' => true, 'feedback' => ''], ['text' => 'Fractura', 'correct' => false, 'feedback' => 'RESERVADO: no hay golpe.']]],
    };
}

/** El identificador de una ficha, por su texto. */
function idOf(array $rows, string $text): string
{
    return array_column($rows, 'id', 'text')[$text];
}

/** @return array<string, mixed> una pregunta lista para enviar */
function question(?string $topic, string $kind = 'single', array $over = []): array
{
    return [
        'topic_id' => $topic, 'level' => 2, 'kind' => $kind, 'stem' => "¿Pregunta de tipo $kind?", 'hint' => HINT, 'explanation' => EXPLANATION,
        'content' => sampleContent($kind), 'publish' => true, ...$over,
    ];
}

/** Publica un curso con una actividad y matricula a Ana. Devuelve [curso, elemento]. */
function activity(School $school, array $questionIds, string $student, array $rule = []): array
{
    $course = $school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $data = $school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'ACTIVITY', 'title' => 'Practica', 'question_ids' => $questionIds, 'rule' => $rule])
        ->assertCreated()->json('data');
    $school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$student]]);
    $school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

    return [$course['id'], $data['sections'][0]['items'][0]['id']];
}

/** Una pregunta como queda guardada. */
function built(string $kind, ?array $content = null): object
{
    $type = KindCatalog::get($kind);
    $built = $type->build($content ?? sampleContent($kind), new Ids(7));
    $secret = $built->secret;
    if ($type instanceof Calculated) {
        $secret = $type->prepared($secret, array_map(fn (array $job): mixed => app(MathService::class)->run(...$job), $type->toPrepare($secret)));
    }

    // Como queda después de pasar por la base
    return (object) json_decode(json_encode(['prompt' => $built->prompt, 'secret' => $secret, 'feedback' => $built->feedback], JSON_THROW_ON_ERROR), true);
}

/** La pregunta con los números que le tocan a una semilla. */
function dealt(string $kind, ?array $content = null, int $seed = 1): object
{
    $q = built($kind, $content);

    return (object) Variants::pick(['kind' => $kind, 'prompt' => $q->prompt, 'secret' => $q->secret, 'feedback' => $q->feedback, 'hint' => '', 'explanation' => ''], $seed);
}

/** Lee la respuesta y, si hace falta, la lleva al servicio de matemática. */
function readFully(string $kind, object $q, array $raw): array
{
    $type = KindCatalog::get($kind);
    $response = $type->read($q->prompt, $raw);

    return $type instanceof Calculated
        ? $type->checked($response, array_map(fn (array $job): mixed => app(MathService::class)->run(...$job), $type->toCheck($q->prompt, $q->secret, $response))) : $response;
}

/** Sin decir el rol, es dueño. */
function platformAdmin(?string $secret = null, ?string $role = null): PlatformAdmin
{
    $admin = new PlatformAdmin(['email' => Str::random(8).'@nexoskill.test', 'full_name' => 'Equipo', 'password_hash' => 'clave-de-prueba']);
    $admin->email = mb_strtolower($admin->email);
    $admin->two_factor_secret_enc = $secret;
    $admin->save();

    $role === null ? app(TeamStore::class)->makeOwner($admin->id) : DB::connection('pgsql_platform')->table('platform_admin_roles')->insertUsing(['admin_id', 'role_id'], DB::connection('pgsql_platform')->table('platform_roles')->where('name', $role)->selectRaw('?::uuid, id', [$admin->id]));

    return $admin->refresh();
}

/** Como si hubiera pasado los dos pasos del ingreso. */
function asTeam(TestCase $test, PlatformAdmin $admin): TestCase
{
    return $test->actingAs($admin, 'platform')->withSession([PlatformAdmin::STAMP => $admin->refresh()->stamp()]);
}
