<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\WebBody;
use App\Modules\Tenancy\Application\Contracts\Look;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** «Mis diseños» y «Mis secciones»: lo que la institución guardó con un nombre. Usarlo no cambia lo guardado, ni al revés. */
final readonly class WebDesigns
{
    private const int MOST = 60;

    public function __construct(private TenantContext $context, private StudentDirectory $people) {}

    /** @return list<array{id: string, kind: string, name: string, body: array<string, mixed>}> */
    public function all(): array
    {
        return array_values(DB::table('web_designs')->orderBy('kind')->orderByRaw('lower(name)')->get()->map(fn (stdClass $d): array => ['id' => (string) $d->id, 'kind' => (string) $d->kind, 'name' => (string) $d->name, 'body' => self::body((string) $d->kind, (array) json_decode((string) $d->body_json, true))])->all());
    }

    /**
     * @param  'PAGE'|'SECTION'|'STYLE'  $kind
     * @param  array<string, mixed>  $body  ya comprobado
     */
    public function keep(string $kind, string $name, array $body): void
    {
        DB::transaction(function () use ($kind, $name, $body): void {
            // De a uno: dos a la vez no pasan del máximo
            DB::table('tenant_settings')->lockForUpdate()->value('tenant_id');
            $values = ['name' => $name, 'body_json' => json_encode($body, JSON_THROW_ON_ERROR), 'author' => $this->author()];
            if (DB::table('web_designs')->where('kind', $kind)->whereRaw('lower(name) = lower(?)', [$name])->update($values) > 0) {
                return;
            }
            if (DB::table('web_designs')->where('kind', $kind)->count() >= self::MOST) {
                throw ValidationException::withMessages(['name' => 'Ya guardaste '.self::MOST.'. Quita alguno para guardar otro.']);
            }
            DB::table('web_designs')->insert(['tenant_id' => $this->context->tenantId(), 'kind' => $kind, ...$values]);
        });
    }

    public function drop(string $id): void
    {
        abort_if(DB::table('web_designs')->where('id', $id)->delete() === 0, 404);
    }

    /** @return list<array<string, mixed>> los estilos que el equipo de NexoSkill dejó listos para todas */
    public function shared(): array
    {
        return array_map(fn (stdClass $s): array => ['id' => $s->id, 'name' => $s->name, 'brand_color' => $s->brand_color, 'style' => $s->style, 'look' => Look::of($s->look_json)], array_values(DB::select('select * from app.shared_styles()')));
    }

    /**
     * Lo guardado hace meses puede no traer lo que se agregó después: se completa al leerlo.
     *
     * @param  array<mixed>  $saved
     * @return array<string, mixed>
     */
    private static function body(string $kind, array $saved): array
    {
        return match ($kind) {
            'PAGE' => ['sections' => WebBody::whole($saved)['sections']],
            'SECTION' => ['section' => WebBody::whole(['sections' => [$saved['section'] ?? []]])['sections'][0] ?? null],
            default => ['brand_color' => $saved['brand_color'] ?? null, 'style' => $saved['style'] ?? null, 'look' => Look::of(isset($saved['look']) ? json_encode($saved['look'], JSON_THROW_ON_ERROR) : null)],
        };
    }

    private function author(): ?string
    {
        $id = (string) $this->context->userId();
        $who = $this->context->elevate(fn (): ?array => $this->people->describe([$id])[$id] ?? null);

        return $who === null ? null : mb_substr("{$who['first_name']} {$who['last_name']}", 0, 160);
    }
}
