<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Llevar a alguien a una herramienta externa, diciendo quién es con lo mínimo. */
final readonly class OpenTool
{
    public const string SCORE = 'https://purl.imsglobal.org/spec/lti-ags/scope/score';

    public const string LINE = 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly';

    private const int MINUTES = 5;

    public function __construct(private TenantContext $context, private CourseItems $items, private CourseProgress $progress, private CourseDirectory $courses, private StudentDirectory $people, private Signer $signer) {}

    /** @return array<string, mixed> lo que ve el alumno antes de abrirla */
    public function show(string $student, string $course, string $item): array
    {
        $open = $this->items->open($student, $course, $item, 'EXTERNAL');
        $tool = $this->tool((string) $open['content']['tool_id']);
        $mine = DB::table('lti_tool_results')->where('activity_id', $item)->where('student_id', $student)->first(['state', 'percent']);

        return ['text' => $open['content']['text'], 'policy' => $open['content']['policy'], 'closed' => $open['closed'], 'tool' => $tool->name, 'open' => $tool->status === 'ACTIVE', 'names' => $tool->sends_names,
            'state' => $mine === null ? 'NEW' : $mine->state, 'percent' => $mine === null || $mine->percent === null || $open['content']['policy'] === 'NONE' ? null : (float) $mine->percent];
    }

    /** @return string adónde va la ventana nueva */
    public function forStudent(string $student, string $course, string $item): string
    {
        $open = $this->items->open($student, $course, $item, 'EXTERNAL');
        $open['closed'] && self::refuse('ITEM_CLOSED', 'Ya cerró: no se puede abrir.');
        $tool = $this->tool((string) $open['content']['tool_id']);
        $url = $this->begin($tool, ['person' => $student, 'course' => $course, 'item' => $item, 'title' => $open['title'], 'url' => $open['content']['url'], 'scores' => $open['content']['policy'] !== 'NONE' && $tool->keys_url !== null, 'role' => 'Learner']);
        $this->context->elevate(fn () => DB::table('lti_tool_results')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'course_id' => $course, 'activity_id' => $item, 'student_id' => $student, 'tool_id' => $tool->id]));
        // Sin nota, la herramienta no avisa nada: abrirla es todo lo que se puede saber
        $open['content']['policy'] === 'NONE' && $this->progress->complete($student, $course, $item);

        return $url;
    }

    /** Quien dicta el curso entra como docente. No deja nota ni avance. */
    public function forTeacher(string $teacher, string $course, string $item): string
    {
        $this->courses->authorize($course);
        $row = DB::table('course_activities')->where('id', $item)->where('course_id', $course)->where('type', 'EXTERNAL')->first(['title', 'settings_json']) ?? abort(404);
        /** @var array{tool_id: string, url: string} $settings */
        $settings = json_decode($row->settings_json, true, flags: JSON_THROW_ON_ERROR);

        return $this->begin($this->tool($settings['tool_id']), ['person' => $teacher, 'course' => $course, 'item' => $item, 'title' => $row->title, 'url' => $settings['url'], 'scores' => false, 'role' => 'Instructor']);
    }

    /**
     * La herramienta manda de vuelta el navegador para que se confirme quién es.
     *
     * @param  array<string, string>  $asked
     * @return array{to: string, token: string}
     *
     * @throws Refused
     */
    public function answer(array $asked): array
    {
        /** @var array{tool: string, person: string, course: string, item: string, title: string, url: string, scores: bool, role: string}|null $begun */
        $begun = $asked['login_hint'] === '' ? null : Cache::pull($this->key($asked['login_hint']));
        if ($begun === null) {
            throw new Refused('Este ingreso ya se usó o venció. Cierra esta ventana y vuelve a abrirla desde tu curso.');
        }
        $tool = $this->context->elevate(fn (): ?object => DB::table('lti_tools')->where('id', $begun['tool'])->where('status', 'ACTIVE')->first()) ?? throw new Refused('La institución desactivó esta herramienta.');
        /** @var stdClass $tool */
        $target = $begun['url'] !== '' ? $begun['url'] : $tool->launch_url;
        // Solo a donde se registró: en otra dirección, el permiso caería en manos ajenas
        if ($asked['client_id'] !== $tool->id || ! in_array($asked['redirect_uri'], [$tool->launch_url, $target], true) || $asked['nonce'] === '' || $asked['response_type'] !== 'id_token' || ! in_array('openid', explode(' ', $asked['scope']), true)) {
            throw new Refused('La herramienta pidió algo distinto de lo que se registró. Avisa a quien administra la plataforma.', "tool {$tool->id} redirect ".$asked['redirect_uri']);
        }
        $claim = Launch::CLAIM;
        $who = $tool->sends_names ? ($this->context->elevate(fn (): array => $this->people->describe([$begun['person']]))[$begun['person']] ?? null) : null;
        $token = $this->signer->sign([
            'iss' => $this->signer->home(), 'aud' => $tool->id, 'azp' => $tool->id, 'sub' => $this->subject($tool->id, $begun['person']), 'nonce' => $asked['nonce'],
            ...($who === null ? [] : ['given_name' => $who['first_name'], 'family_name' => $who['last_name'], 'name' => trim("{$who['first_name']} {$who['last_name']}")]),
            "{$claim}message_type" => 'LtiResourceLinkRequest', "{$claim}version" => '1.3.0', "{$claim}deployment_id" => Tools::DEPLOYMENT, "{$claim}target_link_uri" => $target,
            "{$claim}resource_link" => ['id' => $begun['item'], 'title' => $begun['title']],
            "{$claim}roles" => ["http://purl.imsglobal.org/vocab/lis/v2/membership#{$begun['role']}"],
            "{$claim}context" => ['id' => $begun['course'], 'type' => ['http://purl.imsglobal.org/vocab/lis/v2/course#CourseOffering']],
            "{$claim}launch_presentation" => ['document_target' => 'window', 'locale' => 'es', 'return_url' => "{$this->signer->home()}/cursos/{$begun['course']}/{$begun['item']}"],
            ...($begun['scores'] ? ['https://purl.imsglobal.org/spec/lti-ags/claim/endpoint' => ['scope' => [self::SCORE, self::LINE], 'lineitem' => $this->signer->address("items/{$begun['item']}/lineitem")]] : []),
        ], 300);

        return ['to' => $asked['redirect_uri'], 'token' => $token];
    }

    /** @param array<string, mixed> $about */
    private function begin(stdClass $tool, array $about): string
    {
        $tool->status === 'ACTIVE' || self::refuse('TOOL_OFF', 'La institución desactivó esta herramienta.');
        $hint = Str::random(43);
        Cache::put($this->key($hint), ['tool' => $tool->id, ...$about], now()->addMinutes(self::MINUTES));

        return $tool->login_url.(str_contains($tool->login_url, '?') ? '&' : '?').http_build_query([
            'iss' => $this->signer->home(), 'client_id' => $tool->id, 'lti_deployment_id' => Tools::DEPLOYMENT, 'login_hint' => $hint, 'target_link_uri' => $about['url'] !== '' ? $about['url'] : $tool->launch_url,
        ]);
    }

    /** El número con que esa herramienta conoce a esa persona. */
    private function subject(string $tool, string $person): string
    {
        return $this->context->elevate(function () use ($tool, $person): string {
            $key = ['tenant_id' => $this->context->tenantId(), 'tool_id' => $tool, 'user_id' => $person];
            DB::table('lti_tool_people')->insertOrIgnore($key);

            return (string) DB::table('lti_tool_people')->where($key)->value('subject');
        });
    }

    private function tool(string $id): stdClass
    {
        /** @var stdClass */
        return $this->context->elevate(fn (): ?object => DB::table('lti_tools')->where('id', $id)->first()) ?? abort(404);
    }

    private function key(string $hint): string
    {
        return "lti:tool:{$this->context->tenantId()}:".hash('sha256', $hint);
    }

    private static function refuse(string $code, string $message): never
    {
        throw new HttpResponseException(new JsonResponse(['code' => $code, 'message' => $message], 409));
    }
}
