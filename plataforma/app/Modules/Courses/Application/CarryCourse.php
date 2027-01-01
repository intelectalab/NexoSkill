<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Certificates\Application\Contracts\CertificateParcels;
use App\Modules\Courses\Application\Contracts\CourseParcels;
use App\Modules\MockExams\Application\Contracts\CourseMocks;
use App\Modules\Questions\Application\Contracts\BankParcels;
use App\Modules\Questions\Application\Contracts\QuestionStyles;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final readonly class CarryCourse implements CourseParcels
{
    /** Lo que describe al curso. Sus fechas, cupos, clave y forma de calificar son de cada institución. */
    private const array TAKEN = ['title', 'summary', 'sequential', 'level', 'drawing', 'world', 'cover', 'category', 'difficulty', 'goals', 'mode', 'hours', 'has_practice'];

    public function __construct(private TenantContext $context, private CourseDraft $draft, private CopyItems $copies, private BankParcels $banks, private CourseMocks $mocks, private CertificateParcels $certificates, private Plan $plan, private Categories $categories, private QuestionStyles $styles) {}

    public function pack(string $courseId): array
    {
        $row = (array) DB::table('courses')->where('id', $courseId)->sole(self::TAKEN);

        return ['id' => $courseId, 'course' => $row, 'sections' => array_map($this->plainStyles(...), $this->draft->read($courseId)['sections']), 'bank' => $this->banks->pack($courseId), 'mocks' => $this->mocks->count($courseId), 'certificates' => $this->certificates->pack($courseId)];
    }

    /**
     * Un estilo propio es de esta institución: en la otra se ve con aquel del que partió.
     *
     * @param  array<string, mixed>  $section
     * @return array<string, mixed>
     */
    private function plainStyles(array $section): array
    {
        $section['items'] = array_map(function (array $item): array {
            isset($item['style']) && $item['style'] = $this->styles->base($item['style']);
            isset($item['graded']['style']) && $item['graded']['style'] = $this->styles->base($item['graded']['style']);

            return $item;
        }, $section['items']);

        return $section;
    }

    public function unpack(array $parcel, callable $newId): array
    {
        /** @var array{id: string, course: array<string, mixed>, sections: list<array<string, mixed>>, bank: array{topics: list<array<string, mixed>>, before: list<array{skill_id: string, prerequisite_skill_id: string}>, questions: list<array{question: array<string, mixed>, version: array<string, mixed>, secret: array<string, mixed>}>}, mocks: int, certificates: array{settings: list<array<string, mixed>>, templates: list<array<string, mixed>>}} $parcel */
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

        $category = $parcel['course']['category'] ?? null;
        $alike = is_string($category) ? $this->categories->alike($category) : [];
        DB::table('courses')->insert([...$parcel['course'], ...$tenant, 'id' => $id, 'created_by' => $me]);
        DB::table('course_teachers')->insert([...$tenant, 'course_id' => $id, 'user_id' => $me]);
        $map = $this->banks->unpack($parcel['bank'], $id, $me, $own);

        // Antes que los elementos: el que muestra un certificado se enlaza al de aquí
        ['certificates' => $certificates, 'left' => $left] = $this->certificates->unpack($parcel['certificates'], $id, $newId);
        if ($alike !== []) {
            $left[] = "Su categoría «{$category}» se creó. ".Categories::told($alike).' Si son la misma, únelas en «Cursos», «Categorías».';
        }
        $new = $after = $sets = $whole = [];
        foreach ($parcel['sections'] as $section) {
            $sectionId = $this->draft->addSection($id, $section['title']);
            $section['hidden'] && $this->draft->hideSection($sectionId, true);
            // Lo que se empaquetó antes no lo trae
            $this->draft->openAs($sectionId, $section['opens_with'] ?? null, $section['pass_percent'] ?? 60);
            $whole[$sectionId] = $section['conditions'] ?? null;
            if (in_array('GROUP', array_column($section['conditions']['list'] ?? [], 'kind'), true)) {
                $left[] = "El módulo «{$section['title']}» era para una sección de allá: queda oculto hasta que elijas para quién es.";
            }
            foreach ($section['items'] as $item) {
                if ($item['type'] === 'SCORM') {
                    $left[] = "«{$item['title']}»: un paquete SCORM se vuelve a subir en cada institución.";

                    continue;
                }
                if ($item['type'] === 'EXTERNAL') {
                    $left[] = "«{$item['title']}»: cada institución registra sus propias herramientas externas.";

                    continue;
                }
                $item['certificate_id'] = $certificates[$item['certificate_id'] ?? ''] ?? null;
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
                $sets[$new[$item['id']]] = $item['rule']['conditions'] ?? null;
                if (in_array('GROUP', array_column($item['rule']['conditions']['list'] ?? [], 'kind'), true)) {
                    $left[] = "«{$item['title']}» era para una sección de allá: queda oculto hasta que elijas para quién es.";
                }
                $item['rule']['after'] === null || $after[$item['id']] = $item['rule']['after'];
            }
        }
        $waiting = [];
        foreach ($after as $item => $required) {
            isset($new[$required]) && $waiting[$new[$item]] = $new[$required];
        }
        $this->copies->conditions($waiting);
        $of = fn (string $old): ?string => $new[$old] ?? null;
        $this->copies->access($id, $sets, $of);
        foreach ($whole as $copy => $set) {
            $this->copies->sectionAccess($id, $copy, $set, $of);
        }
        if ($parcel['mocks'] > 0) {
            $left[] = $parcel['mocks'] === 1 ? 'Su simulacro: se arma otra vez con las preguntas, que sí pasaron.' : "Sus {$parcel['mocks']} simulacros: se arman otra vez con las preguntas, que sí pasaron.";
        }

        return ['id' => $id, 'added' => true, 'left' => $left];
    }
}
