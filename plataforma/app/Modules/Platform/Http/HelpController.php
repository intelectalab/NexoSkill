<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Las preguntas de «Ayuda» que ve cada quien en su institución. */
final class HelpController
{
    private const array ROLES = ['STUDENT', 'TEACHER', 'PARENT', 'COORDINATOR'];

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->query()->orderBy('position')->orderBy('title')->limit(500)->selectRaw('id, to_jsonb(roles) as roles, position, title, body, is_published, updated_at')->get()
            ->map(fn (\stdClass $a): array => [...(array) $a, 'roles' => json_decode((string) $a->roles, true)])->all()]);
    }

    public function save(Request $request, ?string $article = null): JsonResponse
    {
        $request->validate([
            'title' => ['required', 'string', 'max:160'], 'body' => ['required', 'string', 'max:4000'], 'position' => ['required', 'integer', 'between:0,999'], 'is_published' => ['required', 'boolean'],
            'roles' => ['required', 'array', 'list', 'min:1'], 'roles.*' => ['distinct', Rule::in(self::ROLES)],
        ], ['title.*' => 'Escribe la pregunta, en hasta 160 letras.', 'body.*' => 'Escribe la respuesta, en hasta 4000 letras.', 'position.*' => 'Escribe un número del 0 al 999.', 'roles.*' => 'Elige quién la ve.']);
        $values = ['title' => $request->string('title')->squish()->value(), 'body' => $request->string('body')->trim()->value(), 'position' => $request->integer('position'), 'is_published' => $request->boolean('is_published'),
            'roles' => '{'.implode(',', $request->array('roles')).'}', 'updated_by' => PlatformAdminId::of($request), 'updated_at' => now()];
        $article === null ? $this->query()->insert([...$values, 'id' => (string) Str::uuid7()]) : ($this->query()->where('id', $article)->update($values) === 1 || abort(404));

        return $this->index();
    }

    public function destroy(string $article): JsonResponse
    {
        $this->query()->where('id', $article)->delete();

        return $this->index();
    }

    private function query(): Builder
    {
        return DB::connection('pgsql_platform')->table('platform_help');
    }
}
