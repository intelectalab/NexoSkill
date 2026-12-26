<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Notices\Application\AutomaticMails;
use App\Modules\Notices\Domain\AutomaticMail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class AutomaticMailController
{
    public function __construct(private AutomaticMails $mails) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->mails->all()]);
    }

    /** Se busca aquí y no en la ruta: primero se mira el permiso. */
    private function kind(string $kind): AutomaticMail
    {
        return AutomaticMail::tryFrom($kind) ?? abort(404);
    }

    public function update(Request $request, string $mail): JsonResponse
    {
        $request->validate(['subject' => ['required', 'string', 'max:120'], 'body' => ['required', 'string', 'max:2000']],
            ['subject.required' => 'Falta el asunto.', 'subject.*' => 'El asunto va en hasta 120 letras.', 'body.required' => 'Falta el mensaje.', 'body.*' => 'El mensaje va en hasta 2000 letras.']);
        $this->mails->write($this->kind($mail), $request->string('subject')->squish()->value(), trim(str_replace("\r\n", "\n", $request->string('body')->value())));

        return $this->index();
    }

    public function turn(Request $request, string $mail): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->mails->turn($this->kind($mail), $request->boolean('on'));

        return $this->index();
    }
}
