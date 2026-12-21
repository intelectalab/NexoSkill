<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use Tests\Support\School;
use Tests\TestCase;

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
    $questions = [
        ['text' => '¿Dónde nació?', 'feedback' => 'RESERVADO: vuelve al inicio.', 'options' => [['text' => 'Ica', 'correct' => true], ['text' => 'Tacna', 'correct' => false], ['text' => 'Piura', 'correct' => false]]],
        ['text' => '¿Volvió?', 'feedback' => '', 'options' => [['text' => 'Sí', 'correct' => false], ['text' => 'No', 'correct' => true]]],
    ];

    return match ($kind) {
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
    };
}

/** El identificador de una ficha, por su texto. */
function idOf(array $rows, string $text): string
{
    return array_column($rows, 'id', 'text')[$text];
}
