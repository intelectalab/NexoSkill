<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Tests\Support\School;

it('al leer un archivo se sabe qué preguntas traen nivel; el elegido va solo a las que no, y se deshace igual', function (): void {
    $school = new School($this);
    $school->person('TEACHER', 'docente@ejemplo.test');
    $school->signIn('docente@ejemplo.test')->assertOk();
    $bank = $school->call('GET', '/bank')->json('data.id');
    $send = fn (string $name, string $content, array $more = []) => $school->call('POST', "/banks/$bank/import", ['file' => UploadedFile::fake()->createWithContent($name, $content), ...$more])->assertOk()->json('data');

    $one = fn (int $n): string => "<question type=\"truefalse\"><name><text>P$n</text></name><questiontext format=\"html\"><text>La pregunta $n es cierta.</text></questiontext><answer fraction=\"100\"><text>true</text></answer><answer fraction=\"0\"><text>false</text></answer></question>";
    $moodle = '<?xml version="1.0" encoding="UTF-8"?><quiz>'.implode('', array_map($one, range(1, 10))).'</quiz>';
    expect(array_column($send('banco.xml', $moodle)['ready'], 'level'))->toBe(array_fill(0, 10, null));

    $sheet = "Tipo,Tema,Nivel,Enunciado,Opción A,Opción B,Correcta\nsingle,Sumas,5,¿Cuánto es 2 + 2?,4,5,A\nsingle,Sumas,,¿Cuánto es 3 + 3?,6,7,A\n";
    expect(array_column($send('banco.csv', $sheet)['ready'], 'level'))->toBe([5, null]);

    $saved = $send('banco.csv', $sheet, ['save' => '1', 'level' => '3']);
    $levels = array_map(fn (array $q): ?int => $school->call('GET', "/questions/{$q['id']}")->json('data.level'), $saved['ready']);
    expect($levels)->toBe([5, 3]);
    $school->call('DELETE', "/banks/$bank/imports/{$saved['import']}")->assertOk();
    expect($school->call('GET', "/banks/$bank/questions")->json('data'))->toBe([]);
});
