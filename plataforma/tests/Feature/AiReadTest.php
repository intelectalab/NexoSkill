<?php

declare(strict_types=1);

use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\ExamText;
use App\Modules\Ai\Application\PdfPages;
use App\Modules\Ai\Application\ReadExam;
use App\Modules\Questions\Application\Import\QuestionText;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\FakeAi;
use Tests\Support\School;

$option = fn (string $text, bool $correct = false): array => ['text' => $text, 'correct' => $correct];
$question = fn (string $text, array $options = [], string $answer = '', bool $figure = false): array => ['text' => $text, 'options' => $options, 'answer' => $answer, 'figure' => $figure];
$pdf = fn (int $pages): string => "%PDF-1.4\n<< /Type /Pages /Count $pages >>\n".str_repeat("<< /Type /Page /Parent 1 0 R >>\n", $pages);

beforeEach(function () use ($option, $question): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    Mail::fake();
    config(['services.ai.key' => 'de-prueba']);
    app()->instance(AiProvider::class, $this->ai = new FakeAi);
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'otro' => 'TEACHER', 'ana' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->rows = fn (string $table) => School::db()->table($table)->where('tenant_id', $this->school->tenant);
    $this->gift = fn (int $n) => ($this->rows)('ai_credit_lots')->insert(['tenant_id' => $this->school->tenant, 'source' => 'GIFT', 'credits' => $n, 'remaining' => $n, 'reason' => 'Prueba', 'expires_at' => now()->addDays(90)]);
    $this->left = fn (): int => (int) ($this->rows)('ai_credit_lots')->sum('remaining');
    ($this->as)('docente');
    ($this->gift)(30);
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->ai->answers['READ'] = fn (): array => ['questions' => [
        $question('1. ¿Qué equipo protege la vista?', [$option('Casco'), $option('Lentes', true), $option('* Guantes *')]),
        $question('El casco vence.', [$option('Verdadero'), $option('Falso', true)]),
        $question('¿Cuánto suma \(2+3\)?', [], '5'),
        $question('¿Qué valor marca el medidor?', [$option('10 V'), $option('20 V')], '', true),
    ], 'more' => false, 'people' => true];
    $this->read = fn (UploadedFile $file, array $more = []) => $this->school->call('POST', '/ai/read', ['key' => (string) Str::uuid(), 'bank_id' => $this->bank, 'most' => 10, 'file' => $file, ...$more]);
});

it('un PDF se lee, se cobra una por pregunta y vuelve listo para el importador, sin inventar la respuesta', function () use ($pdf): void {
    $id = ($this->read)(UploadedFile::fake()->createWithContent('examen.pdf', $pdf(2)))->assertCreated()->json('data.id');
    $exam = $this->school->call('GET', "/ai/jobs/$id")->assertOk()->assertJsonPath('data.charged', 4)->json('data.exam');
    expect($exam['count'])->toBe(4)->and($exam['figures'])->toBe(1)->and($exam['people'])->toBeTrue()->and(($this->left)())->toBe(26)
        ->and($this->ai->asked[0]->file?->mime)->toBe('application/pdf');
    $done = $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => $exam['text']])->assertOk()->json('data');
    expect(array_column($done['ready'], 'kind'))->toBe(['single', 'tf', 'numeric'])->and($done['errors'])->toHaveCount(1)
        ->and($done['errors'][0]['name'])->toContain(ExamText::FIGURE);
    // El archivo no se queda en el servidor
    expect(Storage::disk(config()->string('filesystems.files_disk'))->allFiles("{$this->school->tenant}/".ReadExam::FOLDER))->toBe([]);
});

it('lo que falla no se cobra ni deja el archivo, y lo que no se puede leer se dice antes', function () use ($pdf): void {
    $this->ai->answers['READ'] = fn () => null;
    $id = ($this->read)(UploadedFile::fake()->image('hoja.jpg', 900, 1200))->assertCreated()->json('data.id');
    $this->school->call('GET', "/ai/jobs/$id")->assertJsonPath('data.charged', 0)->assertJsonPath('data.exam', null);
    expect($this->ai->asked[0]->file?->mime)->toBe('image/webp')->and(($this->left)())->toBe(30)
        ->and(Storage::disk(config()->string('filesystems.files_disk'))->allFiles("{$this->school->tenant}/".ReadExam::FOLDER))->toBe([]);

    $this->ai->answers['READ'] = fn (): array => ['questions' => [], 'more' => false, 'people' => false];
    $id = ($this->read)(UploadedFile::fake()->image('paisaje.png', 400, 300))->json('data.id');
    expect($this->school->call('GET', "/ai/jobs/$id")->json('data.problem'))->toContain('No encontramos preguntas')->and(($this->left)())->toBe(30);

    ($this->read)(UploadedFile::fake()->createWithContent('largo.pdf', $pdf(21)))->assertStatus(422);
    ($this->read)(UploadedFile::fake()->createWithContent('clave.pdf', $pdf(1).'/Encrypt 9 0 R'))->assertStatus(422);
    ($this->read)(UploadedFile::fake()->createWithContent('falso.pdf', '<html>'))->assertStatus(422);
    ($this->read)(UploadedFile::fake()->createWithContent('falsa.jpg', '<html>'))->assertStatus(422);
    ($this->read)(UploadedFile::fake()->createWithContent('uno.pdf', $pdf(1)), ['most' => 40])->assertStatus(402);
    expect(count($this->ai->asked))->toBe(2);
});

it('cuenta las páginas aunque estén comprimidas, y el texto no se confunde con otra cosa', function () use ($question, $option): void {
    $packed = "%PDF-1.7\n<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n".gzcompress('<</Type/Page/A 1>><</Type/Page/A 2>><</Type/Pages/Count 2>>')."\nendstream";
    expect(PdfPages::count($packed))->toBe(2);
    $exam = ExamText::from(['questions' => [
        $question('Tema: el agua. ¿Qué pasa?', [$option('-5 °C', true), $option('5 °C')]),
        $question('2) 3 de cada 4 personas votan. ¿Qué parte es?', [$option('3/4', true), $option('4/3')]),
        $question('Explica tu procedimiento.'),
        $question('Sobra'),
    ]], 3);
    $found = QuestionText::read($exam['text']);
    expect($exam['more'])->toBeTrue()->and($found)->toHaveCount(3)->and($exam['text'])->toContain('3 de cada 4 personas votan')->toContain('* -5 °C');
});

it('solo lo usa quien edita el banco', function () use ($pdf): void {
    ($this->as)('ana');
    ($this->read)(UploadedFile::fake()->createWithContent('uno.pdf', $pdf(1)))->assertForbidden();
});
