<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\GradingScale;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use stdClass;

/** Las escalas de la institución. Una escala no se edita: se crea otra y la anterior se archiva, para no alterar notas ya puestas. */
final readonly class Scales
{
    public function __construct(private TenantContext $context) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        return array_values(DB::table('grade_scales')->whereNull('archived_at')->orderByDesc('is_default')->orderBy('name')->get()->map(fn (stdClass $s): array => [
            'id' => $s->id, 'name' => $s->name, 'kind' => $s->kind, 'default' => $s->is_default, 'max' => $s->max_score, 'decimals' => $s->decimals,
            'bands' => $s->bands_json === null ? [] : json_decode($s->bands_json, true, flags: JSON_THROW_ON_ERROR), 'pass' => self::build($s)->show((float) $s->pass_percent),
        ])->all());
    }

    /** La elegida, o la de la institución. Una archivada sigue sirviendo a los cursos que ya la usan. */
    public function get(?string $id): GradingScale
    {
        // Con permiso de servidor: el alumno también ve sus notas en ella
        $row = $this->context->elevate(fn (): ?stdClass => ($id === null ? null : DB::table('grade_scales')->where('id', $id)->first())
            ?? DB::table('grade_scales')->where('is_default', true)->whereNull('archived_at')->first());

        return $row === null ? GradingScale::points(20) : self::build($row);
    }

    /**
     * @param  array{name: string, kind: string, max?: int|null, decimals?: int|null, bands?: list<array{label: string, from: float|int}>|null, pass: string}  $data
     */
    public function create(array $data): void
    {
        $letters = $data['kind'] === 'LETTERS';
        try {
            $scale = $letters ? GradingScale::letters($data['bands'] ?? []) : GradingScale::points((float) ($data['max'] ?? 0), $data['decimals'] ?? 1);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages([$letters ? 'bands' : 'max' => $e->getMessage()]);
        }
        try {
            $pass = self::passOf($scale, $data['pass']);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['pass' => $e->getMessage()]);
        }
        if (DB::table('grade_scales')->whereNull('archived_at')->where('name', $data['name'])->exists()) {
            throw ValidationException::withMessages(['name' => 'Ya hay una escala con ese nombre.']);
        }

        DB::table('grade_scales')->insert(['id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'name' => $data['name'], 'kind' => $data['kind'],
            'max_score' => $letters ? null : (int) $scale->max, 'decimals' => $scale->decimals,
            'bands_json' => $letters ? json_encode($scale->bands, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE) : null, 'pass_percent' => $pass]);
    }

    public function makeDefault(string $id): void
    {
        DB::transaction(function () use ($id): void {
            abort_unless(DB::table('grade_scales')->where('id', $id)->whereNull('archived_at')->lockForUpdate()->exists(), 404);
            DB::table('grade_scales')->where('is_default', true)->update(['is_default' => false]);
            DB::table('grade_scales')->where('id', $id)->update(['is_default' => true]);
            DB::table('audit_events')->insert(['tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => 'institution.grade_scale_changed',
                'ip_address' => request()->ip(), 'subject_type' => 'grade_scale', 'subject_id' => $id, 'changes_json' => '{}']);
        });
    }

    public function archive(string $id): void
    {
        $scale = DB::table('grade_scales')->where('id', $id)->whereNull('archived_at')->first(['is_default']) ?? abort(404);
        if ($scale->is_default) {
            throw ValidationException::withMessages(['scale' => 'Es la escala de la institución. Elige otra antes de archivarla.']);
        }
        DB::table('grade_scales')->where('id', $id)->update(['archived_at' => now()]);
    }

    /** Se aprueba desde donde empieza esa letra, no desde su centro. */
    private static function passOf(GradingScale $scale, string $input): float
    {
        foreach ($scale->bands as $band) {
            if ($band['label'] === trim($input)) {
                return $band['from'];
            }
        }

        return $scale->toPercent($input);
    }

    private static function build(stdClass $s): GradingScale
    {
        /** @var list<array{label: string, from: float|int}> $bands */
        $bands = $s->bands_json === null ? [] : json_decode($s->bands_json, true, flags: JSON_THROW_ON_ERROR);

        return $s->kind === 'LETTERS' ? GradingScale::letters($bands, (float) $s->pass_percent) : GradingScale::points((float) $s->max_score, (int) $s->decimals, (float) $s->pass_percent);
    }
}
