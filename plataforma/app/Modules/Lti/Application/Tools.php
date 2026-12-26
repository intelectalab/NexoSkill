<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las herramientas que registró la institución. */
final readonly class Tools
{
    /** Una institución, una conexión con cada herramienta. */
    public const string DEPLOYMENT = '1';

    public function __construct(private Signer $signer, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $uses = DB::table('course_activities')->where('type', 'EXTERNAL')->whereNotNull('section_id')->selectRaw("settings_json->>'tool_id' as tool, count(*) as n")->groupBy('tool')->pluck('n', 'tool');

        return array_values(DB::table('lti_tools')->orderBy('created_at')->get()->map(fn (stdClass $t): array => ['id' => $t->id, 'name' => $t->name, 'login_url' => $t->login_url, 'launch_url' => $t->launch_url, 'keys_url' => $t->keys_url ?? '',
            'sends_names' => $t->sends_names, 'open' => $t->status === 'ACTIVE', 'uses' => (int) ($uses[$t->id] ?? 0)])->all());
    }

    /**
     * Lo que se copia en la herramienta. Falta el «client_id», que es distinto en cada una.
     *
     * @return array<string, string>
     */
    public function ours(): array
    {
        return ['issuer' => $this->signer->home(), 'auth_url' => $this->signer->address('authorize'), 'token_url' => $this->signer->address('token'), 'keys_url' => $this->signer->address('keys'), 'deployment_id' => self::DEPLOYMENT];
    }

    /** @return list<array{id: string, name: string, scores: bool, names: bool}> para que el docente elija */
    public function choices(): array
    {
        return array_values(DB::table('lti_tools')->where('status', 'ACTIVE')->orderBy('name')->get(['id', 'name', 'keys_url', 'sends_names'])
            ->map(fn (stdClass $t): array => ['id' => $t->id, 'name' => $t->name, 'scores' => $t->keys_url !== null, 'names' => $t->sends_names])->all());
    }

    /** @param array{name: string, login_url: string, launch_url: string, keys_url: string|null, sends_names: bool} $data */
    public function save(?string $id, array $data, string $by): string
    {
        $problems = array_filter(['login_url' => self::problemOf($data['login_url']), 'launch_url' => self::problemOf($data['launch_url']), 'keys_url' => $data['keys_url'] === null ? null : self::problemOf($data['keys_url'])]);
        if ($problems !== []) {
            throw ValidationException::withMessages($problems);
        }
        if ($id === null) {
            $id = DB::table('lti_tools')->insertGetId([...$data, 'tenant_id' => DB::raw('app.tenant_id()'), 'created_by' => $by]);
            $this->audit->note('tool.added', 'institution', null, ['name' => $data['name']]);

            return (string) $id;
        }
        $before = DB::table('lti_tools')->where('id', $id)->first() ?? abort(404);
        DB::table('lti_tools')->where('id', $id)->update($data);
        // Desde cuándo viaja el nombre de los alumnos queda anotado aparte
        $this->audit->note($before->sends_names === $data['sends_names'] ? 'tool.changed' : ($data['sends_names'] ? 'tool.names_on' : 'tool.names_off'), 'institution', null, ['name' => $data['name']]);

        return $id;
    }

    /** No se borra: lo que ya hicieron ahí los alumnos se conserva. */
    public function open(string $id, bool $open): void
    {
        $name = DB::table('lti_tools')->where('id', $id)->value('name') ?? abort(404);
        if (DB::table('lti_tools')->where('id', $id)->where('status', $open ? 'DISABLED' : 'ACTIVE')->update(['status' => $open ? 'ACTIVE' : 'DISABLED']) === 1) {
            $this->audit->note($open ? 'tool.resumed' : 'tool.paused', 'institution', null, ['name' => $name]);
        }
    }

    /** Por qué no sirve esa dirección, o null. */
    public static function problemOf(string $url): ?string
    {
        $parts = parse_url($url);
        $secure = ($parts['scheme'] ?? '') === 'https' || (config()->boolean('services.outside.private') && ($parts['scheme'] ?? '') === 'http');

        return filter_var($url, FILTER_VALIDATE_URL) === false || ! $secure || ($parts['host'] ?? '') === '' || isset($parts['user']) || isset($parts['fragment']) ? 'Escribe la dirección completa, que empiece con https://' : null;
    }

    public static function originOf(string $url): string
    {
        return (parse_url($url, PHP_URL_SCHEME) === 'http' ? 'http://' : 'https://').Platforms::hostOf($url);
    }
}
