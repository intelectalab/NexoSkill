<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\Import\ExportQuestions;
use App\Modules\Questions\Application\Import\ImportQuestions;
use App\Modules\Questions\Application\Import\KindRules;
use App\Modules\Questions\Application\Import\QuestionSheet;
use App\Modules\Questions\Application\Import\QuestionText;
use App\Modules\Questions\Application\Import\Readings;
use App\Modules\Questions\Application\Import\Wanted;
use App\Modules\Questions\Application\Import\WordTemplate;
use App\Modules\Questions\Application\QuestionImages;
use App\Modules\Questions\Domain\KindCatalog;
use App\Shared\Files\UnreadableFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Preguntas que vienen en un archivo de Moodle, de Word, de texto, Excel o CSV, o pegadas. */
final readonly class ImportController
{
    /** Lo que admite un archivo de preguntas. */
    public const array FILE = ['required', 'file', 'max:20480', 'extensions:xml,txt,docx,xlsx,csv,json'];

    public const string WHICH = 'Sube un archivo de Moodle (.xml), Word (.docx), de texto (.txt), Excel (.xlsx), CSV o el de NexoSkill (.json), de hasta 20 MB.';

    /** Sin «save» solo dice qué pasaría: el docente lo ve antes de aceptar. */
    public function store(Request $request, string $bank, Banks $banks, ImportQuestions $import, Readings $readings): JsonResponse
    {
        $banks->authorize($bank);
        $request->validate([
            'file' => ['required_without_all:text,reading', ...array_slice(self::FILE, 1)],
            // Uno que ya se leyó en segundo plano: no se sube otra vez
            'reading' => ['nullable', 'uuid'],
            'text' => ['nullable', 'string', 'max:300000'],
            'level' => ['nullable', 'integer', 'between:1,5'],
            'unit' => ['nullable', 'string', 'max:150'],
            'topic' => ['nullable', 'uuid'],
            'repeated' => ['nullable', Rule::in(['skip', 'replace', 'keep'])],
            'image_author' => ['nullable', 'string', 'max:200'],
            'image_license' => ['nullable', Rule::in(QuestionImages::LICENSES)],
            'case' => ['nullable', 'string', 'max:4000'],
            'case_for' => ['array', 'list', 'max:'.ImportQuestions::MAX], 'case_for.*' => ['integer'],
            'openings' => ['array', 'list', 'max:'.ImportQuestions::MAX], 'openings.*' => ['integer'],
            'places' => ['nullable', 'json', 'max:100000'],
            'publish' => ['boolean'],
            'save' => ['boolean'],
        ], [
            'file.*' => self::WHICH,
            'text.*' => 'Es demasiado texto junto. Tráelo en varias partes.',
            'level.*' => 'Elige un nivel del 1 al 5.',
            'unit.*' => 'El nombre de la categoría admite hasta 150 letras.',
            'topic.*' => 'Elige una categoría del banco.',
            'image_author.*' => 'Escribe quién hizo las imágenes, en hasta 200 letras.',
            'image_license.*' => 'Elige la licencia de las imágenes.',
            'case.*' => 'El caso admite hasta 4000 letras.',
        ]);
        set_time_limit(120);
        $file = $request->file('file');
        $waiting = $request->filled('reading') ? $readings->file($bank, $request->string('reading')->value()) : null;
        $name = $waiting['name'] ?? ($file instanceof UploadedFile ? $file->getClientOriginalName() : '');
        $numbers = fn (string $field): array => array_values(array_map(intval(...), (array) $request->input($field, [])));
        $wanted = new Wanted(
            save: $request->boolean('save'),
            level: $request->filled('level') ? $request->integer('level') : null,
            unit: $request->string('unit')->squish()->value(),
            topicId: $request->input('topic'),
            // Sin tema, se propone el nombre del archivo
            topic: Readings::topicOf($name),
            repeated: $request->input('repeated') ?? 'skip',
            source: Str::limit($name, 500, ''),
            imageAuthor: $request->string('image_author')->squish()->value(),
            imageLicense: $request->string('image_license')->value(),
            case: $request->string('case')->replace("\r\n", "\n")->trim()->value(),
            caseFor: $numbers('case_for'),
            openings: $numbers('openings'),
            places: self::places($request),
            publish: $request->boolean('publish'),
        );

        try {
            $found = match (true) {
                $waiting !== null => Readings::open($waiting['bytes'], $waiting['extension']),
                $file instanceof UploadedFile => ImportQuestions::open($file->getPathname(), mb_strtolower($file->getClientOriginalExtension())),
                default => QuestionText::read($request->string('text')->value()),
            };
            $result = $import($bank, $found, $wanted);
            if ($waiting !== null && $wanted->save) {
                $readings->forget($bank, [$request->string('reading')->value()]);
            }

            return new JsonResponse(['data' => $result]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
    }

    /** @return array<string, array{title?: string, topic?: string}> */
    private static function places(Request $request): array
    {
        $out = [];
        foreach ((array) json_decode($request->string('places')->value() ?: '[]', true) as $path => $to) {
            $clean = validator(is_array($to) ? $to : [], ['title' => ['nullable', 'string', 'max:150'], 'topic' => ['nullable', 'uuid']], ['title.*' => 'El nombre de la categoría admite hasta 150 letras.'])->validate();
            $out[(string) $path] = array_filter($clean, is_string(...));
        }

        /** @var array<string, array{title?: string, topic?: string}> */
        return $out;
    }

    /** Para llevárselas a otra plataforma, con lo que no cabe en ese formato. */
    public function export(Request $request, string $bank, Banks $banks, ExportQuestions $export): JsonResponse
    {
        $banks->authorize($bank);
        $request->validate(['format' => ['required', Rule::in(['json', 'xml', 'xlsx', 'aiken'])], 'from' => ['integer', 'between:0,1000000']], ['format.*' => 'Elige NexoSkill, Moodle XML, Excel o Aiken.']);

        return new JsonResponse(['data' => $export($bank, $request->string('format')->value(), QuestionController::filter($request), $request->integer('from'))]);
    }

    /** Lo que comprueba un tipo, para la plantilla que arma el navegador. Sale de su propia clase: no hay otra lista que mantener. */
    public function rules(string $kind, KindRules $rules): JsonResponse
    {
        abort_unless(in_array($kind, KindCatalog::codes(), true), 404);

        return new JsonResponse(['data' => $rules->of($kind)]);
    }

    /** Lo que el catálogo dice de cada tipo antes de elegirlo: cuáles caben en Excel y cuáles no trae el plan, con el motivo. */
    public function kinds(Plan $plan): JsonResponse
    {
        $locked = [];
        foreach (KindCatalog::BY_PLAN as $key => $codes) {
            $why = $plan->refusal($key);
            $locked += $why === null ? [] : array_fill_keys($codes, $why);
        }

        return new JsonResponse(['data' => ['sheet' => QuestionSheet::kinds(), 'locked' => (object) $locked]]);
    }

    public function template(Request $request): BinaryFileResponse
    {
        $request->validate(['kind' => ['nullable', Rule::in(QuestionSheet::kinds())]], ['kind.*' => 'Ese tipo no se trae en Excel.']);
        $kind = $request->filled('kind') ? $request->string('kind')->value() : null;
        $path = (string) tempnam(sys_get_temp_dir(), 'plantilla');
        $isWord = $request->query('format') === 'docx';
        $isWord ? WordTemplate::write($path) : QuestionSheet::template($path, $kind);

        return response()->download($path, 'plantilla-'.($isWord || $kind === null ? 'preguntas' : Str::slug(QuestionSheet::nameOf($kind))).($isWord ? '.docx' : '.xlsx'))->deleteFileAfterSend();
    }
}
