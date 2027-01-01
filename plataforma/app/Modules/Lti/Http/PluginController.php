<?php

declare(strict_types=1);

namespace App\Modules\Lti\Http;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Lti\Application\AskedInMoodle;
use App\Modules\Lti\Application\PluginSites;
use App\Modules\Lti\Application\Signer;
use App\Shared\Text\Marks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HtmlResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use ZipArchive;

/** El plugin qtype_nexo: preguntas de aquí dentro del cuestionario de Moodle. */
final readonly class PluginController
{
    public function __construct(private PluginSites $sites, private AskedInMoodle $asked, private Signer $signer) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => ['offered' => config()->boolean('services.moodle_plugin'), 'address' => $this->signer->home(), 'sites' => $this->sites->all()]]);
    }

    public function store(Request $request, CurrentPerson $person): JsonResponse
    {
        abort_unless(config()->boolean('services.moodle_plugin'), 404);
        $request->validate(['address' => ['required', 'string', 'max:255']], ['address.*' => 'Escribe la dirección de tu Moodle, que empiece con https://']);

        return new JsonResponse(['data' => ['key' => $this->sites->key($request->string('address')->trim()->value(), $person->id())]], 201);
    }

    /** El plugin, armado con los archivos de este servidor: así trae siempre la versión que entiende. */
    public function plugin(): BinaryFileResponse
    {
        abort_unless(config()->boolean('services.moodle_plugin'), 404);
        $from = resource_path('moodle/nexo');
        $to = (string) tempnam(sys_get_temp_dir(), 'nexo');
        $zip = new ZipArchive;
        $zip->open($to, ZipArchive::OVERWRITE);
        foreach (File::allFiles($from) as $file) {
            // Moodle espera una sola carpeta con el nombre del plugin
            $zip->addFile($file->getPathname(), 'nexo/'.str_replace('\\', '/', $file->getRelativePathname()));
        }
        $zip->close();

        return response()->download($to, 'qtype_nexo.zip', ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    public function update(Request $request, string $plugin): JsonResponse
    {
        $request->validate(['open' => ['required', 'boolean']]);
        $this->sites->open($plugin, $request->boolean('open'));

        return $this->index();
    }

    /** «Probar conexión» */
    public function ping(Request $request): JsonResponse
    {
        $site = $this->sites->signedBy($request);
        $clean = $request->validate(['moodle' => ['required', 'string', 'max:40'], 'plugin' => ['required', 'string', 'max:40']]);
        $this->sites->met($site->id, ['moodle' => $clean['moodle'], 'plugin' => $clean['plugin']]);

        return new JsonResponse(['data' => ['institution' => (string) DB::table('tenants')->value('name')]]);
    }

    /** Lo que el docente pegó en el formulario de Moodle, ¿sirve? */
    public function question(Request $request): JsonResponse
    {
        $this->sites->signedBy($request);
        $request->validate(['question' => ['required', 'uuid']]);
        $found = $this->asked->find($request->string('question')->value());
        if ($found === null) {
            return new JsonResponse(['code' => 'NOT_USABLE', 'message' => 'Esa pregunta no existe, no está publicada o no se corrige sola.'], 404);
        }

        return new JsonResponse(['data' => $found]);
    }

    public function grade(Request $request): JsonResponse
    {
        $site = $this->sites->signedBy($request);
        $request->validate(['question' => ['required', 'uuid'], 'ref' => ['required', 'regex:/^[0-9a-f]{40}$/'], 'response' => ['present', 'array']]);
        $graded = $this->asked->grade($site->id, $request->string('question')->value(), $request->string('ref')->value(), $request->array('response'), keep: true);

        return new JsonResponse(['data' => ['fraction' => $graded['fraction'], 'feedback' => array_map(Marks::named(...), [...$graded['result']['feedback'] ?? [], ...array_values($graded['result']['notes'] ?? [])])]]);
    }

    /** La interfaz, con permiso para verse dentro de ese Moodle y de ningún otro sitio. En desarrollo la sirve Vite. */
    public function page(Request $request): HtmlResponse
    {
        $file = resource_path('site/index.html');
        abort_unless(is_file($file), 404);
        $origin = $this->sites->originOf((string) $request->query('site')) ?? "'none'";

        return new HtmlResponse((string) file_get_contents($file), 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer',
            'Content-Security-Policy' => "default-src 'none'; script-src 'self' https://www.youtube.com https://player.vimeo.com https://assets.mediadelivery.net; style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: https:; connect-src 'self' https://vimeo.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://iframe.mediadelivery.net https://player.mediadelivery.net; base-uri 'none'; form-action 'none'; frame-ancestors $origin"]);
    }

    public function show(Request $request): JsonResponse
    {
        $pass = $this->sites->pass($request->string('token')->value());

        return new JsonResponse(['data' => ['site' => $pass['site']->origin, 'review' => $pass['review'], 'solution' => $pass['solution'], ...$this->asked->show($pass['site']->id, $pass['question'], $pass['ref'])]]);
    }

    /** La corrección con su solución, solo si Moodle dijo que ya se puede ver. */
    public function review(Request $request): JsonResponse
    {
        $pass = $this->sites->pass($request->string('token')->value());
        abort_unless($pass['review'] && $pass['solution'], 403);
        $request->validate(['response' => ['present', 'array']]);

        return new JsonResponse(['data' => $this->asked->grade($pass['site']->id, $pass['question'], $pass['ref'], $request->array('response'), keep: false)['result']]);
    }

    public function file(string $file, FileCatalog $files): Response
    {
        return $files->openMedia($file) ?? abort(404);
    }
}
