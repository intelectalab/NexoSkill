<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El docente elige desde Moodle qué actividad poner en su curso. Moodle lo abre en un marco, donde el navegador no deja usar la sesión:
 * se elige en otra ventana y el marco, que espera, le entrega a Moodle lo elegido.
 *
 * @phpstan-import-type Claims from Launch
 *
 * @phpstan-type Waiting array{platform: string, issuer: string, client: string, deployment: string, return: string, data: string|null, chosen: array{link: string, title: string}|null}
 */
final readonly class Choices
{
    private const int MINUTES = 60;

    private const string CLAIM = 'https://purl.imsglobal.org/spec/lti-dl/claim/';

    private const string GONE = 'Esto tardó demasiado. Vuelve a Moodle y pulsa otra vez «Seleccionar contenido».';

    public function __construct(private TenantContext $context, private Launch $launch, private Signer $signer, private CourseDirectory $courses, private CourseSeats $seats, private CourseResults $results, private CurrentPerson $person, private AuditTrail $audit) {}

    /**
     * @param  Claims  $claims
     * @return array{wait: string, pick: string} wait: lo guarda el marco; pick: va en la ventana donde se elige
     *
     * @throws Refused
     */
    public function begin(stdClass $platform, array $claims): array
    {
        $settings = $claims[self::CLAIM.'deep_linking_settings'] ?? null;
        $settings = is_array($settings) ? $settings : [];
        $return = is_string($settings['deep_link_return_url'] ?? null) ? $settings['deep_link_return_url'] : '';
        if (! Arrivals::teaches($claims) || Platforms::hostOf($return) !== Platforms::hostOf($platform->issuer) || ! str_starts_with($return, parse_url($platform->issuer, PHP_URL_SCHEME).'://')
            || ! in_array('ltiResourceLink', (array) ($settings['accept_types'] ?? []), true)) {
            throw new Refused('Solo quien enseña en ese curso de Moodle puede elegir una actividad.');
        }
        [$wait, $pick] = [Str::random(48), Str::random(48)];
        $deployment = $claims[Launch::CLAIM.'deployment_id'] ?? '';
        $this->keep($wait, ['platform' => $platform->id, 'issuer' => $platform->issuer, 'client' => $platform->client_id, 'deployment' => is_scalar($deployment) ? (string) $deployment : '',
            'return' => $return, 'data' => is_string($data = $settings['data'] ?? null) ? $data : null, 'chosen' => null]);
        Cache::put($this->launch->key('pick', $pick), $wait, now()->addMinutes(self::MINUTES));

        return ['wait' => $wait, 'pick' => $pick];
    }

    /**
     * Lo que puede elegir quien pregunta: lo que lleva nota en los cursos publicados que dicta.
     *
     * @return array{moodle: string, courses: list<array{id: string, title: string, items: list<array{id: string, type: string, title: string}>}>}
     */
    public function options(string $pick): array
    {
        $waiting = $this->waiting($this->waitOf($pick)) ?? $this->gone();
        $titles = $this->person->role() === 'COORDINATOR' ? array_map(fn (array $c): string => $c['title'], array_filter($this->seats->brochure(), fn (array $c): bool => ! $c['over'])) : $this->courses->taught();
        $courses = [];
        foreach ($titles as $id => $title) {
            $items = $this->results->graded($id);
            $items === [] || $courses[] = ['id' => $id, 'title' => $title, 'items' => $items];
        }

        return ['moodle' => (string) DB::table('lti_platforms')->where('id', $waiting['platform'])->value('name'), 'courses' => $courses];
    }

    public function choose(string $pick, string $courseId, string $itemId): void
    {
        $this->courses->authorize($courseId);
        $item = array_column($this->results->graded($courseId), null, 'id')[$itemId] ?? throw ValidationException::withMessages(['item_id' => 'Esa actividad ya no está. Elige otra.']);
        $wait = $this->waitOf($pick);
        $waiting = $this->waiting($wait) ?? $this->gone();
        // El mismo contenido en el mismo Moodle usa el mismo enlace
        $link = DB::table('lti_links')->where('platform_id', $waiting['platform'])->where('course_id', $courseId)->where('item_id', $itemId)->value('id');
        if (! is_string($link)) {
            // Al azar, no por fecha: es lo que impide adivinar el de otro curso
            $link = (string) Str::uuid();
            DB::table('lti_links')->insert(['id' => $link, 'tenant_id' => $this->context->tenantId(), 'platform_id' => $waiting['platform'], 'course_id' => $courseId, 'item_id' => $itemId, 'created_by' => $this->person->id()]);
            $this->audit->note('moodle.activity', 'course', $courseId, ['name' => $item['title']]);
        }
        $this->keep($wait, [...$waiting, 'chosen' => ['link' => $link, 'title' => $item['title']]]);
        Cache::forget($this->launch->key('pick', $pick));
    }

    /** @return array{url: string, jwt: string}|null lo que el marco le entrega a Moodle; null si todavía no eligió */
    public function answer(string $wait): ?array
    {
        $waiting = $this->waiting($wait) ?? $this->gone();
        if ($waiting['chosen'] === null) {
            return null;
        }
        Cache::forget($this->launch->key('choice', $wait));

        return ['url' => $waiting['return'], 'jwt' => $this->signer->sign([
            'iss' => $waiting['client'], 'aud' => $waiting['issuer'],
            Launch::CLAIM.'message_type' => 'LtiDeepLinkingResponse', Launch::CLAIM.'version' => '1.3.0', Launch::CLAIM.'deployment_id' => $waiting['deployment'],
            ...($waiting['data'] === null ? [] : [self::CLAIM.'data' => $waiting['data']]),
            self::CLAIM.'content_items' => [[
                'type' => 'ltiResourceLink', 'title' => $waiting['chosen']['title'], 'url' => $this->signer->address('launch'), 'custom' => ['actividad' => $waiting['chosen']['link']],
                'lineItem' => ['scoreMaximum' => SendScores::OUT_OF, 'label' => $waiting['chosen']['title'], 'resourceId' => $waiting['chosen']['link']],
                // En su propia ventana: dentro de un marco el navegador no guarda la sesión
                'window' => ['targetName' => '_blank'],
            ]],
        ], 300)];
    }

    /** De dónde es el marco que espera, para dejarlo enviar ahí. */
    public function returnsTo(string $wait): string
    {
        return ($this->waiting($wait) ?? $this->gone())['return'];
    }

    /** @param Waiting $waiting */
    private function keep(string $wait, array $waiting): void
    {
        Cache::put($this->launch->key('choice', $wait), $waiting, now()->addMinutes(self::MINUTES));
    }

    /** @return Waiting|null */
    private function waiting(string $wait): ?array
    {
        /** @var Waiting|null */
        return $wait === '' ? null : Cache::get($this->launch->key('choice', $wait));
    }

    private function waitOf(string $pick): string
    {
        $wait = Cache::get($this->launch->key('pick', $pick));

        return is_string($wait) ? $wait : '';
    }

    private function gone(): never
    {
        throw ValidationException::withMessages(['code' => self::GONE])->status(410);
    }
}
