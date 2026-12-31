<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\Credits;
use App\Modules\Ai\Application\PdfPages;
use App\Modules\Ai\Application\ReadExam;
use App\Modules\Ai\Infrastructure\DeepSeekProvider;
use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Shared\Files\UnreadableFile;
use App\Shared\Files\WordReader;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

/** Un examen en PDF, en foto o en un Word sin formato. Vuelve como texto en el formato fácil, para revisarlo como cualquier otro. */
final readonly class ExamReaderController
{
    /** El máximo que se aparta; se cobra una por pregunta encontrada. */
    private const array MOST = [10, 20, 30, 40];

    private const int PAGES = 20;

    private const int LETTERS = 60000;

    /** Con menos, la letra pequeña no se lee. */
    private const int SIDE = 2400;

    public function __invoke(Request $request, TenantContext $context, Credits $credits, WrittenQuestions $banks, ImageStore $images, Accounts $accounts): JsonResponse
    {
        $request->validate([
            'key' => ['required', 'uuid'], 'bank_id' => ['required', 'uuid'], 'most' => ['required', Rule::in(self::MOST)],
            'file' => ['required', 'file', 'max:10240', 'extensions:pdf,docx,jpg,jpeg,png,webp'],
        ], ['most.*' => 'Elige hasta cuántas preguntas.', 'file.*' => 'Sube un PDF, una foto (JPG o PNG) o un Word (.docx), de hasta 10 MB.']);
        $place = $banks->place($request->string('bank_id')->value(), null);
        $file = $request->file('file');
        $file instanceof UploadedFile || abort(422);
        $name = $file->getClientOriginalName();

        [$mime, $bytes, $text, $lost] = [null, '', '', false];
        switch (mb_strtolower($file->getClientOriginalExtension())) {
            case 'pdf':
                [$mime, $bytes] = ['application/pdf', (string) $file->get()];
                // Antes de apartar nada: ese archivo no se va a poder leer
                $accounts->vendor()->readsPdf() || self::refuse(DeepSeekProvider::NO_PDF);
                $pages = PdfPages::count($bytes);
                $pages > 0 || self::refuse('No pudimos abrir ese PDF. Quítale la clave, vuelve a guardarlo como PDF o sube fotos de sus páginas.');
                $pages <= self::PAGES || self::refuse('Ese PDF tiene más de '.self::PAGES.' páginas. Divídelo en varios.');
                break;
            case 'docx':
                try {
                    ['chapters' => $chapters, 'images' => $count] = WordReader::chapters($file->getPathname(), '');
                } catch (UnreadableFile $e) {
                    self::refuse($e->getMessage());
                }
                $text = trim(implode("\n\n", array_map(fn (array $c): string => trim("{$c['title']}\n\n{$c['body']}"), $chapters)));
                $lost = $count > 0;
                mb_strlen($text) <= self::LETTERS || self::refuse('Ese Word es muy largo. Divídelo en varios.');
                break;
            default:
                [$mime, $bytes] = ['image/webp', $images->toWebp($file, self::SIDE, 'file')];
        }

        $tenant = (string) $context->tenantId();
        $most = $request->integer('most');
        $job = $credits->reserve($request->string('key')->value(), 'READ', ['QUESTION' => $most], Str::limit("Leer: $name", 137), $place['course_id']);
        if ($job['is_new']) {
            try {
                $mime === null || ReadExam::disk()->put(ReadExam::path($tenant, $job['id']), $bytes);
                dispatch(new ReadExam($tenant, $job['id'], $mime, $text, $most, $lost));
            } catch (Throwable $e) {
                ReadExam::disk()->delete(ReadExam::path($tenant, $job['id']));
                throw $e;
            }
        }

        return new JsonResponse(['data' => ['id' => $job['id']]], 201);
    }

    private static function refuse(string $why): never
    {
        throw ValidationException::withMessages(['file' => $why]);
    }
}
