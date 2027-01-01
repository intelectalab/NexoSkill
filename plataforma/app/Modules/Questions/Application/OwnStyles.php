<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Modules\Questions\Domain\Paint;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los estilos que arma la institución partiendo de uno del producto. Al quitar uno no se rompe nada: lo que lo usaba,
 * publicado o no, se ve con aquel del que partió.
 *
 * @phpstan-import-type Values from Paint
 */
final readonly class OwnStyles implements QuestionStyles
{
    private const int MOST = 30;

    public function __construct(private TenantContext $context, private AuditTrail $audit) {}

    /** @return list<array{id: string, name: string, base: string, paint: mixed}> los quitados van sin colores */
    public function all(): array
    {
        return array_values(DB::table('question_styles')->orderBy('created_at')->orderBy('id')->get(['id', 'name', 'base', 'paint_json', 'removed_at'])
            ->map(fn (stdClass $s): array => ['id' => $s->id, 'name' => $s->name, 'base' => $s->base, 'paint' => $s->removed_at === null ? json_decode($s->paint_json, true, flags: JSON_THROW_ON_ERROR) : null])->all());
    }

    /** @param Values $paint */
    public function save(?string $id, string $name, string $base, array $paint): string
    {
        $unread = Paint::unread($paint, $base);
        if ($unread !== []) {
            throw ValidationException::withMessages(array_combine(
                array_map(fn (string $slot): string => "paint.$slot", array_keys($unread)),
                array_map(fn (string $near): string => 'Con este color no se lee bien.'.($near === '' ? ' Elige otro.' : " El más parecido que sí se lee es $near."), $unread),
            ));
        }
        if ($id === null && DB::table('question_styles')->whereNull('removed_at')->count() >= self::MOST) {
            throw ValidationException::withMessages(['name' => 'Ya hay '.self::MOST.' estilos propios. Quita uno que no uses.']);
        }
        $row = ['name' => $name, 'paint_json' => json_encode($paint, JSON_THROW_ON_ERROR)];
        try {
            return DB::transaction(function () use ($id, $row, $name, $base): string {
                $key = $id ?? (string) Str::uuid7();
                if ($id === null) {
                    DB::table('question_styles')->insert([...$row, 'id' => $key, 'tenant_id' => $this->context->tenantId(), 'base' => $base, 'created_by' => $this->context->userId()]);
                } else {
                    abort_if(DB::table('question_styles')->where('id', $id)->where('base', $base)->whereNull('removed_at')->update($row) === 0, 404);
                }
                $this->audit->note('institution.question_style_saved', 'institution', $key, ['name' => $name]);

                return $key;
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['name' => 'Ya tienes un estilo con ese nombre.']);
        }
    }

    public function remove(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $name = DB::table('question_styles')->where('id', $id)->whereNull('removed_at')->value('name') ?? abort(404);
            DB::table('question_styles')->where('id', $id)->update(['removed_at' => now()]);
            $this->audit->note('institution.question_style_removed', 'institution', $id, ['name' => $name]);
        });
    }

    public function settle(string $style, string $field = 'style'): string
    {
        if (in_array($style, self::BUILT_IN, true)) {
            return $style;
        }
        $own = $this->find($style);
        if ($own === null) {
            throw ValidationException::withMessages([$field => 'Elige un estilo.']);
        }

        return $own->removed_at === null ? $style : $own->base;
    }

    public function base(string $style): string
    {
        return in_array($style, self::BUILT_IN, true) ? $style : $this->find($style)->base ?? 'PLAIN';
    }

    private function find(string $style): ?stdClass
    {
        return Str::isUuid($style) ? DB::table('question_styles')->where('id', $style)->first(['base', 'removed_at']) : null;
    }
}
