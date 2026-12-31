<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

use App\Shared\Text\Marks;
use Closure;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Lo que lleva la página pública: sus secciones en orden y lo que es de toda la página. Texto simple o con marcas, nunca código. */
final class WebBody
{
    /** Las secciones que puede tener. */
    public const array KINDS = ['HERO', 'COURSES', 'WHY', 'TEACHERS', 'REVIEWS', 'FAQ', 'GALLERY', 'CAMPUSES', 'CONTACT', 'TEXT', 'VIDEO', 'PLANS', 'STATS', 'LOGOS', 'EVENTS', 'MAP', 'ASK'];

    /** De estas, una sola: salen de los datos de la institución o serían la misma dos veces. */
    private const array ONCE = ['HERO', 'COURSES', 'PLANS', 'CAMPUSES', 'MAP', 'CONTACT', 'ASK'];

    /** Las formas de cada sección. La primera es la de siempre: lo que se armó antes no cambia. */
    private const array LOOKS = [
        'HERO' => ['PHOTO', 'SIDE', 'CENTER', 'SLIDES'], 'COURSES' => ['GRID', 'STRIP', 'LIST'], 'WHY' => ['TEXT', 'CARDS', 'CHECKS'], 'TEACHERS' => ['ROW', 'CARDS', 'ROUND'], 'REVIEWS' => ['CARDS', 'QUOTE', 'STRIP'],
        'FAQ' => ['FOLD', 'OPEN', 'CARDS'], 'GALLERY' => ['GRID', 'MOSAIC', 'STRIP'], 'TEXT' => ['RIGHT', 'LEFT', 'TOP'], 'STATS' => ['ROW', 'CARDS', 'LINES'], 'LOGOS' => ['ROW', 'CARDS', 'STRIP'], 'EVENTS' => ['LIST', 'CARDS', 'LINE'],
        'VIDEO' => ['WIDE', 'RIGHT', 'LEFT'], 'CONTACT' => ['LIST', 'CARDS'], 'CAMPUSES' => ['GRID', 'CARDS'], 'PLANS' => ['GRID', 'STRIP'], 'MAP' => ['WIDE', 'SIDE'], 'ASK' => ['PLAIN', 'BOX'],
    ];

    /** AUTO: una clara y otra gris, como siempre. OWN: el de «color», solo de esa sección. */
    private const array TONES = ['AUTO', 'PLAIN', 'SOFT', 'TINT', 'BRAND', 'DARK', 'ACCENT', 'OWN'];

    private const string COLOR = '/^#[0-9a-f]{6}$/Di';

    /** Lo que la tarjeta de un curso puede contar. Lo que un curso no tiene, se omite. */
    public const array SHOWS = ['IMAGE', 'CATEGORY', 'LEVEL', 'MODULES', 'HOURS', 'MODE', 'START', 'GOALS', 'SUMMARY', 'CONTENT', 'FREE', 'PRICE', 'SEATS', 'ACCESS', 'CERTIFICATE', 'TEACHER'];

    /** Lo que mostraba antes de poder elegirlo: así ninguna página cambia sola. */
    private const array SHOWN = ['IMAGE', 'CATEGORY', 'LEVEL', 'MODULES', 'HOURS', 'MODE', 'START', 'GOALS', 'SUMMARY', 'CONTENT', 'FREE', 'PRICE', 'SEATS'];

    /** A dónde lleva su botón. */
    private const array GOES = ['COURSES', 'CONTACT', 'WHATSAPP', 'ENTER'];

    /** Cada red, con la dirección que se le acepta. */
    private const array NETWORKS = ['facebook' => 'facebook\.com', 'instagram' => 'instagram\.com', 'tiktok' => 'tiktok\.com', 'youtube' => 'youtube\.com', 'linkedin' => 'linkedin\.com'];

    /** Lo que es de toda la página, y cuánto admite cada texto. */
    private const array TEXTS = ['notice' => 160, 'foot' => 300, 'phone' => 20, 'email' => 254, 'address' => 200, 'seo_title' => 70, 'seo_text' => 170, 'terms' => 20000, 'privacy' => 20000];

    /**
     * Con lo que empieza quien nunca la editó. Lo que queda vacío no se publica: aquí no se inventa nada de la institución.
     *
     * @param  array{name: string, phone: string|null, email: string|null, address: string|null}  $institution
     * @return array<string, mixed>
     */
    public static function first(array $institution, bool $sells): array
    {
        $sections = array_values(array_filter([
            ['id' => 'portada', 'kind' => 'HERO', 'on' => true, 'title' => $institution['name'], 'button' => $sells ? 'Ver cursos' : 'Ingresar', 'to' => $sells ? 'COURSES' : 'ENTER'],
            $sells ? ['id' => 'cursos', 'kind' => 'COURSES', 'on' => true, 'menu' => true, 'title' => 'Nuestros cursos', 'all' => true] : null,
            ['id' => 'razones', 'kind' => 'WHY', 'on' => true, 'title' => 'Por qué estudiar aquí'],
            ['id' => 'docentes', 'kind' => 'TEACHERS', 'on' => true, 'title' => 'Nuestros docentes'],
            ['id' => 'preguntas', 'kind' => 'FAQ', 'on' => true, 'title' => 'Preguntas frecuentes'],
            ['id' => 'opiniones', 'kind' => 'REVIEWS', 'on' => false, 'title' => 'Lo que dicen'],
            ['id' => 'contacto', 'kind' => 'CONTACT', 'on' => true, 'menu' => true, 'title' => 'Contacto'],
        ]));

        return self::whole(['sections' => $sections, 'phone' => $institution['phone'], 'email' => $institution['email'], 'address' => $institution['address']]);
    }

    /**
     * Completa lo que falte, para que quien la lee encuentre siempre lo mismo.
     *
     * @param  array<mixed>  $saved
     * @return array<string, mixed>
     */
    public static function whole(array $saved): array
    {
        $body = ['sections' => array_values(array_map(self::section(...), array_filter(is_array($saved['sections'] ?? null) ? $saved['sections'] : [], is_array(...))))];
        foreach ([...array_keys(self::TEXTS), 'whatsapp', 'seo_image', ...array_keys(self::NETWORKS)] as $field) {
            $body[$field] = self::text($saved[$field] ?? null);
        }
        // A dónde lleva el aviso de arriba, el botón flotante y la animación al bajar
        $goes = self::text($saved['notice_to'] ?? null);

        return [...$body, 'notice_to' => in_array($goes, self::GOES, true) ? $goes : null, 'float' => (bool) ($saved['float'] ?? false), 'motion' => (bool) ($saved['motion'] ?? false)];
    }

    /**
     * Lo que llega de la pantalla, comprobado. Solo trae los campos que cambiaron.
     *
     * @param  array<mixed>  $sent
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    public static function read(array $sent): array
    {
        $known = ['sections', 'whatsapp', 'seo_image', 'notice_to', 'float', 'motion', ...array_keys(self::TEXTS), ...array_keys(self::NETWORKS)];
        $sent = array_intersect_key($sent, array_flip($known));
        if (is_string($sent['whatsapp'] ?? null)) {
            $sent['whatsapp'] = preg_replace('/[^0-9A-Za-z]/', '', $sent['whatsapp']);
        }
        $rules = [
            'sections' => ['sometimes', 'array', 'list', 'min:1', 'max:20', self::once(...)],
            'sections.*' => ['array'],
            'sections.*.id' => ['required', 'string', 'regex:/^[a-z0-9-]{1,40}$/D', 'distinct'],
            'sections.*.kind' => ['required', Rule::in(self::KINDS)],
            'sections.*.on' => ['required', 'boolean'],
            'sections.*.menu' => ['required', 'boolean'],
            'sections.*.all' => ['required', 'boolean'],
            'sections.*.title' => ['present', 'nullable', 'string', 'max:120'],
            'sections.*.text' => ['present', 'nullable', 'string', 'max:10000'],
            'sections.*.image' => ['present', 'nullable', 'uuid'],
            'sections.*.button' => ['present', 'nullable', 'string', 'max:40'],
            'sections.*.to' => ['present', Rule::in(self::GOES)],
            // Quien tenía abierta la página de antes no los manda
            'sections.*.look' => ['sometimes', 'nullable', 'string', 'max:10'],
            'sections.*.tone' => ['sometimes', Rule::in(self::TONES)],
            'sections.*.color' => ['sometimes', 'nullable', 'required_if:sections.*.tone,OWN', 'string', 'regex:'.self::COLOR],
            'sections.*.size' => ['sometimes', 'in:S,M,L'],
            'sections.*.align' => ['sometimes', 'in:LEFT,CENTER'],
            'sections.*.link' => ['sometimes', 'nullable', 'string', 'max:500', 'url:https'],
            'sections.*.show' => ['sometimes', 'array', 'list', 'max:20'],
            'sections.*.show.*' => [Rule::in(self::SHOWS)],
            'notice_to' => ['sometimes', 'nullable', Rule::in(self::GOES)],
            'float' => ['sometimes', 'boolean'],
            'motion' => ['sometimes', 'boolean'],
            'sections.*.items' => ['present', 'array', 'list', 'max:30'],
            'sections.*.items.*.title' => ['present', 'nullable', 'string', 'max:160'],
            'sections.*.items.*.detail' => ['present', 'nullable', 'string', 'max:160'],
            'sections.*.items.*.text' => ['present', 'nullable', 'string', 'max:1500'],
            'sections.*.items.*.image' => ['present', 'nullable', 'uuid'],
            'sections.*.items.*.allowed' => ['required', 'boolean'],
            'whatsapp' => ['sometimes', 'nullable', 'regex:/^[0-9]{8,15}$/D'],
            'seo_image' => ['sometimes', 'nullable', 'uuid'],
        ];
        foreach (self::TEXTS as $field => $max) {
            $rules[$field] = ['sometimes', 'nullable', 'string', "max:$max"];
        }
        $rules['email'][] = 'email';
        $rules['phone'][] = 'regex:/^[0-9 +()-]+$/D';
        foreach (self::NETWORKS as $network => $host) {
            $rules[$network] = ['sometimes', 'nullable', 'string', 'max:200', "regex:~^https://([a-z]+\\.)?$host/[^\\s<>\"]+$~Di"];
        }
        $messages = [
            'sections.min' => 'Deja al menos una sección.', 'sections.max' => 'Admite hasta 20 secciones.',
            'sections.*.title.*' => 'Admite hasta 120 letras.', 'sections.*.text.*' => 'Admite hasta 10 000 letras.', 'sections.*.button.*' => 'Admite hasta 40 letras.',
            'sections.*.color.*' => 'Elige un color.',
            'sections.*.link.*' => 'Pega la dirección del video, que empiece con https://',
            'sections.*.items.max' => 'Admite hasta 30.', 'sections.*.items.*.text.*' => 'Admite hasta 1500 letras.', 'sections.*.items.*.*' => 'Admite hasta 160 letras.',
            'whatsapp.*' => 'Escribe el número con el código del país, por ejemplo 51 999 888 777.', 'email.*' => 'Escribe un correo válido.', 'phone.*' => 'Escribe un teléfono válido, de hasta 20 números.',
        ];
        foreach (self::TEXTS as $field => $max) {
            $messages["$field.max"] = "Admite hasta $max letras.";
        }
        foreach (array_keys(self::NETWORKS) as $network) {
            $messages["$network.*"] = "Copia la dirección completa de tu página, por ejemplo https://www.$network.com/tuinstitucion.";
        }
        Validator::make($sent, $rules, $messages)->validate();

        return array_intersect_key(self::whole($sent), $sent);
    }

    /**
     * Sin marca propia en su plan cambia los textos, el contacto y qué cuenta cada curso. Las secciones, su orden y sus imágenes quedan como estaban.
     *
     * @param  array<string, mixed>  $new
     * @param  array<string, mixed>  $now
     * @return array<string, mixed>
     */
    public static function onlyTexts(array $new, array $now): array
    {
        if (isset($new['sections'])) {
            /** @var list<array<string, mixed>> $sent */
            $sent = $new['sections'];
            /** @var list<array<string, mixed>> $saved */
            $saved = $now['sections'];
            $byId = array_column($sent, null, 'id');
            $new['sections'] = array_map(function (array $old) use ($byId): array {
                $wanted = $byId[$old['id']] ?? $old;
                $images = array_column(is_array($old['items']) ? $old['items'] : [], 'image');
                $items = array_map(fn (array $item): array => in_array($item['image'], $images, true) ? $item : [...$item, 'image' => null], is_array($wanted['items']) ? array_values(array_filter($wanted['items'], is_array(...))) : []);

                return [...$old, 'title' => $wanted['title'], 'text' => $wanted['text'], 'button' => $wanted['button'], 'show' => $wanted['show'], 'items' => $items];
            }, $saved);
        }

        return [...$new, ...(array_key_exists('seo_image', $new) ? ['seo_image' => $now['seo_image']] : [])];
    }

    /**
     * Lo que ve cualquiera: sin las secciones apagadas ni las que no tienen nada que mostrar.
     *
     * @param  array<string, mixed>  $body
     * @param  bool  $courses  vende, o tiene algún curso que mostrar
     * @return array<string, mixed>
     */
    public static function visible(array $body, bool $sells, bool $courses): array
    {
        /** @var list<array<string, mixed>> $sections */
        $sections = $body['sections'];
        $says = fn (array $s): bool => match ($s['kind']) {
            'COURSES' => $courses,
            // Las sedes salen de otra parte: si no hay ninguna abierta, la página no pinta la sección
            'HERO', 'CAMPUSES' => true,
            'CONTACT' => $sells || $s['text'] !== null || array_filter([$body['phone'], $body['email'], $body['address'], $body['whatsapp']]) !== [],
            // Los planes salen de Ventas: si no hay ninguno a la vista, la página no pinta la sección
            'PLANS', 'ASK' => $sells,
            'VIDEO' => $s['link'] !== null,
            'MAP' => $body['address'] !== null,
            default => $s['text'] !== null || $s['image'] !== null || $s['items'] !== [],
        };

        return [...$body, 'sections' => array_values(array_filter($sections, fn (array $s): bool => $s['on'] === true && $says($s)))];
    }

    /**
     * Una opinión se publica solo con permiso de quien la dio.
     *
     * @param  array<string, mixed>  $body
     *
     * @throws ValidationException
     */
    public static function mayPublish(array $body): void
    {
        /** @var list<array{kind: string, on: bool, items: list<array{title: string|null, allowed: bool}>}> $sections */
        $sections = $body['sections'];
        foreach ($sections as $at => $section) {
            foreach ($section['on'] && $section['kind'] === 'REVIEWS' ? $section['items'] : [] as $i => $review) {
                if (! $review['allowed']) {
                    throw ValidationException::withMessages(["sections.$at.items.$i.allowed" => 'Falta el permiso de '.($review['title'] ?? 'su autor').' para publicar su opinión.']);
                }
            }
        }
        if (array_filter($sections, fn (array $s): bool => $s['on']) === []) {
            throw ValidationException::withMessages(['sections' => 'Enciende al menos una sección.']);
        }
    }

    /**
     * Lo que la página deja ver de cada curso.
     *
     * @param  array<string, mixed>  $body
     * @return list<string>
     */
    public static function shownOfCourses(array $body): array
    {
        /** @var list<array{kind: string, show: list<string>}> $sections */
        $sections = $body['sections'];

        return array_column($sections, 'show', 'kind')['COURSES'] ?? [];
    }

    /**
     * ¿Los términos o la privacidad muestran este archivo?
     *
     * @param  array<string, mixed>  $body
     */
    public static function legalShows(array $body, string $file): bool
    {
        return Marks::shows(self::text($body['terms'])."\n".self::text($body['privacy']), $file);
    }

    /**
     * ¿La página muestra este archivo?
     *
     * @param  array<string, mixed>  $body
     */
    public static function shows(array $body, string $file): bool
    {
        /** @var list<array{text: string|null, image: string|null, items: list<array{image: string|null}>}> $sections */
        $sections = $body['sections'];
        foreach ($sections as $section) {
            if ($section['image'] === $file || in_array($file, array_column($section['items'], 'image'), true) || Marks::shows($section['text'] ?? '', $file)) {
                return true;
            }
        }

        return $body['seo_image'] === $file || self::legalShows($body, $file);
    }

    /**
     * @param  array<mixed>  $s
     * @return array<string, mixed>
     */
    private static function section(array $s): array
    {
        $items = array_filter(is_array($s['items'] ?? null) ? $s['items'] : [], is_array(...));

        $kind = self::text($s['kind'] ?? null);
        $looks = self::LOOKS[$kind] ?? [''];
        $pick = fn (string $field, array $all): string => in_array($s[$field] ?? null, $all, true) ? (string) $s[$field] : (string) $all[0];

        $color = self::text($s['color'] ?? null);
        $color = $color !== null && preg_match(self::COLOR, $color) === 1 ? mb_strtolower($color) : null;
        $tone = $pick('tone', self::TONES);

        return ['id' => self::text($s['id'] ?? null), 'kind' => $kind, 'look' => $pick('look', $looks), 'tone' => $tone === 'OWN' && $color === null ? 'AUTO' : $tone, 'color' => $color, 'size' => $pick('size', ['M', 'S', 'L']), 'align' => $pick('align', ['LEFT', 'CENTER']), 'link' => self::text($s['link'] ?? null), 'on' => (bool) ($s['on'] ?? false), 'menu' => (bool) ($s['menu'] ?? false), 'all' => (bool) ($s['all'] ?? true),
            'title' => self::text($s['title'] ?? null), 'text' => self::text($s['text'] ?? null), 'image' => self::text($s['image'] ?? null), 'button' => self::text($s['button'] ?? null), 'to' => self::text($s['to'] ?? null) ?? 'CONTACT',
            'show' => $kind === 'COURSES' ? array_values(array_intersect(self::SHOWS, is_array($s['show'] ?? null) ? $s['show'] : self::SHOWN)) : [],
            'items' => array_values(array_map(fn (array $i): array => ['title' => self::text($i['title'] ?? null), 'detail' => self::text($i['detail'] ?? null), 'text' => self::text($i['text'] ?? null), 'image' => self::text($i['image'] ?? null), 'allowed' => (bool) ($i['allowed'] ?? false)], $items))];
    }

    private static function text(mixed $value): ?string
    {
        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }

    private static function once(string $attribute, mixed $value, Closure $fail): void
    {
        $kinds = array_filter(array_column(is_array($value) ? $value : [], 'kind'), fn (mixed $kind): bool => in_array($kind, self::ONCE, true));
        if (count($kinds) !== count(array_unique($kinds))) {
            $fail('De esa sección va una sola en la página.');
        }
    }
}
