<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Agenda\Application\Contracts\OpenCampuses;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Sales\Application\InstitutionLeads;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\Plans;
use App\Modules\Sales\Application\WebPages;
use App\Modules\Sales\Domain\Events\LeadArrived;
use App\Modules\Sales\Domain\WebBody;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Leads\LeadBook;
use App\Shared\Leads\LeadWork;
use App\Shared\Money\Country;
use App\Shared\Tenancy\TenantContext;
use App\Shared\Text\Marks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HtmlResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/** La página que cualquiera abre, sin cuenta. Solo lo publicado, y solo si la institución la encendió. */
final readonly class WebController
{
    public function __construct(private InstitutionLeads $leads, private Offers $offers, private Features $features, private TenantContext $context, private Plans $plans, private WebPages $pages) {}

    public function show(OpenCampuses $campuses): JsonResponse
    {
        $page = $this->pages->live() ?? abort(404);
        /** @var list<array{kind: string}> $sections */
        $sections = $page['sections'];
        $kinds = array_column($sections, 'kind');

        return new JsonResponse(['data' => $this->context->elevate(function () use ($page, $kinds, $campuses): array {
            $sells = in_array('COURSES', $kinds, true);
            $catalog = $sells ? $this->offers->catalog([], [], open: true) : ['data' => [], 'bundles' => []];

            return ['page' => $page, 'sells' => $this->features->sells(), 'courses' => array_map(self::clean(...), $catalog['data']), 'bundles' => array_map(self::clean(...), $catalog['bundles']),
                'plans' => $sells ? $this->plans->listed() : [], 'campuses' => in_array('CAMPUSES', $kinds, true) ? $campuses->all() : []];
        })]);
    }

    /**
     * Lo que se vende, sin lo que solo le importa a un alumno.
     *
     * @param  array<string, mixed>  $offer
     * @return array<string, mixed>
     */
    public static function clean(array $offer): array
    {
        return array_diff_key($offer, ['enrolled' => 0, 'order' => 0, 'trial' => 0]);
    }

    /**
     * La misma página, para Google y para quien comparte el enlace: con su título, su descripción y su imagen ya puestos.
     * La pide el servidor web en vez del archivo de siempre. En desarrollo las sirve Vite.
     */
    public function shell(Request $request): HtmlResponse
    {
        $file = resource_path('site/index.html');
        abort_unless(is_file($file), 404);
        $page = $this->pages->live() ?? abort(404);
        $name = (string) DB::table('tenants')->value('name');
        $url = rtrim(str_replace('{slug}', Str::before($request->getHost(), '.'), config()->string('tenancy.institution_url')), '/');
        /** @var array{seo_title: string|null, seo_text: string|null, seo_image: string|null, sections: list<array{kind: string, title: string|null, text: string|null, image: string|null}>} $page */
        $hero = array_values(array_filter($page['sections'], fn (array $s): bool => $s['kind'] === 'HERO'))[0] ?? null;
        $title = $page['seo_title'] ?? $name;
        $description = $page['seo_text'] ?? Str::limit((string) preg_replace('/\s+/u', ' ', Marks::plain($hero['text'] ?? '')), 160);
        $image = $page['seo_image'] ?? $hero['image'] ?? null;
        // Con el enlace de un curso, se presenta el curso
        $course = $this->shared($request->query('curso'), array_column($page['sections'], 'kind'));
        if ($course !== null) {
            $title = "{$course['title']} · $name";
            $description = Str::limit((string) preg_replace('/\s+/u', ' ', Marks::plain((string) $course['summary'])), 160) ?: $description;
        }
        $picture = $course['cover']['image']['id'] ?? null;
        $picture = is_string($picture) ? "$url/api/v1/web/pictures/$picture" : ($image === null ? null : "$url/api/v1/web/files/$image");
        $address = $course === null ? $url : "$url?curso={$course['id']}";
        $head = '<title>'.e($title).'</title>';
        foreach (array_filter(['name="description"' => $description, 'property="og:site_name"' => $name, 'property="og:locale"' => 'es_PE', 'property="og:type"' => 'website', 'property="og:title"' => $title, 'property="og:description"' => $description,
            'property="og:url"' => $address, 'property="og:image"' => (string) $picture, 'name="twitter:card"' => $picture === null ? 'summary' : 'summary_large_image']) as $of => $content) {
            $head .= "\n    <meta $of content=\"".e($content).'" />';
        }
        $head .= "\n    <link rel=\"canonical\" href=\"".e($address).'" />';

        return new HtmlResponse(str_replace('<title>Aula virtual</title>', $head, (string) file_get_contents($file)), 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache', 'X-Robots-Tag' => 'all']);
    }

    /**
     * El curso de un enlace compartido, si la página lo muestra.
     *
     * @param  list<string>  $kinds  las partes de la página
     * @return array<string, mixed>|null
     */
    private function shared(mixed $id, array $kinds): ?array
    {
        return ! is_string($id) || ! in_array('COURSES', $kinds, true) ? null
            : $this->context->elevate(fn (): ?array => array_column($this->offers->catalog([], [], open: true)['data'], null, 'id')[$id] ?? null);
    }

    /** Las fotos de las portadas de lo que está en venta, y ninguna otra de la biblioteca. */
    public function picture(string $picture, FileCatalog $files): Response
    {
        abort_unless($this->features->showsWeb() && $this->features->sells(), 404);

        return $this->context->elevate(function () use ($picture, $files): Response {
            $covers = json_encode(array_column($this->offers->catalog([], [], open: true)['data'], 'cover'), JSON_THROW_ON_ERROR);
            abort_unless(str_contains($covers, "\"id\":\"$picture\""), 404);

            return $files->openPicture($picture) ?? abort(404);
        });
    }

    /** Lo que muestra la página publicada, y ningún otro archivo de la institución. */
    public function textFile(string $file, TextFiles $files): Response
    {
        abort_unless(WebBody::shows($this->pages->live() ?? abort(404), $file), 404);

        return $files->open($file) ?? abort(404);
    }

    /** Un plan se pide por su nombre: no es un curso ni un paquete. */
    private function isOffered(string $id): bool
    {
        return in_array($id, array_column($this->leads->products(), 'id'), true);
    }

    public function store(Request $request): Response
    {
        // Sin ventas no hay Prospectos donde llegue
        abort_unless($this->features->showsWeb() && $this->features->sells(), 404);
        $request->validate(['product_id' => ['nullable', 'uuid'], 'bundle' => ['nullable', 'boolean'], 'phone_country' => ['nullable', Rule::in(Country::codes())], 'utm' => ['nullable', 'array']]);
        // Lo que le interesa sale del catálogo, no de lo que escriba
        $request->merge(['interest' => null, 'size' => null, 'source' => null]);
        $lead = LeadWork::read($request, fromWeb: true);
        $this->context->elevate(fn () => DB::transaction(function () use ($request, $lead): void {
            $wanted = $request->string('product_id')->value();
            $title = $wanted === '' ? null : ($this->offers->listed($wanted, $request->boolean('bundle'))->title ?? array_column($this->plans->listed(), 'title', 'id')[$wanted] ?? null);
            $lead['interest'] = $title === null ? null : mb_substr($title, 0, 160);
            $id = (new LeadWork(new LeadBook($this->leads)))->add($lead, ['country' => $request->string('phone_country')->value() ?: null, 'product' => $title !== null && $this->isOffered($wanted) ? $wanted : null]);
            DB::afterCommit(fn () => event(new LeadArrived($id, (string) $lead['name'], $lead['interest'])));
        }));

        return new Response('', 204);
    }
}
