<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Cómo se ven los certificados de la institución. Cambiar una plantilla no toca los que ya se dieron.
 *
 * @phpstan-type Template array{name: string, title: string, body: string, color: string, hours: int|null, signer_name: string|null, signer_role: string|null, layout_json?: string|null}
 */
final readonly class Templates
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private AuditTrail $audit, private Layouts $layouts) {}

    /**
     * @param  string|null  $courseId  las de ese curso primero, y después las de la institución. Null: solo estas
     * @return list<array<string, mixed>> «courses»: los que la entregan; «own»: es solo de ese curso
     */
    public function all(?string $courseId = null): array
    {
        $this->standard();
        $uses = DB::table('certificate_settings')->where('is_enabled', true)->get(['course_id', 'template_id']);
        /** @var list<string> $ids */
        $ids = $uses->pluck('course_id')->all();
        $titles = $this->courses->titles($ids);
        $rows = DB::table('certificate_templates')->where(fn (Builder $q) => $q->whereNull('course_id')->when($courseId !== null, fn (Builder $o) => $o->orWhere('course_id', $courseId)))->orderByRaw('course_id is null')->orderBy('created_at')->orderBy('id')->get(['course_id', 'id', 'name', 'title', 'body', 'color', 'hours', 'signer_name', 'signer_role', 'layout_json']);

        return array_values($rows->map(fn (stdClass $t): array => [...array_diff_key((array) $t, ['layout_json' => 0, 'course_id' => 0]), 'own' => $t->course_id !== null, 'layout' => $this->layouts->shown($t->layout_json),
            'courses' => array_values(array_filter($uses->where('template_id', $t->id)->map(fn (stdClass $u): string => $titles[$u->course_id] ?? '')->sort()->all()))])->all());
    }

    /**
     * @param  Template  $template
     * @param  array<array-key, mixed>|null|false  $layout  la hoja libre; null: el diseño de siempre; false: no se toca
     */
    public function save(?string $id, array $template, array|null|false $layout = false, ?string $courseId = null): string
    {
        // La principal existe siempre antes que cualquier otra
        $this->standard();
        try {
            return DB::transaction(function () use ($id, $template, $layout, $courseId): string {
                $layout === false || $template['layout_json'] = $this->layouts->clean($layout);
                if ($id === null) {
                    $id = (string) Str::uuid();
                    DB::table('certificate_templates')->insert([...$template, 'id' => $id, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId]);
                } else {
                    abort_if(DB::table('certificate_templates')->where('id', $id)->where('course_id', $courseId)->update($template) === 0, 404);
                }
                $this->audit->note('certificate.template_saved', 'certificate_template', $id, ['name' => $template['name']]);

                return $id;
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['name' => 'Ya hay una plantilla con ese nombre.']);
        }
    }

    public function remove(string $id, ?string $courseId = null): void
    {
        DB::transaction(function () use ($id, $courseId): void {
            $name = DB::table('certificate_templates')->where('id', $id)->where('course_id', $courseId)->lockForUpdate()->value('name') ?? abort(404);
            if ($id === $this->standard() || DB::table('certificate_settings')->where('template_id', $id)->where('is_enabled', true)->exists()) {
                throw new HttpResponseException(new JsonResponse(['code' => 'IN_USE', 'message' => 'No se puede quitar: es la principal o hay cursos que la entregan.'], 409));
            }
            DB::table('certificate_settings')->where('template_id', $id)->update(['template_id' => null]);
            DB::table('certificate_templates')->where('id', $id)->delete();
            $this->audit->note('certificate.template_deleted', 'certificate_template', $id, ['name' => $name]);
        });
    }

    /** La primera de la institución. Si todavía no tiene ninguna, se crea con su color. */
    public function standard(): string
    {
        return $this->context->elevate(function (): string {
            $first = fn (): ?string => DB::table('certificate_templates')->whereNull('course_id')->orderBy('created_at')->orderBy('id')->value('id');
            if (($id = $first()) !== null) {
                return $id;
            }
            // Dos a la vez no crean dos: el nombre no se repite
            DB::table('certificate_templates')->insertOrIgnore([
                'tenant_id' => $this->context->tenantId(), 'name' => 'Certificado del curso', 'title' => 'Certificado', 'body' => 'por completar satisfactoriamente el curso',
                'color' => mb_strtolower((string) DB::table('tenant_settings')->value('brand_color')),
            ]);

            return (string) $first();
        });
    }

    /** De la institución o de ese curso. */
    public function exists(string $id, string $courseId): bool
    {
        return DB::table('certificate_templates')->where('id', $id)->where(fn (Builder $q) => $q->whereNull('course_id')->orWhere('course_id', $courseId))->exists();
    }
}
