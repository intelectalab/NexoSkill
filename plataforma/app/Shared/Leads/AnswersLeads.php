<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Shared\Files\UnreadableFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Route;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Lo que responde el CRM, igual para una institución y para NexoSkill. */
trait AnswersLeads
{
    abstract protected function side(): LeadSide;

    /** Sus direcciones, dentro del grupo que ya comprobó el permiso. */
    public static function routes(): void
    {
        Route::controller(self::class)->group(function (): void {
            Route::get('/', 'index');
            Route::post('/', 'store');
            Route::get('setup', 'setup');
            Route::get('board', 'board');
            Route::get('agenda', 'agenda');
            Route::get('forecast', 'forecast');
            Route::get('export', 'export')->middleware('throttle:20,1');
            Route::post('import', 'import')->middleware('throttle:uploads');
            Route::post('several', 'several')->middleware('throttle:30,1');
            Route::put('stages', 'stages');
            Route::post('views', 'saveView');
            Route::put('views/{view}', 'saveView')->whereUuid('view');
            Route::delete('views/{view}', 'dropView')->whereUuid('view');
            Route::get('files/{file}', 'textFile')->whereUuid('file');
            Route::prefix('{lead}')->whereUuid(['lead', 'row'])->group(function (): void {
                Route::get('/', 'show');
                Route::put('/', 'update');
                Route::delete('/', 'destroy');
                Route::post('notes', 'note');
                Route::post('mail', 'mail')->middleware('throttle:30,1');
                foreach (['task', 'contact', 'proposal'] as $what) {
                    Route::post("{$what}s", $what);
                    Route::put("{$what}s/{row}", $what);
                    Route::delete("{$what}s/{row}", 'drop')->defaults('what', "{$what}s");
                }
            });
        });
    }

    public function index(Request $request): JsonResponse
    {
        return new JsonResponse($this->book()->page($request));
    }

    public function setup(): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->setup()]);
    }

    public function board(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->board($request)]);
    }

    public function agenda(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->agenda($request)]);
    }

    public function forecast(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->forecast($request)]);
    }

    public function export(Request $request): BinaryFileResponse
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'prospectos');
        $leads = $this->book()->everyone($request);
        LeadSheet::write($path, $leads, $this->book()->stages->all(), $this->side()->tenantId() === null, array_column($this->side()->own()?->all('LEAD') ?? [], 'name', 'id'), count($leads) < LeadBook::SHEET ? count($leads) : $this->book()->count($request));

        return response()->download($path, 'prospectos.xlsx', ['Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])->deleteFileAfterSend();
    }

    public function import(Request $request): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:2048', 'extensions:xlsx,csv']], ['file.*' => 'Sube un Excel (.xlsx) o un CSV de hasta 2 MB.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        try {
            return new JsonResponse(['data' => $this->side()->db()->transaction(fn (): array => $this->work()->import($file->getPathname(), strtolower($file->getClientOriginalExtension())))]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
    }

    public function several(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->work()->several($request)]);
    }

    public function stages(Request $request): JsonResponse
    {
        $this->book()->stages->save($request);

        return $this->setup();
    }

    public function saveView(Request $request, ?string $view = null): JsonResponse
    {
        $this->work()->saveView($request, $view);

        return $this->setup();
    }

    public function dropView(string $view): JsonResponse
    {
        $this->work()->dropView($view);

        return $this->setup();
    }

    /** Si ya hay alguien con el mismo correo, teléfono o RUC, avisa antes de repetirlo. */
    public function store(Request $request): JsonResponse
    {
        $lead = LeadWork::read($request, fromWeb: false);
        $more = $this->work()->details($request);
        $twins = $request->boolean('anyway') ? [] : $this->book()->twins((string) $lead['email'] ?: null, (string) $lead['phone'] ?: null, null);
        if ($twins !== []) {
            return new JsonResponse(['code' => 'REPEATED', 'message' => 'Ya hay alguien con ese correo o ese teléfono.', 'twins' => $twins], 409);
        }

        return $this->show($this->work()->add([...$lead, 'owner_id' => $this->side()->me()['id']], $more))->setStatusCode(201);
    }

    public function show(string $lead): JsonResponse
    {
        return new JsonResponse(['data' => $this->book()->find($lead)]);
    }

    public function update(Request $request, string $lead): JsonResponse
    {
        $this->work()->change($request, $lead);

        return $this->show($lead);
    }

    public function note(Request $request, string $lead): JsonResponse
    {
        $this->work()->note($request, $lead);

        return $this->show($lead);
    }

    public function mail(Request $request, string $lead): JsonResponse
    {
        $this->work()->mail($request, $lead);

        return $this->show($lead);
    }

    public function task(Request $request, string $lead, ?string $row = null): JsonResponse
    {
        $this->work()->task($request, $lead, $row);

        return $this->show($lead);
    }

    public function contact(Request $request, string $lead, ?string $row = null): JsonResponse
    {
        $this->work()->contact($request, $lead, $row);

        return $this->show($lead);
    }

    public function proposal(Request $request, string $lead, ?string $row = null): JsonResponse
    {
        $this->work()->proposal($request, $lead, $row);

        return $this->show($lead);
    }

    /** @param 'tasks'|'contacts'|'proposals' $what */
    public function drop(string $lead, string $row, string $what): JsonResponse
    {
        $this->work()->drop($what, $lead, $row);

        return $this->show($lead);
    }

    public function destroy(string $lead): Response
    {
        $this->side()->db()->transaction(function () use ($lead): void {
            $this->work()->delete($lead);
            $this->deleted($lead);
        });

        return new Response(status: 204);
    }

    /** Lo que se anota al borrar a alguien. */
    protected function deleted(string $lead): void {}

    protected function book(): LeadBook
    {
        return new LeadBook($this->side());
    }

    protected function work(): LeadWork
    {
        return new LeadWork($this->book());
    }
}
