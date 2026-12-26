<?php

declare(strict_types=1);

namespace App\Modules\Lti\Http;

use App\Modules\Lti\Application\OpenTool;
use App\Modules\Lti\Application\ReceiveScores;
use App\Modules\Lti\Application\Refused;
use App\Modules\Lti\Application\Signer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/** Lo que una herramienta externa le pide a NexoSkill. */
final readonly class ServiceController
{
    public function __construct(private OpenTool $opens, private ReceiveScores $scores, private Signer $signer) {}

    /** El navegador vuelve de la herramienta para que se confirme quién es. */
    public function authorize(Request $request): Response
    {
        $asked = [];
        foreach (['login_hint', 'client_id', 'redirect_uri', 'nonce', 'response_type', 'scope', 'state'] as $name) {
            $value = $request->input($name);
            $asked[$name] = is_string($value) && strlen($value) <= 4000 ? $value : '';
        }
        try {
            ['to' => $to, 'token' => $token] = $this->opens->answer($asked);
        } catch (Refused $e) {
            $e->detail === '' || logger()->warning('Herramienta externa: no se pudo abrir', ['why' => $e->getMessage(), 'detail' => Str::limit($e->detail, 300)]);

            return Page::show('No se pudo abrir', '<p>'.e($e->getMessage()).'</p>', status: 422);
        }

        return Page::show('Abriendo…', '<form id="f" method="post" action="'.e($to).'"><input type="hidden" name="id_token" value="'.e($token).'"><input type="hidden" name="state" value="'.e($asked['state']).'"></form>', script: "document.getElementById('f').submit()", sendsTo: $to);
    }

    public function token(Request $request): JsonResponse
    {
        $text = fn (string $name): string => is_string($v = $request->input($name)) && strlen($v) <= 10_000 ? $v : '';
        $given = $text('grant_type') === 'client_credentials' && $text('client_assertion_type') === 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer' ? $this->scores->permit($text('client_assertion'), $text('scope')) : null;

        return $given === null ? new JsonResponse(['error' => 'invalid_client'], 400)
            : new JsonResponse(['access_token' => $given['token'], 'token_type' => 'Bearer', 'expires_in' => ReceiveScores::SECONDS, 'scope' => $given['scope']], 200, ['Cache-Control' => 'no-store']);
    }

    public function line(Request $request, string $item): JsonResponse
    {
        if ($this->scores->toolFor((string) $request->bearerToken(), OpenTool::LINE, $item) === null) {
            return new JsonResponse(['error' => 'invalid_token'], 401);
        }

        return new JsonResponse(['id' => $this->signer->address("items/$item/lineitem"), 'scoreMaximum' => 100, 'label' => $this->scores->title($item), 'resourceLinkId' => $item], 200, ['Content-Type' => 'application/vnd.ims.lis.v2.lineitem+json']);
    }

    public function score(Request $request, string $item): JsonResponse
    {
        $tool = $this->scores->toolFor((string) $request->bearerToken(), OpenTool::SCORE, $item);
        if ($tool === null) {
            return new JsonResponse(['error' => 'invalid_token'], 401);
        }
        // Su tipo de contenido no es «application/json», así que se lee aparte
        $body = json_decode($request->getContent(), true, 8);
        $check = validator(is_array($body) ? $body : [], [
            'userId' => ['required', 'string', 'max:255'], 'timestamp' => ['required', 'string', 'max:40', 'date'],
            'activityProgress' => ['required', 'in:Initialized,Started,InProgress,Submitted,Completed'], 'gradingProgress' => ['required', 'in:FullyGraded,Pending,PendingManual,Failed,NotReady'],
            'scoreGiven' => ['nullable', 'numeric', 'min:0', 'max:1000000'], 'scoreMaximum' => ['nullable', 'required_with:scoreGiven', 'numeric', 'gt:0', 'max:1000000'],
        ]);
        if ($check->fails()) {
            return new JsonResponse(['error' => 'invalid_score', 'fields' => array_keys($check->errors()->messages())], 400);
        }

        /** @var array{userId: string, timestamp: string, activityProgress: string, gradingProgress: string, scoreGiven?: float|int|null, scoreMaximum?: float|int|null} $score */
        $score = $check->validated();

        return new JsonResponse((object) [], $this->scores->receive($tool, $item, $score));
    }
}
