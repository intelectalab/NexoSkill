<?php

declare(strict_types=1);

namespace App\Modules\Lti\Http;

use App\Modules\Lti\Application\Arrivals;
use App\Modules\Lti\Application\Choices;
use App\Modules\Lti\Application\Launch;
use App\Modules\Lti\Application\Platforms;
use App\Modules\Lti\Application\Refused;
use App\Modules\Lti\Application\Signer;
use App\Modules\Lti\Application\Tools;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use stdClass;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/** Lo que Moodle abre en el navegador de una persona. */
final readonly class LaunchController
{
    /** Une el principio y el fin del saludo en el mismo navegador. No es la sesión ni dice quién es. */
    private const string MARK = 'nexo_lti';

    public function __construct(private Launch $launch, private Arrivals $arrivals, private Choices $choices, private Platforms $platforms, private Signer $signer) {}

    public function keys(): JsonResponse
    {
        return new JsonResponse($this->signer->keys(), 200, ['Cache-Control' => 'public, max-age=3600']);
    }

    public function register(Request $request): Response
    {
        try {
            $moodle = $this->platforms->register($this->text($request, 'token'), $this->text($request, 'openid_configuration'), $this->text($request, 'registration_token', 8000));
        } catch (Refused $e) {
            return $this->refuse($e, $this->text($request, 'openid_configuration'));
        }
        $to = Page::js(Tools::originOf($moodle));

        // Moodle espera este aviso para cerrar la ventana y mostrar la herramienta
        return Page::show('Listo, ya están conectados', '<p>Ahora revisa la herramienta en Moodle y pulsa «Activar».</p>', $moodle,
            "(window.opener||window.parent).postMessage({subject:'org.imsglobal.lti.close'},$to);");
    }

    public function login(Request $request): Response
    {
        $browser = $request->cookies->get(self::MARK);
        $browser = is_string($browser) && strlen($browser) === 43 ? $browser : Str::random(43);
        try {
            $to = $this->launch->begin($this->text($request, 'iss'), $this->text($request, 'client_id'), $this->text($request, 'login_hint'), $this->text($request, 'lti_message_hint', 4000), $browser);
        } catch (Refused $e) {
            return $this->refuse($e, null);
        }
        $answer = new RedirectResponse($to, 302, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
        // Moodle vuelve con un formulario desde su propia dirección: sin «None» el navegador no la devolvería
        $answer->headers->setCookie(new Cookie(self::MARK, $browser, now()->addMinutes(15), config()->string('session.path'), null, true, true, true, Cookie::SAMESITE_NONE));

        return $answer;
    }

    public function launch(Request $request): Response
    {
        $browser = $request->cookies->get(self::MARK);
        $issuer = null;
        try {
            ['platform' => $platform, 'claims' => $claims, 'same' => $same] = $this->launch->finish($this->text($request, 'state'), $this->text($request, 'id_token', 20_000), is_string($browser) ? $browser : '');
            $issuer = $platform->issuer;

            return match ($claims[Launch::CLAIM.'message_type'] ?? null) {
                'LtiDeepLinkingRequest' => $this->choose($this->choices->begin($platform, $claims), $issuer),
                'LtiResourceLinkRequest' => $this->enter($platform, $claims, $same, in_array($request->headers->get('Sec-Fetch-Dest'), ['iframe', 'frame', 'embed', 'object'], true)),
                default => throw new Refused('Tu Moodle pidió algo que NexoSkill no hace.'),
            };
        } catch (Refused $e) {
            return $this->refuse($e, $issuer);
        }
    }

    /** El marco que espera pregunta si ya eligió. */
    public function answer(string $wait): JsonResponse
    {
        return new JsonResponse(['data' => $this->choices->answer($wait)], 200, ['Cache-Control' => 'no-store']);
    }

    /** @param array<string, mixed> $claims */
    private function enter(stdClass $platform, array $claims, bool $same, bool $framed): Response
    {
        if (Arrivals::teaches($claims)) {
            $link = $this->arrivals->link($platform, $claims);
            $to = "{$this->signer->home()}/cursos/{$link->course_id}/{$link->item_id}";

            return Page::show('Tus alumnos entran por aquí', '<p>Cada quien llega directo a la actividad y su nota vuelve sola a Moodle. Para verla, cambiarla o calificar, ábrela en NexoSkill con tu cuenta.</p><a class="b" target="_blank" rel="noopener" href="'.e($to).'">Abrir en NexoSkill</a>', $platform->issuer);
        }
        // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro
        $to = "{$this->signer->home()}/moodle#{$this->arrivals->student($platform, $claims)}";
        // En su propia ventana sigue de frente; dentro de un marco se ofrece abrirla
        if ($same && ! $framed) {
            return new RedirectResponse($to, 302, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
        }

        return Page::show('Tu actividad está lista', '<p>Se abre en otra ventana. Cuando termines, tu nota vuelve sola a Moodle.</p><a class="b" target="_blank" rel="noopener" href="'.e($to).'">Empezar</a>', $platform->issuer);
    }

    /** @param array{wait: string, pick: string} $codes */
    private function choose(array $codes, string $issuer): Response
    {
        $to = "{$this->signer->home()}/elegir-para-moodle#{$codes['pick']}";
        $ask = Page::js(parse_url($this->signer->address("choice/{$codes['wait']}"), PHP_URL_PATH) ?: '');

        return Page::show('Elige qué actividad poner', '<p>Se abre en otra ventana, con tu cuenta de NexoSkill. Deja esta abierta: apenas elijas, vuelve sola a tu curso.</p><a class="b" target="_blank" rel="noopener" href="'.e($to).'">Elegir en NexoSkill</a><p id="n" role="status"></p>', $issuer, <<<JS
            let busy=false;const ask=async()=>{if(busy)return;busy=true;try{const r=await fetch($ask,{headers:{Accept:'application/json'}});
            if(r.status===410){clearInterval(timer);document.getElementById('n').textContent='Esto tardó demasiado. Cierra esta ventana y vuelve a pulsar «Seleccionar contenido».'}
            const d=r.ok?(await r.json()).data:null;if(d){clearInterval(timer);const f=document.createElement('form');f.method='post';f.action=d.url;const i=document.createElement('input');i.type='hidden';i.name='JWT';i.value=d.jwt;f.append(i);document.body.append(f);f.submit()}}catch{}busy=false};
            const timer=setInterval(ask,2500);addEventListener('focus',ask);
            JS);
    }

    private function refuse(Refused $e, ?string $frame): Response
    {
        $e->detail === '' || logger()->warning('Moodle: no se pudo seguir', ['why' => $e->getMessage(), 'detail' => Str::limit($e->detail, 300)]);

        return Page::show('No se pudo abrir', '<p>'.e($e->getMessage()).'</p>', $frame === '' || $frame === null || Platforms::hostOf($frame) === '' ? null : $frame, status: 422);
    }

    private function text(Request $request, string $name, int $max = 2000): string
    {
        $value = $request->input($name);

        return is_string($value) && strlen($value) <= $max ? $value : '';
    }
}
