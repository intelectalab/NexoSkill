<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\OwnFields;
use App\Shared\Tenancy\TenantContext;
use DateTimeImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class KeepOwnFields implements OwnFields
{
    public const int MOST = 20;

    public function __construct(private TenantContext $context, private AuditTrail $audit) {}

    public function all(string $about): array
    {
        $links = DB::table('own_choice_categories')->orderBy('choice')->get(['field_id', 'choice', 'category_id'])->groupBy('field_id');

        return array_values(DB::table('own_fields')->where('about', $about)->orderBy('position')->orderBy('name')->get()->map(fn (stdClass $f): array => [
            'id' => $f->id, 'name' => $f->name, 'kind' => $f->kind, 'choices' => $f->choices_json === null ? [] : json_decode($f->choices_json, true, flags: JSON_THROW_ON_ERROR),
            'required' => $f->required, 'seen' => $f->seen_by_owner, 'recommends' => $f->recommends,
            'links' => array_values(($links->get($f->id) ?? collect())->map(fn (stdClass $l): array => ['choice' => $l->choice, 'category' => $l->category_id])->all()),
        ])->all());
    }

    /**
     * Guarda la lista entera: lo que ya no viene se elimina, con lo que tenía escrito.
     *
     * @param  array<string, mixed>  $data
     */
    public function define(string $about, array $data): void
    {
        $clean = validator($data, [
            'fields' => ['present', 'array', 'max:'.self::MOST], 'fields.*.id' => ['nullable', 'uuid'], 'fields.*.name' => ['required', 'string', 'max:60', 'distinct:ignore_case'],
            'fields.*.kind' => ['required', Rule::in(['TEXT', 'NUMBER', 'DATE', 'CHOICE'])], 'fields.*.required' => ['boolean'], 'fields.*.seen' => ['boolean'],
            'fields.*.choices' => ['nullable', 'array', 'max:60'], 'fields.*.choices.*' => ['required', 'string', 'max:80'],
            'fields.*.recommends' => ['boolean'], 'fields.*.links' => ['nullable', 'array', 'max:600'], 'fields.*.links.*.choice' => ['required', 'string', 'max:80'], 'fields.*.links.*.category' => ['required', 'uuid'],
        ], ['fields.max' => 'Admite hasta '.self::MOST.' datos.', 'fields.*.name.distinct' => 'Ya hay un dato con ese nombre.', 'fields.*.name.*' => 'Escribe cómo se llama, en hasta 60 letras.',
            'fields.*.kind.*' => 'Elige qué se escribe ahí.', 'fields.*.choices.*' => 'Escribe opciones de hasta 80 letras, y no más de 60.'])->validate();

        if (count(array_filter(array_column($clean['fields'], 'recommends'))) > 1) {
            throw ValidationException::withMessages(['fields' => 'Solo un dato puede servir para recomendar cursos.']);
        }

        DB::transaction(function () use ($about, $clean): void {
            $categories = DB::table('course_categories')->pluck('id')->all();
            /** @var array<string, string> $before */
            $before = DB::table('own_fields')->where('about', $about)->lockForUpdate()->pluck('kind', 'id')->all();
            $kept = array_values(array_filter(array_column($clean['fields'], 'id')));
            DB::table('own_fields')->where('about', $about)->whereNotIn('id', $kept)->delete();
            // Dos que intercambian su nombre chocarían a mitad de camino
            DB::table('own_fields')->where('about', $about)->update(['name' => DB::raw('id::text'), 'recommends' => false]);
            foreach (array_values($clean['fields']) as $i => $f) {
                $choices = $f['kind'] === 'CHOICE' ? array_values(array_unique($f['choices'] ?? [])) : null;
                if ($choices === []) {
                    throw ValidationException::withMessages(["fields.$i.choices" => 'Escribe al menos una opción.']);
                }
                $row = ['name' => trim($f['name']), 'kind' => $f['kind'], 'choices_json' => $choices === null ? null : json_encode($choices, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                    'required' => (bool) ($f['required'] ?? false), 'seen_by_owner' => $about === 'PERSON' && ($f['seen'] ?? false), 'position' => $i, 'recommends' => $choices !== null && ($f['recommends'] ?? false)];
                $id = $f['id'] ?? null;
                if ($id !== null && isset($before[$id])) {
                    if ($before[$id] !== $f['kind'] && $f['kind'] !== 'TEXT' && DB::table('own_values')->where('field_id', $id)->exists()) {
                        throw ValidationException::withMessages(["fields.$i.kind" => 'Ya hay datos escritos. Solo se puede pasar a «Texto».']);
                    }
                    DB::table('own_fields')->where('id', $id)->update($row);
                } else {
                    $id = (string) Str::uuid7();
                    DB::table('own_fields')->insert([...$row, 'id' => $id, 'tenant_id' => $this->context->tenantId(), 'about' => $about]);
                }
                DB::table('own_choice_categories')->where('field_id', $id)->delete();
                // Una opción o una categoría que ya no está no recomienda nada
                $links = $row['recommends'] ? array_filter($f['links'] ?? [], fn (array $l): bool => in_array($l['choice'], $choices ?? [], true) && in_array($l['category'], $categories, true)) : [];
                DB::table('own_choice_categories')->insertOrIgnore(array_values(array_map(fn (array $l): array => ['tenant_id' => $this->context->tenantId(), 'field_id' => $id, 'choice' => $l['choice'], 'category_id' => $l['category']], $links)));
            }
            $this->audit->note('institution.own_fields', 'institution', (string) $this->context->tenantId(), ['names' => implode(', ', array_column($clean['fields'], 'name'))]);
        });
    }

    public function check(string $about, mixed $sent, bool $creating): array
    {
        $sent = is_array($sent) ? $sent : [];
        $clean = $errors = [];
        foreach ($this->all($about) as $f) {
            if (! $creating && ! array_key_exists($f['id'], $sent)) {
                continue;
            }
            $raw = $sent[$f['id']] ?? null;
            $value = is_scalar($raw) ? trim((string) preg_replace('/\s+/u', ' ', (string) $raw)) : '';
            $problem = match (true) {
                $value === '' => $f['required'] ? "Escribe «{$f['name']}»." : null,
                mb_strlen($value) > 300 => "«{$f['name']}» admite hasta 300 letras.",
                $f['kind'] === 'NUMBER' && ! is_numeric($value = str_replace(',', '.', $value)) => "«{$f['name']}» es un número.",
                $f['kind'] === 'DATE' && ($value = self::date($value)) === null => "«{$f['name']}» es una fecha: día/mes/año.",
                $f['kind'] === 'CHOICE' && ($value = self::choice($value, $f['choices'])) === null => "«{$f['name']}»: elige una de sus opciones: ".implode(', ', array_slice($f['choices'], 0, 8)).'.',
                default => null,
            };
            $problem === null ? $clean[$f['id']] = $value === '' ? null : $value : $errors["own.{$f['id']}"] = $problem;
        }

        return [$clean, $errors];
    }

    public function save(string $about, array $values): void
    {
        $column = $about === 'PERSON' ? 'user_id' : 'lead_id';
        $tenant = $this->context->tenantId();
        $rows = [];
        foreach ($values as $owner => $fields) {
            if ($fields !== []) {
                DB::table('own_values')->where($column, $owner)->whereIn('field_id', array_keys($fields))->delete();
            }
            foreach ($fields as $field => $value) {
                $value === null || $rows[] = ['tenant_id' => $tenant, 'field_id' => $field, $column => $owner, 'value' => $value];
            }
        }
        foreach (array_chunk($rows, 500) as $chunk) {
            DB::table('own_values')->insert($chunk);
        }
    }

    public function of(string $about, array $ids): array
    {
        $column = $about === 'PERSON' ? 'user_id' : 'lead_id';
        $found = [];
        foreach (array_chunk($ids, 1000) as $chunk) {
            foreach (DB::table('own_values')->whereIn($column, $chunk)->get([$column, 'field_id', 'value']) as $row) {
                $found[$row->$column][$row->field_id] = $row->value;
            }
        }

        return $found;
    }

    public function having(array $wanted): ?array
    {
        $wanted = array_filter($wanted, fn (mixed $value, int|string $id): bool => is_string($value) && trim($value) !== '' && Str::isUuid($id), ARRAY_FILTER_USE_BOTH);
        $ids = null;
        foreach ($wanted as $field => $value) {
            /** @var list<string> $found */
            $found = DB::table('own_values')->where('field_id', $field)->whereNotNull('user_id')->whereLike('value', '%'.addcslashes(trim((string) $value), '%_\\').'%')->pluck('user_id')->all();
            $ids = $ids === null ? $found : array_values(array_intersect($ids, $found));
        }

        return $ids;
    }

    public function recommending(string $about): ?array
    {
        $field = array_values(array_filter($this->all($about), fn (array $f): bool => $f['recommends']))[0] ?? null;
        if ($field === null) {
            return null;
        }
        $categories = DB::table('course_categories')->get(['id', 'name', 'parent_id']);
        $links = [];
        foreach ($field['links'] as $link) {
            // Una categoría recomienda también los cursos de las que tiene dentro
            foreach ($categories->filter(fn (stdClass $k): bool => in_array($link['category'], [$k->id, $k->parent_id], true)) as $k) {
                $links[] = [...$link, 'name' => (string) $k->name];
            }
        }

        return ['id' => $field['id'], 'name' => $field['name'], 'choices' => $field['choices'], 'links' => $links];
    }

    public function mine(): array
    {
        return array_values(DB::table('own_values as v')->join('own_fields as f', 'f.id', '=', 'v.field_id')->where('v.user_id', $this->context->userId())->where('f.seen_by_owner', true)
            ->orderBy('f.position')->get(['f.name', 'v.value', 'f.kind'])->map(fn (stdClass $v): array => ['name' => $v->name, 'value' => $v->value, 'kind' => $v->kind])->all());
    }

    private static function date(string $text): ?string
    {
        foreach (['Y-m-d', 'd/m/Y', 'd-m-Y'] as $format) {
            $date = DateTimeImmutable::createFromFormat("!$format", $text);
            if ($date !== false && $date->format($format) === $text) {
                return $date->format('Y-m-d');
            }
        }

        return null;
    }

    /** @param list<string> $choices */
    private static function choice(string $text, array $choices): ?string
    {
        foreach ($choices as $choice) {
            if (mb_strtolower($choice) === mb_strtolower($text)) {
                return $choice;
            }
        }

        return null;
    }
}
