<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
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

/** Contenido válido de cada tipo, como lo envía el formulario. */
function sampleContent(string $kind): array
{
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
    };
}

/** El identificador de una ficha, por su texto. */
function idOf(array $rows, string $text): string
{
    return array_column($rows, 'id', 'text')[$text];
}
