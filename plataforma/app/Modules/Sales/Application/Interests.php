<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Validation\Rule;

/** Qué quiere estudiar cada alumno, en el dato propio que la institución eligió, y qué cursos le tocan por eso. */
final readonly class Interests
{
    public function __construct(private OwnFields $own, private TenantContext $context) {}

    /**
     * Quien no eligió nada no recibe ninguna recomendación: mejor nada que una al azar.
     *
     * @param  list<array<string, mixed>>  $courses  los del catálogo
     * @return array{interest: array{name: string, choices: list<string>, mine: string|null}|null, for_you: list<string>}
     */
    public function of(string $studentId, array $courses): array
    {
        $field = $this->own->recommending('PERSON');
        if ($field === null) {
            return ['interest' => null, 'for_you' => []];
        }
        $mine = $this->context->elevate(fn (): ?string => $this->own->of('PERSON', [$studentId])[$studentId][$field['id']] ?? null);
        $wanted = array_column(array_filter($field['links'], fn (array $l): bool => $l['choice'] === $mine), 'name');

        return ['interest' => ['name' => $field['name'], 'choices' => $field['choices'], 'mine' => $mine],
            'for_you' => array_column(array_filter($courses, fn (array $c): bool => ! $c['enrolled'] && in_array($c['category'], $wanted, true)), 'id')];
    }

    /** Lo dice el propio alumno. Vacío: ya no quiere recomendaciones. */
    public function choose(string $studentId, ?string $choice): void
    {
        $field = $this->own->recommending('PERSON') ?? abort(404);
        validator(['choice' => $choice], ['choice' => ['nullable', Rule::in($field['choices'])]], ['choice.*' => 'Elige una opción de la lista.'])->validate();
        $this->context->elevate(fn () => $this->own->save('PERSON', [$studentId => [$field['id'] => $choice]]));
    }

    /** @return array{name: string, choices: list<string>}|null lo que se le pregunta a quien pide información */
    public function asked(): ?array
    {
        $field = $this->own->recommending('LEAD');

        return $field === null ? null : ['name' => $field['name'], 'choices' => $field['choices']];
    }

    /** @return array<string, string> para guardarlo con el interesado */
    public function answered(?string $choice): array
    {
        $field = $this->own->recommending('LEAD');

        return $field === null || ! in_array($choice, $field['choices'], true) ? [] : [$field['id'] => $choice];
    }
}
