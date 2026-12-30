<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Notices\Application\AutomaticMails;
use App\Modules\Notices\Application\SampleMail;
use App\Modules\Notices\Domain\AutomaticMail;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Outbox\Outbox;
use App\Shared\Text\MailText;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final readonly class AutomaticMailController
{
    public function __construct(private AutomaticMails $mails, private TextFiles $files) {}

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
        $kind = $this->kind($mail);
        ['subject' => $subject, 'body' => $body] = self::written($request);
        $this->mails->write($kind, $subject, $body);

        return $this->index();
    }

    /** Tal como llega, con datos de muestra. No guarda nada. */
    public function preview(Request $request, string $mail): JsonResponse
    {
        $request->validate(['subject' => ['present', 'nullable', 'string', 'max:120'], 'body' => ['present', 'nullable', 'string', 'max:2000']]);
        $brand = MailBrand::now();
        $letter = SampleMail::letter($this->kind($mail), $request->string('subject')->value(), $request->string('body')->value(), $brand);
        $this->files->share(MailText::images($request->string('body')->value()));

        return new JsonResponse(['data' => ['subject' => $letter->title, 'html' => $letter->render(), 'home' => $brand->home]]);
    }

    /** Se lo envía a quien lo está escribiendo, antes de guardarlo. */
    public function test(Request $request, string $mail, CurrentPerson $person, StudentDirectory $people, Outbox $outbox): JsonResponse
    {
        $kind = $this->kind($mail);
        ['subject' => $subject, 'body' => $body] = self::written($request);
        $email = $people->reachable([$person->id()])[$person->id()]['email'] ?? null;
        if ($email === null) {
            return new JsonResponse(['code' => 'NO_EMAIL', 'message' => 'Tu cuenta no tiene un correo a dónde enviarla.'], 422);
        }
        $this->files->share(MailText::images($body));
        $outbox->add(SampleMail::TOPIC, [(string) Str::uuid() => ['kind' => $kind->value, 'subject' => $subject, 'body' => $body, 'email' => $email]]);

        return new JsonResponse(['data' => ['email' => $email]]);
    }

    /** @return array{subject: string, body: string} */
    private static function written(Request $request): array
    {
        $request->validate(['subject' => ['required', 'string', 'max:120'], 'body' => ['required', 'string', 'max:2000']],
            ['subject.required' => 'Falta el asunto.', 'subject.*' => 'El asunto va en hasta 120 letras.', 'body.required' => 'Falta el mensaje.', 'body.*' => 'El mensaje va en hasta 2000 letras.']);

        return ['subject' => $request->string('subject')->squish()->value(), 'body' => trim(str_replace("\r\n", "\n", $request->string('body')->value()))];
    }

    public function turn(Request $request, string $mail): JsonResponse
    {
        $request->validate(['on' => ['required', 'boolean']]);
        $this->mails->turn($this->kind($mail), $request->boolean('on'));

        return $this->index();
    }
}
