<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Files\UnreadableFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Route;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Las campañas y los teléfonos que esperan su país, igual para una institución y para NexoSkill. */
trait AnswersCampaigns
{
    abstract protected function side(): LeadSide;

    /** Sus direcciones, dentro del grupo que ya comprobó el permiso. */
    public static function routes(): void
    {
        Route::controller(self::class)->group(function (): void {
            Route::get('campaigns', 'index');
            Route::post('campaigns', 'store')->middleware('throttle:20,60');
            Route::get('campaigns/audience', 'audience');
            Route::get('campaigns/{send}/sheet', 'sheet')->whereUuid('send')->middleware('throttle:20,1');
            Route::post('campaigns/{send}/results', 'results')->whereUuid('send')->middleware('throttle:uploads');
            Route::get('phones', 'phones');
            Route::put('phones', 'confirmPhones');
        });
    }

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->campaigns()->all()]);
    }

    public function audience(Request $request): JsonResponse
    {
        $request->validate(['channel' => ['required', 'in:EMAIL,WHATSAPP']]);

        return new JsonResponse(['data' => $this->campaigns()->audience($request, $request->string('channel')->value())]);
    }

    /** Los filtros van en la dirección, igual que en la lista: se le escribe a quien se está viendo. */
    public function store(Request $request): JsonResponse
    {
        $request->validate(['channel' => ['required', 'in:EMAIL,WHATSAPP'], 'name' => ['required', 'string', 'max:150'], 'body' => ['required_if:channel,EMAIL', 'nullable', 'string', 'max:4000']],
            ['name.*' => $request->string('channel')->value() === 'EMAIL' ? 'Escribe el asunto, en hasta 150 letras.' : 'Ponle un nombre, en hasta 150 letras.', 'body.*' => 'Escribe el mensaje, en hasta 4000 letras.']);
        $name = $request->string('name')->squish()->value();

        return new JsonResponse(['data' => $request->string('channel')->value() === 'EMAIL' ? ['id' => null, 'count' => $this->campaigns()->mail($request, $name, $request->string('body')->trim()->value())] : $this->campaigns()->hand($request, $name)], 201);
    }

    public function sheet(string $send): BinaryFileResponse
    {
        return response()->download($this->campaigns()->sheet($send), 'campana.xlsx', ['Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])->deleteFileAfterSend();
    }

    public function results(Request $request, string $send): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:2048', 'extensions:xlsx,csv']], ['file.*' => 'Sube un Excel (.xlsx) o un CSV de hasta 2 MB.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        try {
            return new JsonResponse(['data' => $this->campaigns()->results($send, $file->getPathname(), strtolower($file->getClientOriginalExtension()))]);
        } catch (UnreadableFile $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
    }

    public function phones(): JsonResponse
    {
        $book = new LeadBook($this->side());

        return new JsonResponse(['data' => $book->unsurePhones(), 'total' => $book->countUnsure()]);
    }

    public function confirmPhones(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => (new LeadWork(new LeadBook($this->side())))->confirmPhones($request)]);
    }

    protected function campaigns(): LeadCampaigns
    {
        return new LeadCampaigns($this->side());
    }

    /** Se abre desde un correo, sin cuenta. */
    protected static function page(MailBrand $brand, bool $done, bool $teaches): Response
    {
        return new Response(view('leave', ['brand' => $brand, 'done' => $done, 'teaches' => $teaches]), 200, ['Cache-Control' => 'no-store', 'X-Robots-Tag' => 'noindex', 'Referrer-Policy' => 'no-referrer',
            'Content-Security-Policy' => "default-src 'none'; style-src-attr 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"]);
    }
}
