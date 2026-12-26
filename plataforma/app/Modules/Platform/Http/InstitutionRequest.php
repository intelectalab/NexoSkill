<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Domain\InstitutionAddress;
use App\Shared\Tenancy\Level;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class InstitutionRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        foreach (['slug', 'brand_color', 'contact_email'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => mb_strtolower($this->input($field))]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $rules = [
            'name' => ['required', 'string', 'max:150'],
            'listed' => ['required', 'boolean'],
            'own_brand' => ['required', 'boolean'],
            'brand_color' => ['required', 'string', 'regex:/^#[0-9a-f]{6}$/D'],
            'level' => ['required', Rule::enum(Level::class)],
            'contact_email' => ['nullable', 'string', 'email', 'max:254'],
            'contact_phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'],
        ];

        // La dirección no cambia después: los enlaces que ya se repartieron dejarían de abrir.
        return $this->isMethod('POST') ? [...$rules, 'slug' => [
            'required', 'string', 'regex:'.InstitutionAddress::PATTERN, Rule::notIn(InstitutionAddress::RESERVED),
            Rule::unique('pgsql_platform.tenants', 'slug'),
        ]] : $rules;
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'name.required' => 'Escribe el nombre.',
            'name.max' => 'El nombre admite hasta 150 letras.',
            'slug.required' => 'Escribe la dirección.',
            'slug.regex' => 'Usa de 3 a 63 letras sin tilde, números o guiones. No puede empezar ni terminar con guion.',
            'slug.not_in' => 'Esa dirección está reservada. Elige otra.',
            'slug.unique' => 'Esa dirección ya la usa otra institución.',
            'listed.*' => 'Elige si aparece en la portada.',
            'own_brand.*' => 'Elige si su plan trae marca propia.',
            'brand_color.*' => 'Elige un color.',
            'level.*' => 'Elige un tipo de institución.',
            'contact_email.*' => 'Escribe un correo válido.',
            'contact_phone.*' => 'Escribe un teléfono válido, de hasta 20 números.',
        ];
    }

    /** @return array{name: string, listed: bool, own_brand: bool, brand_color: string, level: string, contact_email: string|null, contact_phone: string|null} */
    public function details(): array
    {
        return [
            'name' => $this->string('name')->value(),
            'listed' => $this->boolean('listed'),
            'own_brand' => $this->boolean('own_brand'),
            'brand_color' => $this->string('brand_color')->value(),
            'level' => $this->string('level')->value(),
            'contact_email' => $this->string('contact_email')->value() ?: null,
            'contact_phone' => $this->string('contact_phone')->value() ?: null,
        ];
    }
}
