<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Enrollments;
use App\Modules\Courses\Application\LearnerCourse;
use App\Modules\Courses\Application\SelfEnrollment;
use App\Modules\Courses\Application\Waitlist;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\Response;

/** Lo que ve el alumno: siempre la versión publicada. */
final readonly class LearnController
{
    public function __construct(private LearnerCourse $courses, private CurrentPerson $person) {}

    public function index(Enrollments $seats, Waitlist $waitlist, SelfEnrollment $open): JsonResponse
    {
        $mine = $this->courses->list($this->person->id());

        return new JsonResponse(['data' => $mine, 'open' => $open->shown(array_column($mine, null, 'id')), 'can_join' => $seats->joinable(), 'waiting' => array_values($waitlist->of($this->person->id()))]);
    }

    /** Un curso gratuito: entra por su cuenta. */
    public function enter(Request $request, string $course, SelfEnrollment $open): JsonResponse
    {
        $request->validate(['key' => ['nullable', 'string', 'max:40']], ['key.*' => 'Escribe la clave del curso.']);
        $open->enter($course, $this->person->id(), $request->string('key')->squish()->value());

        return new JsonResponse(['data' => ['id' => $course]], 201);
    }

    /** El curso gratuito está lleno: queda en su lista de espera. */
    public function waitOpen(string $course, SelfEnrollment $open, Waitlist $waitlist): JsonResponse
    {
        // Con clave se espera dando la clave
        abort_unless(($open->open()[$course] ?? true) === false, 404);
        $waitlist->enterAlone($course, $this->person->id());

        return new JsonResponse(['data' => array_values($waitlist->of($this->person->id()))], 201);
    }

    /** El curso de esa clave está lleno: queda en su lista de espera. */
    public function wait(Request $request, Waitlist $waitlist): JsonResponse
    {
        $request->validate(['key' => ['required', 'string', 'max:40']], ['key.*' => 'Escribe la clave del curso.']);
        $waitlist->enterWithKey($this->person->id(), $request->string('key')->squish()->value());

        return new JsonResponse(['data' => array_values($waitlist->of($this->person->id()))], 201);
    }

    public function stopWaiting(string $course, Waitlist $waitlist): JsonResponse
    {
        $waitlist->leave($course, $this->person->id());

        return new JsonResponse(null, 204);
    }

    /** Con la clave que le dio su docente. */
    public function join(Request $request, Enrollments $seats): JsonResponse
    {
        $request->validate(['key' => ['required', 'string', 'max:40']], ['key.*' => 'Escribe la clave del curso.']);

        return new JsonResponse(['data' => ['id' => $seats->join($this->person->id(), $request->string('key')->squish()->value())]], 201);
    }

    public function show(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->show($this->person->id(), $course)]);
    }

    public function classes(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->classes($this->person->id(), $course)]);
    }

    public function people(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->classmates($this->person->id(), $course)]);
    }

    /** Para el buscador general. */
    public function find(Request $request): JsonResponse
    {
        $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']]);

        return new JsonResponse(['data' => $this->courses->findPeople($this->person->id(), $request->string('q')->squish()->value())]);
    }

    public function item(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->item($this->person->id(), $course, $item)]);
    }

    /** Los archivos de una carpeta juntos. Solo entran los que esta persona puede descargar uno por uno. */
    public function zip(Request $request, string $course, string $item): Response
    {
        $request->validate(['only' => ['array', 'max:30'], 'only.*' => ['uuid']]);

        return $this->courses->zip($this->person->id(), $course, $item, $request->has('only') ? $request->array('only') : null);
    }

    /** Vuelve a resolver una actividad terminada. */
    public function again(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->again($this->person->id(), $course, $item)]);
    }

    public function answer(Request $request, string $course, string $item, string $question): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['present', 'nullable', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response') ?? [];

        return new JsonResponse(['data' => $this->courses->answer($this->person->id(), $course, $item, $question, $request->string('key')->value(), $response)]);
    }

    /** Una jugada en un juego. */
    public function move(Request $request, string $course, string $item, string $question): JsonResponse
    {
        $request->validate(['turn' => ['required', 'integer', 'min:0'], 'move' => ['present', 'array']]);
        /** @var array<array-key, mixed> $move */
        $move = $request->input('move');

        return new JsonResponse(['data' => $this->courses->move($this->person->id(), $course, $item, $question, $request->integer('turn'), $move)]);
    }

    /** Una pieza colocada o tocada en una lámina: cómo quedó, si ahí se corrige al momento. */
    public function piece(Request $request, string $course, string $item, string $question): JsonResponse
    {
        $request->validate(['piece' => ['required', 'string', 'max:40'], 'to' => ['nullable', 'string', 'max:40']]);

        return new JsonResponse(['data' => $this->courses->piece($this->person->id(), $course, $item, $question, $request->string('piece')->value(), $request->string('to')->value())]);
    }

    /** Sube la voz del alumno. Después la envía como respuesta. */
    public function record(Request $request, string $course, string $item, string $question): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:15360']], ['file.*' => 'No se pudo guardar la grabación. Graba de nuevo.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return new JsonResponse(['data' => ['id' => $this->courses->record($this->person->id(), $course, $item, $question, $file)]], 201);
    }

    public function complete(string $course, string $item): JsonResponse
    {
        $this->courses->markDone($this->person->id(), $course, $item);

        return new JsonResponse(['data' => $this->courses->show($this->person->id(), $course)]);
    }
}
