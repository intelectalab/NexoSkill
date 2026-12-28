<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Platform\Domain\Landing;
use App\Modules\Platform\Domain\SiteImage;
use App\Modules\Platform\Infrastructure\LandingData;
use App\Modules\Platform\Infrastructure\LandingStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/** La portada: la ve cualquiera y la cambia solo el equipo de NexoSkill. */
final readonly class LandingController
{
    public function __construct(private LandingStore $store, private LandingData $data) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->data->all()]);
    }

    public function image(string $box): Response
    {
        $path = $this->store->imagePath($box);
        abort_if($path === null, 404);

        return Storage::disk(config()->string('filesystems.files_disk'))->response($path, "$box.webp", [
            'Content-Type' => 'image/webp', 'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $phone = ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'];
        $clean = $request->validate([
            'title' => ['required', 'string', 'max:90'],
            'subtitle' => ['nullable', 'string', 'max:300'],
            'first_button' => ['required', 'string', 'max:30'],
            'second_button' => ['required', 'string', 'max:30'],
            'notice' => ['nullable', 'string', 'max:200'],
            'video_url' => ['nullable', 'string', 'max:300', 'regex:~^https://((www\.)?(youtube\.com|youtu\.be|vimeo\.com)|player\.vimeo\.com|iframe\.mediadelivery\.net)/~'],
            'plans' => ['present', 'list', 'max:'.Landing::MAX_PLANS],
            'plans.*.title' => ['required', 'string', 'max:60'],
            'plans.*.price' => ['required', 'string', 'max:60'],
            'plans.*.yearly' => ['nullable', 'string', 'max:60'],
            'plans.*.text' => ['nullable', 'string', 'max:600'],
            'plans.*.featured' => ['boolean'],
            'questions' => ['present', 'list', 'max:'.Landing::MAX_QUESTIONS],
            'questions.*.title' => ['required', 'string', 'max:160'],
            'questions.*.text' => ['required', 'string', 'max:800'],
            'plan_questions' => ['present', 'list', 'max:'.Landing::MAX_QUESTIONS],
            'plan_questions.*.title' => ['required', 'string', 'max:160'],
            'plan_questions.*.text' => ['required', 'string', 'max:800'],
            'terms' => ['nullable', 'string', 'max:'.Landing::MAX_LEGAL],
            'privacy' => ['nullable', 'string', 'max:'.Landing::MAX_LEGAL],
            'quotes' => ['present', 'list', 'max:'.Landing::MAX_QUOTES],
            'quotes.*.title' => ['required', 'string', 'max:120'],
            'quotes.*.text' => ['required', 'string', 'max:400'],
            'form' => ['required', 'boolean'],
            'hidden' => ['present', 'list'],
            'hidden.*' => ['distinct', Rule::in(Landing::SECTIONS)],
            'ready' => ['present', 'list'],
            'ready.*' => ['distinct', Rule::in(Landing::PROMISES)],
            'contact_email' => ['nullable', 'string', 'email', 'max:254'],
            'contact_phone' => $phone,
            'whatsapp' => $phone,
        ], [
            'title.required' => 'Escribe el título.',
            'title.max' => 'El título admite hasta 90 letras.',
            'subtitle.*' => 'Admite hasta 300 letras.',
            '*_button.*' => 'Escribe qué dice el botón, en hasta 30 letras.',
            'notice.*' => 'Admite hasta 200 letras.',
            'video_url.*' => 'Pega el enlace de un video de YouTube, Vimeo o Bunny.',
            'plans.*.title.*' => 'Escribe el nombre del plan, en hasta 60 letras.',
            'plans.*.price.*' => 'Escribe el precio, en hasta 60 letras.',
            'plans.*.yearly.*' => 'Admite hasta 60 letras.',
            'plans.*.text.*' => 'Admite hasta 600 letras.',
            'questions.*.title.*' => 'Escribe la pregunta, en hasta 160 letras.',
            'questions.*.text.*' => 'Escribe la respuesta, en hasta 800 letras.',
            'plan_questions.*.title.*' => 'Escribe la pregunta, en hasta 160 letras.',
            'plan_questions.*.text.*' => 'Escribe la respuesta, en hasta 800 letras.',
            'terms.*' => 'Admite hasta 30 000 letras.',
            'privacy.*' => 'Admite hasta 30 000 letras.',
            'quotes.*.title.*' => 'Escribe quién lo dice, en hasta 120 letras.',
            'quotes.*.text.*' => 'Escribe la opinión, en hasta 400 letras.',
            'contact_email.*' => 'Escribe un correo válido.',
            'contact_phone.*' => 'Escribe un teléfono válido, de hasta 20 números.',
            'whatsapp.*' => 'Escribe un número válido, de hasta 20 números.',
        ]);

        $content = [];
        foreach (array_keys(Landing::DEFAULT) as $key) {
            $content[$key] = $clean[$key] ?? null;
        }
        foreach (['plans' => ['title', 'price', 'yearly', 'text'], 'questions' => ['title', 'text'], 'plan_questions' => ['title', 'text'], 'quotes' => ['title', 'text']] as $list => $fields) {
            /** @var list<array<string, string|bool|null>> $rows */
            $rows = $clean[$list];
            $content[$list] = array_map(fn (array $row): array => [
                ...array_combine($fields, array_map(fn (string $f): string|bool|null => $row[$f] ?? null, $fields)),
                ...($list === 'plans' ? ['featured' => (bool) ($row['featured'] ?? false)] : []),
            ], $rows);
        }
        $content['form'] = $request->boolean('form');
        $this->store->save($content, self::adminId($request));

        return $this->show();
    }

    /** Una imagen nueva empieza centrada y sin descripción: la anterior era de otra foto. */
    public function storeImage(Request $request, string $box, ImageStore $images): JsonResponse
    {
        $request->validate(['image' => ['required', 'file', 'max:10240']], ['image.*' => 'Sube una imagen de hasta 10 MB.']);
        $upload = $request->file('image');
        assert($upload instanceof UploadedFile);
        $this->store->saveImage($box, $images->toWebp($upload, SiteImage::MAX_SIDE, 'image'), self::adminId($request));

        return $this->show();
    }

    public function describeImage(Request $request, string $box): JsonResponse
    {
        $request->validate([
            'alt' => ['nullable', 'string', 'max:200'],
            'x' => ['required', 'integer', 'between:0,100'],
            'y' => ['required', 'integer', 'between:0,100'],
            // Una foto de otra persona lleva su nombre: esos permisos lo piden
            'author' => ['nullable', 'required_if:license,CCBY,CCBYSA', 'string', 'max:120'],
            'source_url' => ['nullable', 'required_if:license,CCBY,CCBYSA', 'string', 'max:300', 'url:https'],
            'license' => ['nullable', Rule::in(SiteImage::LICENSES)],
        ], ['alt.*' => 'Admite hasta 200 letras.', 'author.*' => 'Escribe de quién es la foto, en hasta 120 letras.', 'source_url.*' => 'Pega el enlace de donde salió, que empiece con https://.', 'license.*' => 'Elige un permiso de la lista.']);
        $text = fn (string $key): string => trim($request->string($key)->toString());
        $this->store->describeImage($box, ['alt' => $text('alt'), 'x' => $request->integer('x'), 'y' => $request->integer('y'), 'author' => $text('author'), 'source_url' => $text('source_url'), 'license' => $text('license')], self::adminId($request));

        return $this->show();
    }

    /** Vuelve la imagen inicial. */
    public function removeImage(string $box): JsonResponse
    {
        $this->store->removeImage($box);

        return $this->show();
    }

    private static function adminId(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }
}
