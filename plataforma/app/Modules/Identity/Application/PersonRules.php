<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Domain\Guardian;
use App\Modules\Identity\Domain\NewPerson;
use App\Modules\Identity\Domain\Role;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/** Las mismas reglas para el formulario y para cada fila de una lista. */
final class PersonRules
{
    private const array MESSAGES = [
        'first_name.*' => 'Escribe los nombres, en hasta 80 letras.',
        'last_name.*' => 'Escribe los apellidos, en hasta 80 letras.',
        'email.required' => 'Escribe el correo.',
        'email.required_without' => 'Escribe un correo o un código: con uno de los dos va a ingresar.',
        'email.*' => 'El correo no es válido.',
        'code.*' => 'El código lleva de 3 a 40 letras sin tilde, números, puntos o guiones.',
        'birth_date.required' => 'Escribe la fecha de nacimiento.',
        'birth_date.*' => 'La fecha de nacimiento no es válida. Usa día/mes/año.',
        'guardian_name.*' => 'Escribe el nombre del apoderado, en hasta 120 letras.',
        'guardian_relationship.*' => 'El parentesco es madre, padre o tutor.',
        'guardian_document.*' => 'Escribe el documento del apoderado, en hasta 20 letras o números.',
    ];

    /**
     * @param  array<string, mixed>  $data
     * @return array{array<string, string|null>, array<string, string>} datos limpios y el primer error de cada campo
     */
    public static function check(array $data, Role $role): array
    {
        $clean = [];
        foreach (['first_name', 'last_name', 'email', 'code', 'birth_date', 'guardian_name', 'guardian_relationship', 'guardian_document'] as $field) {
            $value = $data[$field] ?? null;
            $value = is_scalar($value) ? trim((string) preg_replace('/\s+/u', ' ', (string) $value)) : '';
            $clean[$field] = $value === '' ? null : $value;
        }

        $clean['email'] = $clean['email'] === null ? null : mb_strtolower($clean['email']);
        $clean['code'] = $clean['code'] === null ? null : mb_strtoupper($clean['code']);
        $clean['guardian_relationship'] = $clean['guardian_relationship'] === null ? null : mb_strtoupper($clean['guardian_relationship']);

        $student = $role === Role::Student;
        if (! $student) {
            $clean['code'] = $clean['birth_date'] = $clean['guardian_name'] = $clean['guardian_relationship'] = $clean['guardian_document'] = null;
        }

        $validator = Validator::make($clean, [
            'first_name' => ['required', 'string', 'max:80'],
            'last_name' => ['required', 'string', 'max:80'],
            'email' => [$student ? 'required_without:code' : 'required', 'nullable', 'string', 'email', 'max:254'],
            'code' => ['nullable', 'string', 'regex:/^[A-Z0-9][A-Z0-9._-]{2,39}$/D'],
            'birth_date' => [$student ? 'required' : 'nullable', 'nullable', 'date_format:Y-m-d', 'before:today', 'after:1900-01-01'],
            // Los tres datos del apoderado, o ninguno
            'guardian_name' => ['nullable', 'required_with:guardian_relationship,guardian_document', 'string', 'max:120'],
            'guardian_relationship' => ['nullable', 'required_with:guardian_name,guardian_document', Rule::in(Guardian::RELATIONSHIPS)],
            'guardian_document' => ['nullable', 'required_with:guardian_name,guardian_relationship', 'string', 'regex:/^[A-Za-z0-9-]{6,20}$/D'],
        ], self::MESSAGES);

        return [$clean, array_map(fn (array $messages): string => (string) $messages[0], $validator->errors()->toArray())];
    }

    /** @param array<string, string|null> $clean */
    public static function toPerson(array $clean): NewPerson
    {
        return new NewPerson(
            (string) $clean['first_name'], (string) $clean['last_name'], $clean['email'], $clean['code'], $clean['birth_date'],
            $clean['guardian_name'] === null ? null : new Guardian($clean['guardian_name'], (string) $clean['guardian_relationship'], (string) $clean['guardian_document']),
        );
    }
}
