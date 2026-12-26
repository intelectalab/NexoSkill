<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Courses\Application\Contracts\CourseParcels;
use App\Modules\MockExams\Application\Contracts\CourseMocks;
use App\Modules\Questions\Application\Contracts\BankParcels;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final readonly class CarryCourse implements CourseParcels
{
    /** Lo que describe al curso. Sus fechas, cupos, clave y forma de calificar son de cada institución. */
    private const array TAKEN = ['title', 'summary', 'sequential', 'level', 'drawing', 'world', 'cover', 'category', 'difficulty', 'goals', 'mode', 'hours', 'has_practice'];

    public function __construct(private TenantContext $context, private CourseDraft $draft, private CopyItems $copies, private BankParcels $banks, private CourseMocks $mocks, private Plan $plan) {}

    public function pack(string $courseId): array
    {
        $row = (array) DB::table('courses')->where('id', $courseId)->sole(self::TAKEN);

        return ['id' => $courseId, 'course' => $row, 'sections' => $this->draft->read($courseId)['sections'], 'bank' => $this->banks->pack($courseId), 'mocks' => $this->mocks->count($courseId)];
    }

    public function unpack(array $parcel, callable $newId): array
    {
        /** @var array{id: string, course: array<string, mixed>, sections: list<array<string, mixed>>, bank: array{topics: list<array<string, mixed>>, before: list<array{skill_id: string, prerequisite_skill_id: string}>, questions: list<array{question: array<string, mixed>, version: array<string, mixed>, secret: array<string, mixed>}>}, mocks: int} $parcel */
        $id = $newId($parcel['id']);
        if (DB::table('courses')->where('id', $id)->exists()) {
            return ['id' => $id, 'added' => false, 'left' => []];
        }
        if (! $this->plan->fits('COURSES')) {
            throw ValidationException::withMessages(['course' => 'No cabe en el plan de la institución: ya llegó a su límite de cursos.']);
        }
        $me = (string) $this->context->userId();
        $tenant = ['tenant_id' => $this->context->tenantId()];
        // Cada curso trae su propia copia de las preguntas, aunque dos cursos compartan alguna
        $own = fn (string $old): string => $newId("{$parcel['id']}|$old");

        DB::table('courses')->insert([...$parcel['course'], ...$tenant, 'id' => $id, 'created_by' => $me]);
        DB::table('course_teachers')->insert([...$tenant, 'course_id' => $id, 'user_id' => $me]);
        $map = $this->banks->unpack($parcel['bank'], $id, $me, $own);

        $left = $new = $after = [];
        foreach ($parcel['sections'] as $section) {
            $sectionId = $this->draft->addSection($id, $section['title']);
            $section['hidden'] && $this->draft->hideSection($sectionId, true);
            // Lo que se empaquetó antes no lo trae
            $this->draft->openAs($sectionId, $section['opens_with'] ?? null, $section['pass_percent'] ?? 60);
            foreach ($section['items'] as $item) {
                if ($item['type'] === 'SCORM') {
                    $left[] = "«{$item['title']}»: un paquete SCORM se vuelve a subir en cada institución.";

                    continue;
                }
                if ($item['type'] === 'EXTERNAL') {
                    $left[] = "«{$item['title']}»: cada institución registra sus propias herramientas externas.";

                    continue;
                }
                if (($item['graded']['has_code'] ?? false) || ($item['graded']['networks'] ?? []) !== []) {
                    $item['graded'] = [...$item['graded'], 'has_code' => false, 'networks' => []];
                    $left[] = "La clave y la red de «{$item['title']}»: se ponen otra vez en su configuración.";
                }
                try {
                    // Un elemento con problemas se queda y se dice; los demás pasan
                    $new[$item['id']] = DB::transaction(fn (): string => $this->copies->copy($item, $id, $sectionId, $map, ahead: true));
                } catch (ValidationException $e) {
                    $left[] = str_replace([' Corrígelo en el original y vuelve a intentar.', 'No se pudo copiar '], '', $e->getMessage());

                    continue;
                }
                $item['rule']['after'] === null || $after[$item['id']] = $item['rule']['after'];
            }
        }
        $waiting = [];
        foreach ($after as $item => $required) {
            isset($new[$required]) && $waiting[$new[$item]] = $new[$required];
        }
        $this->copies->conditions($waiting);
        if ($parcel['mocks'] > 0) {
            $left[] = $parcel['mocks'] === 1 ? 'Su simulacro: se arma otra vez con las preguntas, que sí pasaron.' : "Sus {$parcel['mocks']} simulacros: se arman otra vez con las preguntas, que sí pasaron.";
        }

        return ['id' => $id, 'added' => true, 'left' => $left];
    }
}
