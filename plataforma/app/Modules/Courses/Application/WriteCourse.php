<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\AuthoredCourses;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Crea un curso con sus secciones, y le agrega elementos por encargo de otro módulo. */
final readonly class WriteCourse implements AuthoredCourses
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDraft $draft, private CourseSetup $setup) {}

    /** @param array<string, mixed> $about */
    public function create(array $about, array $sections): array
    {
        $data = $this->setup->read($about, isNew: true);
        $this->setup->checkWays(null, $data);
        $this->setup->checkShortName(null, $data['short_name'] ?? null);
        // Con qué forma de entrar nace lo decide la institución
        $data += DB::table('tenant_settings')->value('enroll_self_first') ? ['self_enroll' => true] : [];
        $id = (string) Str::uuid7();

        return DB::transaction(function () use ($id, $data, $sections): array {
            $tenant = $this->context->tenantId();
            DB::table('courses')->insert([...$data, 'id' => $id, 'tenant_id' => $tenant, 'created_by' => $this->person->id()]);
            // Quien lo crea lo dicta, salvo que sea el administrador: él elige a los docentes después
            if (! $this->person->isAdministrator()) {
                DB::table('course_teachers')->insert(['tenant_id' => $tenant, 'course_id' => $id, 'user_id' => $this->person->id()]);
            }

            return ['id' => $id, 'sections' => array_map(fn (string $title): string => $this->draft->addSection($id, $title), $sections)];
        });
    }

    public function addPage(string $courseId, string $sectionId, string $title, string $text): string
    {
        return DB::transaction(function () use ($courseId, $sectionId, $title, $text): string {
            $id = $this->draft->saveItem($courseId, null, ['type' => ItemType::Page->value, 'section_id' => $sectionId, 'title' => $title, 'text' => $text]);
            $this->draft->placeItem($id, $sectionId, 0);

            return $id;
        });
    }

    public function addPractice(string $courseId, string $sectionId, string $title, array $questionIds): string
    {
        return DB::transaction(fn (): string => $this->draft->saveItem($courseId, null, ['type' => ItemType::Activity->value, 'section_id' => $sectionId, 'title' => $title, 'question_ids' => $questionIds]));
    }
}
