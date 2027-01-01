<?php

declare(strict_types=1);

namespace App\Modules\Files\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Files\Application\StoreAudio;
use App\Modules\Files\Application\StoreUpload;
use App\Modules\Files\Domain\FileKind;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Files\UnreadableFile;
use App\Shared\Files\WordReader;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use stdClass;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

final readonly class FileController
{
    /** El lado más largo de una imagen que se ve chica, en puntos: el doble de lo que mide en pantalla. */
    private const int SMALL = 480;

    /** Sube un material de curso o el audio de una pregunta. Solo el personal. */
    public function store(Request $request, StoreUpload $store, UploadLimits $limits): JsonResponse
    {
        $request->validate(['kind' => ['required', Rule::enum(FileKind::class)->only([FileKind::Document, FileKind::Audio, FileKind::Video])], 'for_question' => ['boolean'], 'for_task' => ['boolean']]);
        $kind = FileKind::from($request->string('kind')->value());
        $most = $limits->now()[$kind === FileKind::Audio ? 'audio' : ($kind === FileKind::Video ? 'video' : 'document')];
        $request->validate(['file' => ['required', 'file', 'max:'.($most * 1024)]], ['file.*' => "Sube un archivo de hasta $most MB."]);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);
        $purpose = match (true) {
            $kind === FileKind::Audio && $request->boolean('for_question') => StoreAudio::QUESTION,
            $kind === FileKind::Video && $request->boolean('for_question') => StoreAudio::QUESTION_VIDEO,
            // Las guías de una tarea no son material: el alumno las recibe cuando se le abre
            $kind === FileKind::Document && $request->boolean('for_task') => 'task_guide',
            default => 'course_resource',
        };

        return new JsonResponse(['data' => DB::transaction(fn (): array => $store($file, $kind, $purpose))], 201);
    }

    /** ¿Ya lo revisó el antivirus? Solo le contesta a quien lo subió. */
    public function show(string $file, TenantContext $context, CurrentPerson $person): JsonResponse
    {
        $row = $context->elevate(fn () => DB::table('files')->where('id', $file)->where('uploaded_by', $person->id())->first(['scan_status']));

        return $row === null ? abort(404) : new JsonResponse(['data' => ['status' => $row->scan_status]]);
    }

    /**
     * Entrega el archivo. La firma prueba que el servidor autorizó a esta persona hace menos de 10 minutos;
     * además tiene que ser la misma sesión, así que un enlace copiado no le sirve a otro.
     */
    public function download(Request $request, string $file, CurrentPerson $person, TenantContext $context): Response
    {
        $row = self::asked($request, $file, $person, $context);
        if ($row instanceof JsonResponse) {
            return $row;
        }

        // Audio, video e imágenes se abren en la página; un PDF, solo si se pidió verlo; lo demás se descarga.
        $pdf = $row->mime_type === 'application/pdf' && $request->boolean('view');
        $inline = $pdf || preg_match('#^(audio|video)/#', $row->mime_type) === 1 || str_starts_with($row->mime_type, 'image/');

        $headers = [
            'Content-Type' => $row->mime_type,
            'X-Content-Type-Options' => 'nosniff',
            // El visor de PDF del navegador no funciona dentro de «sandbox»
            'Content-Security-Policy' => $pdf ? "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'" : "default-src 'none'; sandbox",
            'Cache-Control' => 'private, max-age=600',
        ];
        $disk = Storage::disk($row->disk);
        if (preg_match('#^(audio|video)/#', $row->mime_type) === 1 && config("filesystems.disks.{$row->disk}.driver") === 'local') {
            // Por partes: sin esto no se puede adelantar, y Safari ni siquiera lo abre
            return new BinaryFileResponse($disk->path($row->path), 200, $headers, false);
        }

        if ($row->mime_type === 'image/webp' && $request->boolean('small')) {
            return new HttpResponse(self::small($row), 200, $headers);
        }

        return $disk->response($row->path, $row->original_name, $headers, $inline ? 'inline' : 'attachment');
    }

    /** Se achica una vez. La clave es su contenido: si la retiran y queda en blanco, la de antes ya no se usa. */
    private static function small(stdClass $row): string
    {
        return Cache::remember('picture-small:'.self::SMALL.":{$row->checksum}", now()->addDay(), function () use ($row): string {
            $bytes = (string) Storage::disk($row->disk)->get($row->path);
            $image = @imagecreatefromstring($bytes);
            if ($image === false || max(imagesx($image), imagesy($image)) <= self::SMALL) {
                return $bytes;
            }
            $scale = self::SMALL / max(imagesx($image), imagesy($image));
            $small = imagescale($image, max(1, (int) round(imagesx($image) * $scale)), max(1, (int) round(imagesy($image) * $scale))) ?: $image;
            imagesavealpha($small, true);
            ob_start();
            imagewebp($small, null, 82);

            return (string) ob_get_clean();
        });
    }

    /** Un Word, para leerlo en la página: su texto con sus títulos, listas y tablas. */
    public function text(Request $request, string $file, CurrentPerson $person, TenantContext $context): JsonResponse
    {
        $row = self::asked($request, $file, $person, $context);
        if ($row instanceof JsonResponse) {
            return $row;
        }
        abort_unless($row->mime_type === FileKind::WORD, 404);
        $place = tempnam(sys_get_temp_dir(), 'doc');
        assert($place !== false);
        try {
            // El lector abre un archivo del equipo, y el de la institución puede estar en otro disco
            file_put_contents($place, Storage::disk($row->disk)->readStream($row->path));

            return new JsonResponse(['data' => WordReader::chapters($place, '')], 200, ['Cache-Control' => 'private, max-age=600']);
        } catch (UnreadableFile) {
            return new JsonResponse(['code' => 'NO_TEXT', 'message' => 'Este Word no se puede mostrar aquí. Descárgalo para verlo.'], 422);
        } finally {
            unlink($place);
        }
    }

    /** Lo que pidió con un enlace firmado para esa persona, si ya se puede entregar. */
    private static function asked(Request $request, string $file, CurrentPerson $person, TenantContext $context): stdClass|JsonResponse
    {
        abort_unless($request->query('person') === $person->id(), 403, 'Este enlace es de otra persona.');
        $row = $context->elevate(fn () => DB::table('files')->where('id', $file)->first(['disk', 'path', 'original_name', 'mime_type', 'scan_status', 'checksum']));
        abort_if($row === null, 404);

        return $row->scan_status === 'CLEAN' ? $row : new JsonResponse(['code' => 'FILE_NOT_READY', 'message' => $row->scan_status === 'INFECTED'
            ? 'Este archivo tenía un virus y se eliminó.' : 'El archivo todavía se está revisando. Prueba en un minuto.'], 409);
    }

    /** El logo, para cualquiera que abra la dirección de la institución. */
    public function logo(TenantContext $context): StreamedResponse|JsonResponse
    {
        return self::settingsImage($context, 'logo_file_id', 'logo.webp');
    }

    /** El logo en PNG, para los correos: Outlook no abre WebP. */
    public function mailLogo(TenantContext $context): Response
    {
        return self::png($context->elevate(fn () => DB::table('tenant_settings')->join('files', 'files.id', '=', 'tenant_settings.logo_file_id')->where('files.scan_status', 'CLEAN')->first(['files.disk', 'files.path'])));
    }

    /** Una imagen que alguien puso en un correo automático. */
    public function mailImage(string $file, TenantContext $context): Response
    {
        return self::png($context->elevate(fn () => DB::table('files')->where('id', $file)->where('purpose', TextFiles::PURPOSE)->where('visibility', 'public')->where('mime_type', 'image/webp')->where('scan_status', 'CLEAN')->first(['disk', 'path'])));
    }

    private static function png(?stdClass $row): Response
    {
        abort_if($row === null, 404);
        $image = imagecreatefromstring((string) Storage::disk($row->disk)->get($row->path));
        abort_if($image === false, 404);
        // Un correo mide 480 puntos de ancho: al doble se ve nítido y pesa poco
        $small = imagesx($image) > 960 ? (imagescale($image, 960) ?: $image) : $image;
        imagesavealpha($small, true);
        ob_start();
        imagepng($small, null, 9);

        return new HttpResponse((string) ob_get_clean(), 200, ['Content-Type' => 'image/png', 'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'; sandbox"]);
    }

    /** La foto de su entrada, también para cualquiera. */
    public function entrancePhoto(TenantContext $context): StreamedResponse|JsonResponse
    {
        return self::settingsImage($context, 'login_photo_id', 'entrada.webp');
    }

    /** La imagen del inicio del alumno. La ruta exige haber ingresado. */
    public function welcomePhoto(TenantContext $context): StreamedResponse|JsonResponse
    {
        return self::settingsImage($context, 'home_photo_id', 'bienvenida.webp', 'private');
    }

    private static function settingsImage(TenantContext $context, string $column, string $name, string $cache = 'public'): StreamedResponse|JsonResponse
    {
        $row = $context->elevate(fn () => DB::table('tenant_settings')->join('files', 'files.id', '=', "tenant_settings.$column")
            ->where('files.scan_status', 'CLEAN')->first(['files.disk', 'files.path']));

        return $row === null
            ? new JsonResponse(['code' => 'NO_IMAGE', 'message' => 'Sin imagen.'], 404)
            : Storage::disk($row->disk)->response($row->path, $name, ['Content-Type' => 'image/webp', 'Cache-Control' => "$cache, max-age=300", 'X-Content-Type-Options' => 'nosniff']);
    }
}
