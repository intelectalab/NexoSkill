<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Notices\Application\Popups;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Text\Marks;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

final readonly class PopupController
{
    /** Una pantalla de la plataforma o una página web. «//otro-sitio» y «javascript:» no son ninguna de las dos. */
    private const string LINK = '~^(/([^/\\\\\s][^\\\\\s]*)?|https?://[^\\\\\s/]+[^\\\\\s]*)$~uD';

    /** Solo YouTube y Vimeo. */
    private const string VIDEO = '~^https://((www\.|m\.|music\.)?youtube(-nocookie)?\.com/(watch\?([^\s#]*&)?v=|embed/|shorts/|live/|v/)[\w-]{11}([?&#/][^\s]*)?|youtu\.be/[\w-]{11}([?#/][^\s]*)?|(www\.|player\.)?vimeo\.com/([\w/-]+/)?\d{6,15}(/[0-9a-f]{6,40})?/?([?#][^\s]*)?)$~D';

    public function __construct(private Popups $popups) {}

    public function index(): JsonResponse
    {
        return new JsonResponse($this->popups->all());
    }

    public function store(Request $request, TextFiles $files): JsonResponse
    {
        $this->popups->save(null, $this->read($request, $files));

        return new JsonResponse($this->popups->all(), 201);
    }

    public function update(Request $request, TextFiles $files, string $popup): JsonResponse
    {
        $this->popups->save($popup, $this->read($request, $files));

        return $this->index();
    }

    public function turn(Request $request, string $popup): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->popups->turn($popup, $request->boolean('on'));

        return $this->index();
    }

    public function limit(Request $request): JsonResponse
    {
        $request->validate(['most' => ['required', 'integer', 'between:0,10']]);
        $this->popups->limit($request->integer('most'));

        return $this->index();
    }

    public function remove(string $popup): JsonResponse
    {
        $this->popups->remove($popup);

        return $this->index();
    }

    /** Los de quien ingresó. */
    public function mine(): JsonResponse
    {
        return new JsonResponse($this->popups->mine());
    }

    /** Los de quien no ingresó: solo los que son para visitantes y están vigentes. */
    public function outside(): JsonResponse
    {
        return new JsonResponse($this->popups->outside());
    }

    /** Lo que muestra un aviso vigente para visitantes, y ningún otro archivo de la institución. */
    public function file(string $file, TextFiles $files): Response
    {
        abort_unless($this->popups->showsOutside($file), 404);

        return $files->open($file) ?? abort(404);
    }

    /** @return array<string, mixed> la fila, con solo lo que ese tipo usa */
    private function read(Request $request, TextFiles $files): array
    {
        $request->merge(['goes_to' => $this->inside($request->string('goes_to')->trim()->value()) ?: null, 'image_to' => $this->inside($request->string('image_to')->trim()->value()) ?: null]);
        $kind = $request->string('kind')->value();
        $signed = $request->string('audience')->value() === 'SIGNED';
        $options = $this->popups->options();
        $courses = array_column($options['courses'], 'id');
        $known = $signed ? [] : ['prohibited'];
        $request->validate([
            'title' => ['required', 'string', 'max:160'], 'kind' => ['required', 'in:IMAGE,IMAGE_TEXT,VIDEO'],
            'body' => [$kind === 'IMAGE_TEXT' ? 'required' : 'nullable', 'string', 'max:4000', function (string $field, mixed $text, Closure $fail) use ($kind): void {
                if ($kind === 'IMAGE_TEXT' && is_string($text) && Marks::plain($text) === '') {
                    $fail('Escribe qué dice el aviso.');
                }
            }],
            'image' => [$kind === 'IMAGE' ? 'required' : 'nullable', 'uuid', function (string $field, mixed $id, Closure $fail) use ($files): void {
                if (is_string($id) && ! $files->has($id)) {
                    $fail('Sube la imagen otra vez.');
                }
            }],
            'image_alt' => [$kind === 'IMAGE' ? 'required' : 'nullable', 'string', 'max:300'], 'image_to' => ['nullable', 'string', 'max:500', 'regex:'.self::LINK],
            'video' => [$kind === 'VIDEO' ? 'required' : 'nullable', 'string', 'max:500', ...($kind === 'VIDEO' ? ['regex:'.self::VIDEO] : [])],
            'goes_to' => ['nullable', 'required_with:goes_text', 'string', 'max:500', 'regex:'.self::LINK], 'goes_text' => ['nullable', 'string', 'max:40'], 'new_tab' => ['boolean'],
            'position' => ['required', 'in:CENTER,TOP_LEFT,TOP_RIGHT,BOTTOM_LEFT,BOTTOM_RIGHT,TOP_CENTER,BOTTOM_CENTER,MIDDLE_LEFT,MIDDLE_RIGHT,BAR_TOP,BAR_BOTTOM'],
            'size' => ['required', 'in:SMALL,MEDIUM,LARGE'], 'style' => ['required', 'in:LIGHT,DARK,BRAND'], 'backdrop' => ['boolean'], 'queue' => ['required', 'in:TOGETHER,AFTER'],
            'trigger' => ['required', 'in:LOAD,SCROLL,LEAVE'], 'trigger_at' => ['nullable', 'integer', $request->string('trigger')->value() === 'SCROLL' ? 'between:1,100' : 'between:0,600'],
            'frequency' => ['required', 'in:ALWAYS,SESSION,DAYS,ONCE'], 'every_days' => ['nullable', 'required_if:frequency,DAYS', 'integer', 'between:1,365'],
            'from' => ['nullable', 'date'], 'until' => ['nullable', 'date', ...($request->filled('from') ? ['after:from'] : [])], 'priority' => ['nullable', 'integer', 'between:0,100'],
            'pages' => ['nullable', 'array'], 'pages.*' => ['distinct', Rule::in($request->string('audience')->value() === 'VISITORS' ? Popups::OUTSIDE : Popups::PAGES)],
            'audience' => ['required', 'in:ALL,SIGNED,VISITORS'], 'course_id' => ['nullable', ...$known, Rule::in($courses)], 'category_id' => ['nullable', ...$known, Rule::in(array_column($options['categories'], 'id'))],
            'interest' => ['nullable', ...$known, Rule::in($options['interest']['choices'] ?? [])], 'target_course_id' => ['nullable', ...$known, Rule::in($courses)], 'target_in' => ['nullable', 'boolean', 'required_with:target_course_id'],
        ], ['title.*' => 'Escribe un título, en hasta 160 letras.', 'body.*' => 'Escribe qué dice el aviso, en hasta 4000 letras.', 'image.*' => 'Sube una imagen.', 'image_alt.*' => 'Cuenta qué se ve en la imagen, en hasta 300 letras: es lo que oye quien no la ve.',
            'video.*' => 'Pega la dirección de un video de YouTube o Vimeo, que empiece con https://', 'goes_to.*' => 'Escribe a dónde lleva: una dirección que empiece con https://', 'image_to.*' => 'Escribe una dirección que empiece con https://', 'goes_text.*' => 'El botón lleva hasta 40 letras.',
            'trigger_at.*' => $request->string('trigger')->value() === 'SCROLL' ? 'Escribe un número entre 1 y 100.' : 'Escribe los segundos, entre 0 y 600.', 'every_days.*' => 'Escribe cada cuántos días, entre 1 y 365.', 'from.*' => 'Elige una fecha.', 'until.*' => 'Elige una fecha después de la de inicio.',
            'priority.*' => 'Escribe un número entre 0 y 100.', 'pages.*' => 'Elige pantallas de la lista.', 'course_id.*' => 'Elige un curso.', 'category_id.*' => 'Elige una categoría.', 'interest.*' => 'Elige una opción.', 'target_course_id.*' => 'Elige un curso.', 'target_in.*' => 'Elige quiénes.', '*.in' => 'Elige una opción de la lista.']);
        $text = fn (string $field): ?string => $request->string($field)->trim()->value() ?: null;
        $at = fn (string $field): ?Carbon => $request->filled($field) ? Carbon::parse($request->string($field)->value()) : null;
        $image = $kind === 'VIDEO' ? null : $text('image');

        return [
            'title' => $text('title'), 'kind' => $kind, 'body' => $kind === 'IMAGE' ? null : $text('body'), 'image_id' => $image, 'image_alt' => $image === null ? null : $text('image_alt'), 'image_to' => $image === null ? null : $text('image_to'), 'video_url' => $kind === 'VIDEO' ? $text('video') : null,
            'goes_to' => $text('goes_to'), 'goes_text' => $text('goes_to') === null ? null : ($text('goes_text') ?? 'Ver más'), 'new_tab' => $request->boolean('new_tab'),
            'position' => $text('position'), 'size' => $text('size'), 'style' => $text('style'), 'backdrop' => $request->boolean('backdrop'), 'queue' => $text('queue'),
            'trigger_on' => $text('trigger'), 'trigger_at' => $request->filled('trigger_at') ? $request->integer('trigger_at') : ($text('trigger') === 'SCROLL' ? 50 : 0), 'frequency' => $text('frequency'), 'every_days' => $text('frequency') === 'DAYS' ? $request->integer('every_days') : null,
            'starts_at' => $at('from'), 'ends_at' => $at('until'), 'priority' => $request->integer('priority'),
            // Dentro de un curso ya se sabe dónde sale
            'pages_json' => json_encode($request->filled('course_id') ? [] : array_values($request->array('pages')), JSON_THROW_ON_ERROR), 'audience' => $text('audience'),
            'course_id' => $text('course_id'), 'category_id' => $text('category_id'), 'interest' => $text('interest'), 'target_course_id' => $text('target_course_id'), 'target_in' => $text('target_course_id') === null ? null : $request->boolean('target_in'),
        ];
    }

    /** Una dirección copiada de la propia plataforma es una pantalla de aquí. */
    private function inside(string $address): string
    {
        $home = MailBrand::now()->home;

        return str_starts_with("$address/", "$home/") ? (substr($address, strlen($home)) ?: '/') : $address;
    }
}
