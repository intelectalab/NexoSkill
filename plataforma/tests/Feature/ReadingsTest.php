<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Import\PeopleList;
use App\Modules\Questions\Application\Import\ReadQuestionFile;
use App\Modules\Questions\Application\Import\TellFilesRead;
use App\Modules\Questions\Application\Import\TendReadings;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    config(['filesystems.files_disk' => 'files']);
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->batch = (string) Str::uuid();
    $this->upload = fn (string $name, string $content, int $size = 1): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/readings", ['file' => UploadedFile::fake()->createWithContent($name, $content), 'batch' => $this->batch, 'size' => $size]);
    $this->paste = fn (string $text): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => $text]);
    $this->work = function (): void {
        foreach (Queue::pushed(ReadQuestionFile::class) as $job) {
            app()->call([$job, 'handle']);
        }
    };
    $this->notices = fn () => School::db()->table('notifications')->where('user_id', $this->teacher)->where('template_code', 'QUESTIONS');
});

const TWO_QUESTIONS = "¿Qué equipo protege la vista?\n- Casco\n* Lentes\n- Guantes\n\nEl casco vence.\nVerdadero";

it('los archivos se leen en segundo plano, y si uno falla los demás siguen', function (): void {
    Queue::fake();
    $good = ($this->upload)('Examen_final.txt', TWO_QUESTIONS, 2)->assertCreated()->json('data.id');
    $bad = ($this->upload)('roto.xml', 'nada', 2)->assertCreated()->json('data.id');
    $list = fn () => $this->school->call('GET', "/banks/{$this->bank}/readings")->assertOk()->json('data');
    expect(array_column($list(), 'state'))->toBe(['WAITING', 'WAITING']);
    $this->school->call('GET', "/banks/{$this->bank}/readings/$good")->assertNotFound();

    ($this->work)();
    expect(array_column($list(), 'state', 'name'))->toBe(['Examen_final.txt' => 'READ', 'roto.xml' => 'FAILED'])
        ->and($list()[1]['problem'])->toContain('No es un banco de Moodle');
    $this->school->call('GET', "/banks/{$this->bank}/readings/$good")->assertOk()->assertJsonCount(2, 'data.ready')->assertJsonPath('data.saved', false)->assertJsonPath('data.people', false)->assertJsonPath('data.new_topics.0', 'Examen final');
    expect($this->school->call('GET', "/banks/{$this->bank}/readings/$good/file")->assertOk()->getContent())->toBe(TWO_QUESTIONS)
        ->and($this->school->call('GET', '/bank')->json('data.readings'))->toBe(2);

    // Al guardar no se sube otra vez, y no queda copia
    $this->school->call('POST', "/banks/{$this->bank}/import", ['reading' => $good, 'save' => true, 'level' => 2])->assertOk()->assertJsonCount(2, 'data.ready')->assertJsonPath('data.saved', true);
    expect(array_column($list(), 'id'))->toBe([$bad]);
    $this->school->call('DELETE', "/banks/{$this->bank}/readings", ['ids' => [$bad]])->assertNoContent();
    expect($list())->toBe([])->and(Storage::disk('files')->allFiles())->toBe([]);
});

it('avisa una sola vez, y solo si no se quedó a verlo', function (): void {
    Queue::fake();
    $tell = fn () => app()->call([new TellFilesRead($this->school->tenant, $this->batch), 'handle']);
    $later = fn () => School::db()->table('question_readings')->where('tenant_id', $this->school->tenant)->update(['finished_at' => now()->subMinute()]);
    $first = ($this->upload)('uno.txt', TWO_QUESTIONS, 2)->json('data.id');
    ($this->work)();
    // Falta subir otro
    $tell();
    expect(($this->notices)()->count())->toBe(0);

    ($this->upload)('dos.xml', 'nada', 2);
    ($this->work)();
    // El último recién terminó: quizá todavía lo está mirando
    $tell();
    expect(($this->notices)()->count())->toBe(0);
    $later();
    $tell();
    $tell();
    $notice = ($this->notices)()->sole();
    expect(json_decode($notice->payload, true)['title'])->toBe('Terminamos de leer tus 2 archivos de preguntas')
        ->and(json_decode($notice->payload, true)['body'])->toContain('1 no se pudo leer')
        ->and($notice->action_path)->toBe('/banco');

    // Otra tanda, que sí vio en su pantalla
    $this->batch = (string) Str::uuid();
    $seen = ($this->upload)('tres.txt', TWO_QUESTIONS)->json('data.id');
    app()->call([Queue::pushed(ReadQuestionFile::class)->last(), 'handle']);
    $this->school->call('GET', "/banks/{$this->bank}/readings/$seen")->assertOk();
    $later();
    $tell();
    expect(($this->notices)()->count())->toBe(1)->and($first)->not->toBe($seen);
});

it('quien cerró la página a la mitad también recibe su aviso, y a los siete días no queda nada', function (): void {
    Queue::fake();
    ($this->upload)('uno.txt', TWO_QUESTIONS, 5);
    ($this->work)();
    $tend = fn () => app()->call([new TendReadings, 'handle']);
    $tend();
    expect(($this->notices)()->count())->toBe(0);
    $this->travel(11)->minutes();
    School::db()->table('question_readings')->where('tenant_id', $this->school->tenant)->update(['created_at' => now()->subMinutes(20), 'finished_at' => now()->subMinutes(19)]);
    $tend();
    $tend();
    expect(($this->notices)()->count())->toBe(1);

    School::db()->table('question_readings')->where('tenant_id', $this->school->tenant)->update(['created_at' => now()->subDays(8)]);
    $tend();
    expect(School::db()->table('question_readings')->where('tenant_id', $this->school->tenant)->count())->toBe(0)->and(Storage::disk('files')->allFiles())->toBe([]);
});

it('nadie ve ni borra los archivos de otra persona', function (): void {
    Queue::fake();
    $id = ($this->upload)('uno.txt', TWO_QUESTIONS)->json('data.id');
    ($this->work)();
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->school->signIn('otro@ejemplo.test')->assertOk();
    expect($this->school->call('GET', "/banks/{$this->bank}/readings")->json('data'))->toBe([]);
    foreach (['', '/file'] as $end) {
        $this->school->call('GET', "/banks/{$this->bank}/readings/$id$end")->assertNotFound();
    }
    $this->school->call('POST', "/banks/{$this->bank}/import", ['reading' => $id])->assertNotFound();
    $this->school->call('DELETE', "/banks/{$this->bank}/readings", ['ids' => [$id]])->assertNoContent();
    expect(School::db()->table('question_readings')->where('id', $id)->exists())->toBeTrue();
});

it('un examen con el nombre y la nota de un alumno se trae sin ellos', function (string $text): void {
    $found = ($this->paste)($text)->assertOk()->assertJsonPath('data.people', true)->assertJsonCount(1, 'data.ready');
    expect($found->getContent())->not->toContain('Quispe')->not->toContain('45678912');
})->with([
    'encabezado' => ["Alumno: Rosa Quispe Mamani\nDNI: 45678912\nNota: 15\n\n¿Cuánto es 2 + 2?\n* 4\n- 5"],
    'lista con notas' => ["¿Cuánto es 2 + 2?\n* 4\n- 5\n\nApellidos y nombres\tNota\nQuispe Mamani, Rosa\t15\nDe la Cruz Pérez, Luis\t08"],
    'nómina con códigos' => ["1. Quispe Mamani Rosa 45678912\n\n¿Cuánto es 2 + 2?\n* 4\n- 5"],
    'GIFT' => ["Nombre: Rosa Quispe\n\n¿Cuánto es 2 + 2? {=4 ~5}"],
]);

it('una lista de notas sola no se guarda, y lo dice', function (): void {
    ($this->paste)("N°; Alumno; Promedio\n1; Rosa Quispe Mamani; 15\n2; Luis Torres Vega; 12")->assertUnprocessable()->assertJsonPath('errors.file.0', PeopleList::ONLY);
});

it('en Moodle, el nombre se quita y una tabla de notas no pasa', function (): void {
    $ask = fn (string $html): string => "<question type=\"multichoice\"><questiontext format=\"html\"><text><![CDATA[$html]]></text></questiontext><answer fraction=\"100\"><text>4</text></answer><answer fraction=\"0\"><text>5</text></answer></question>";
    $xml = '<?xml version="1.0"?><quiz>'.$ask('<p>Alumno: Rosa Quispe</p><p>¿Cuánto es 2 + 2?</p>').$ask('<table><tr><th>Alumno</th><th>Nota</th></tr><tr><td>Rosa Quispe</td><td>15</td></tr></table><p>¿Quién aprobó?</p>').'</quiz>';
    $found = $this->school->call('POST', "/banks/{$this->bank}/import", ['file' => UploadedFile::fake()->createWithContent('banco.xml', $xml)])->assertOk()
        ->assertJsonPath('data.people', true)->assertJsonPath('data.ready.0.shown.stem', '¿Cuánto es 2 + 2?')->assertJsonCount(1, 'data.errors');
    expect($found->getContent())->not->toContain('Quispe');
});

it('no toma por datos de alumnos lo que es parte de una pregunta', function (string $text): void {
    $found = false;
    expect(PeopleList::without($text, $found))->toBe($text)->and($found)->toBeFalse();
})->with([
    'Nota: responde solo tres preguntas.',
    'Nombre: ____________________',
    "Estudiante: ¿Por qué flota el barco?\nDocente: Por el empuje.",
    "Población por distrito\nSan Isidro 15\nLos Olivos 12\nSanta Anita 9",
    "Relaciona a cada héroe con su batalla\nMiguel Grau -> Angamos\nFrancisco Bolognesi -> Arica",
    '¿Quién escribió «La ciudad y los perros»?'."\n* Mario Vargas Llosa\n- César Vallejo",
    'El número 45678912 es par.',
    "Autor: Ricardo Palma\nObra: Tradiciones peruanas",
]);
