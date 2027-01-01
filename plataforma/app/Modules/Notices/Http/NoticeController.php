<?php

declare(strict_types=1);

namespace App\Modules\Notices\Http;

use App\Modules\Notices\Application\Announcements;
use App\Modules\Notices\Application\Inbox;
use App\Modules\Tenancy\Application\Contracts\MailBrand;
use App\Shared\Text\Marks;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class NoticeController
{
    public function __construct(private Inbox $inbox, private Announcements $announcements) {}

    public function inbox(Request $request): JsonResponse
    {
        $request->validate(['page' => ['integer', 'between:1,100000']]);

        return new JsonResponse(['data' => $this->inbox->show($request->integer('page', 1))]);
    }

    public function read(Request $request): JsonResponse
    {
        $request->validate(['id' => ['nullable', 'uuid']]);
        $this->inbox->read($request->string('id')->value() ?: null);

        return new JsonResponse(['data' => $this->inbox->show()]);
    }

    public function preferences(): JsonResponse
    {
        return new JsonResponse(['data' => $this->inbox->preferences()]);
    }

    public function prefer(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'boolean'], 'quiet' => ['required', 'boolean']]);
        $this->inbox->prefer($request->boolean('email'), $request->boolean('quiet'));

        return $this->preferences();
    }

    /** Con «course», solo los de ese curso. */
    public function announcements(Request $request): JsonResponse
    {
        $request->validate(['course' => ['nullable', 'uuid'], 'page' => ['integer', 'between:1,100000']]);

        return new JsonResponse($this->announcements->page($request->string('course')->value() ?: null, $request->integer('page', 1), $request->has('page') ? 20 : 50));
    }

    public function announce(Request $request): JsonResponse
    {
        $request->merge(['goes_to' => $this->inside(trim($request->string('goes_to')->value())) ?: null]);
        $narrow = $request->filled('course_id') || $request->filled('category_id');
        $request->validate([
            'title' => ['required', 'string', 'max:160'], 'body' => ['required', 'string', 'max:4000', function (string $field, mixed $text, Closure $fail): void {
                // Solo una imagen sin decir qué se ve: quien abre el correo sin imágenes no recibiría nada
                if (is_string($text) && Marks::plain($text) === '') {
                    $fail(Marks::attachments($text) > 0 ? 'A la imagen le falta decir qué se ve. Tócala, elige «Cambiar» y escríbelo: sin eso, quien no la ve recibe un anuncio en blanco.'
                        : 'Escribe algo, o cuenta qué se ve en la imagen: en un correo sin imágenes no se entendería.');
                }
            }], 'category_id' => ['nullable', 'uuid', 'prohibits:course_id'], 'course_id' => ['nullable', 'uuid'], 'audience' => ['required_without_all:course_id,category_id', 'nullable', 'in:ALL,STUDENTS,PARENTS'.($narrow ? '' : ',TEACHERS')],
            'from' => ['nullable', 'date', 'after:now'], 'until' => ['nullable', 'date', $request->filled('from') ? 'after:from' : 'after:now'],
            // Una pantalla de la plataforma o una página segura; «//otro-sitio» y «javascript:» no son ninguna de las dos
            'goes_to' => ['nullable', 'string', 'max:500', 'regex:~^(/([^/\\\\\s][^\\\\\s]*)?|https://[^\\\\\s/]+[^\\\\\s]*)$~uD'], 'goes_text' => ['nullable', 'string', 'max:40'],
            'email' => ['required', 'boolean'], 'needs_ack' => ['boolean'], 'popup' => ['boolean'], 'spoken' => ['nullable', 'string', 'max:80'],
        ], ['spoken.*' => 'Lo que se lee a los niños va en hasta 80 letras.', 'title.*' => 'Escribe un título, en hasta 160 letras.', 'body.*' => 'Escribe el anuncio, en hasta 4000 letras.', 'course_id.*' => 'Elige un curso.', 'category_id.*' => 'Elige una categoría o un curso, no los dos.', 'goes_to.*' => 'Escribe una dirección que empiece con https://', 'goes_text.*' => 'El botón lleva hasta 40 letras.', 'from.*' => 'Elige una fecha que todavía no pase.', 'audience.*' => 'Elige para quién es.', 'until.*' => $request->filled('from') ? 'Elige una fecha después de la de publicación.' : 'Elige una fecha que todavía no pase.']);
        $this->announcements->publish(trim($request->string('title')->value()), trim($request->string('body')->value()), $request->string('audience')->value() ?: ($narrow ? 'STUDENTS' : 'ALL'), $request->string('course_id')->value() ?: null,
            $request->string('until')->value() ?: null, $request->boolean('email'), $request->boolean('needs_ack'), trim($request->string('spoken')->value()) ?: null, $request->boolean('popup'),
            $request->string('category_id')->value() ?: null, $request->string('goes_to')->value() ?: null, trim($request->string('goes_text')->value()) ?: null, $request->string('from')->value() ?: null);

        return new JsonResponse(['data' => $this->announcements->list()], 201);
    }

    /** Una dirección copiada de la propia plataforma es una pantalla de aquí. */
    private function inside(string $address): string
    {
        $home = MailBrand::now()->home;

        return str_starts_with("$address/", "$home/") ? (substr($address, strlen($home)) ?: '/') : $address;
    }

    public function entering(): JsonResponse
    {
        return new JsonResponse(['data' => $this->announcements->entering()]);
    }

    public function close(string $announcement): JsonResponse
    {
        $this->announcements->close($announcement);

        return new JsonResponse(null, 204);
    }

    public function acknowledge(string $announcement): JsonResponse
    {
        $this->announcements->acknowledge($announcement);

        return new JsonResponse(['data' => $this->announcements->list()]);
    }

    public function missing(string $announcement): JsonResponse
    {
        return new JsonResponse(['data' => $this->announcements->missing($announcement)]);
    }

    public function remind(string $announcement): JsonResponse
    {
        $this->announcements->remind($announcement);

        return $this->missing($announcement);
    }

    public function spoken(): JsonResponse
    {
        $all = $this->announcements->spoken();

        return new JsonResponse(['data' => array_map(fn (string $id): array => ['id' => $id, 'text' => $all[$id]], array_keys($all))]);
    }

    public function remove(string $announcement): JsonResponse
    {
        $this->announcements->remove($announcement);

        return new JsonResponse(['data' => $this->announcements->list()]);
    }
}
