<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\KeepOwnFields;
use App\Modules\Identity\Application\People;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Qué datos pide cada institución a sus personas y a sus interesados. */
final readonly class OwnFieldController
{
    private const array ABOUT = ['people' => 'PERSON', 'leads' => 'LEAD'];

    public function __construct(private KeepOwnFields $fields, private People $people, private AuditTrail $audit, private CourseCategories $categories) {}

    public function index(string $about): JsonResponse
    {
        return new JsonResponse(['data' => $this->fields->all(self::ABOUT[$about]), 'asks_birth_date' => $this->people->asksBirthDate(), 'categories' => array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['name']], $this->categories->all())]);
    }

    /** Lo que la propia persona ve en su perfil. */
    public function mine(): JsonResponse
    {
        return new JsonResponse(['data' => $this->fields->mine()]);
    }

    public function save(Request $request, string $about): JsonResponse
    {
        $this->fields->define(self::ABOUT[$about], $request->all());

        return $this->index($about);
    }

    /** Donde no se exige la fecha de nacimiento, quien no la tiene cuenta como mayor. */
    public function rules(Request $request): JsonResponse
    {
        $request->validate(['asks_birth_date' => ['required', 'boolean']]);
        $asks = $request->boolean('asks_birth_date');
        DB::table('tenant_settings')->update(['asks_birth_date' => $asks]);
        $this->audit->note('institution.birth_date', 'institution', (string) DB::table('tenants')->value('id'), ['asks' => $asks ? 'sí' : 'no']);

        return $this->index('people');
    }
}
