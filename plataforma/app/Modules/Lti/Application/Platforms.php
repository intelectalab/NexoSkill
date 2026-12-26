<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Security\OutsideWeb;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Throwable;

/** Los Moodle conectados. La conexión se hace pegando allá un enlace que sirve una vez. */
final readonly class Platforms
{
    public const int LINK_HOURS = 24;

    public const string SCORE = 'https://purl.imsglobal.org/spec/lti-ags/scope/score';

    private const string TOOL = 'https://purl.imsglobal.org/spec/lti-tool-configuration';

    private const string CLOSED = 'Este enlace ya se usó o venció. Copia uno nuevo en NexoSkill y vuelve a pegarlo en Moodle.';

    public function __construct(private TenantContext $context, private Signer $signer, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        return array_values(DB::table('lti_platforms as p')->orderBy('p.created_at')->get(['p.*',
            DB::raw('(select count(*) from lti_links l where l.platform_id = p.id) as links')])
            ->map(fn (stdClass $p): array => ['id' => $p->id, 'name' => $p->name, 'address' => $p->issuer, 'open' => $p->status === 'ACTIVE', 'activities' => (int) $p->links, 'last_used_at' => $p->last_used_at, 'created_at' => $p->created_at])->all());
    }

    /** El enlace que se pega en Moodle. El anterior deja de servir. */
    public function invite(string $by): string
    {
        $token = Str::random(48);
        $this->context->elevate(fn () => DB::transaction(function () use ($token, $by): void {
            DB::table('lti_registrations')->whereNull('used_at')->delete();
            DB::table('lti_registrations')->insert(['tenant_id' => $this->context->tenantId(), 'token_hash' => self::hash($token), 'expires_at' => now()->addHours(self::LINK_HOURS), 'created_by' => $by]);
        }));

        return $this->signer->address("register?token=$token");
    }

    /**
     * Moodle abrió el enlace: las dos partes se cuentan sus direcciones.
     *
     * @return string la dirección de ese Moodle, para avisarle que ya puede cerrar la ventana
     *
     * @throws Refused
     */
    public function register(string $token, string $configurationUrl, string $permission): string
    {
        // Se gasta antes de salir a internet: dos a la vez no lo usan los dos
        $by = $this->context->elevate(fn (): mixed => DB::selectOne('update lti_registrations set used_at = now() where token_hash = ? and used_at is null and expires_at > now() returning created_by', [self::hash($token)]));
        if (! is_object($by) || ! isset($by->created_by)) {
            throw new Refused(self::CLOSED);
        }
        try {
            $platform = $this->agree($configurationUrl, $permission);
        } catch (Throwable $e) {
            // Falló el otro lado: el enlace sigue sirviendo para intentarlo otra vez
            $this->context->elevate(fn () => DB::table('lti_registrations')->where('token_hash', self::hash($token))->update(['used_at' => null]));
            throw $e instanceof Refused ? $e : new Refused('No pudimos hablar con tu Moodle. Vuelve a intentarlo en unos minutos.', $e->getMessage());
        }
        $this->context->elevate(function () use ($platform, $by): void {
            DB::table('lti_platforms')->upsert([...$platform, 'tenant_id' => $this->context->tenantId(), 'created_by' => $by->created_by, 'status' => 'ACTIVE'], ['tenant_id', 'issuer', 'client_id'], ['deployment_id', 'auth_url', 'token_url', 'jwks_url', 'status']);
            $this->audit->note('moodle.connected', 'institution', null, ['name' => $platform['name'], 'address' => $platform['issuer']]);
        });

        return $platform['issuer'];
    }

    /** Se corta sin borrar: quienes entraron por ahí y sus notas se conservan, y se puede volver a abrir. */
    public function open(string $id, bool $open): void
    {
        $name = DB::table('lti_platforms')->where('id', $id)->value('name') ?? abort(404);
        if (DB::table('lti_platforms')->where('id', $id)->where('status', $open ? 'DISABLED' : 'ACTIVE')->update(['status' => $open ? 'ACTIVE' : 'DISABLED']) === 1) {
            $this->audit->note($open ? 'moodle.resumed' : 'moodle.paused', 'institution', null, ['name' => $name]);
        }
    }

    public function rename(string $id, string $name): void
    {
        if (DB::table('lti_platforms')->where('id', $id)->update(['name' => $name]) === 0) {
            throw ValidationException::withMessages(['name' => 'Ese Moodle ya no está conectado.']);
        }
    }

    /** @return array{name: string, issuer: string, client_id: string, deployment_id: string|null, auth_url: string, token_url: string, jwks_url: string} */
    private function agree(string $configurationUrl, string $permission): array
    {
        $theirs = OutsideWeb::to($configurationUrl)->get($configurationUrl)->throw()->json();
        $host = self::hostOf($configurationUrl);
        $given = fn (string $key): string => is_array($theirs) && is_string($theirs[$key] ?? null) && strlen($theirs[$key]) <= 1000 ? $theirs[$key] : '';
        // Quien contesta es dueño de lo que dice ser: todo queda en su misma dirección
        foreach (['issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri', 'registration_endpoint'] as $key) {
            if ($host === '' || self::hostOf($given($key)) !== $host) {
                throw new Refused('Tu Moodle respondió algo que no esperábamos. Revisa que sea la versión 5.2 o una más nueva.', "$key: {$given($key)}");
            }
        }
        $mine = OutsideWeb::to($given('registration_endpoint'))->when($permission !== '', fn ($http) => $http->withToken($permission))->post($given('registration_endpoint'), $this->about())->throw()->json();
        $client = is_array($mine) && is_string($mine['client_id'] ?? null) ? $mine['client_id'] : throw new Refused('Tu Moodle no aceptó la conexión. Vuelve a intentarlo.');
        $deployment = is_array($mine[self::TOOL] ?? null) ? $mine[self::TOOL]['deployment_id'] ?? null : null;

        return ['name' => $host, 'issuer' => $given('issuer'), 'client_id' => $client, 'deployment_id' => is_scalar($deployment) ? (string) $deployment : null,
            'auth_url' => $given('authorization_endpoint'), 'token_url' => $given('token_endpoint'), 'jwks_url' => $given('jwks_uri')];
    }

    /**
     * Lo que se le cuenta a Moodle. No se pide el nombre ni el correo de nadie: solo poner notas.
     *
     * @return array<string, mixed>
     */
    private function about(): array
    {
        $name = (string) DB::table('tenants')->value('name');
        $launch = $this->signer->address('launch');

        return [
            'application_type' => 'web', 'response_types' => ['id_token'], 'grant_types' => ['implicit', 'client_credentials'],
            'initiate_login_uri' => $this->signer->address('login'), 'redirect_uris' => [$launch], 'client_name' => "NexoSkill · $name",
            'jwks_uri' => $this->signer->address('keys'), 'token_endpoint_auth_method' => 'private_key_jwt', 'scope' => self::SCORE,
            self::TOOL => [
                'domain' => (string) parse_url($launch, PHP_URL_HOST), 'description' => "Exámenes y tareas de $name. La nota vuelve sola a Moodle.", 'target_link_uri' => $launch, 'claims' => ['iss', 'sub'],
                'messages' => [['type' => 'LtiDeepLinkingRequest', 'target_link_uri' => $launch, 'label' => 'Elegir una actividad']],
            ],
        ];
    }

    public static function hostOf(string $url): string
    {
        $parts = parse_url($url);

        return is_array($parts) && isset($parts['host']) ? strtolower($parts['host']).(isset($parts['port']) ? ":{$parts['port']}" : '') : '';
    }

    private static function hash(string $token): string
    {
        return hash('sha256', "lti-registration|$token");
    }
}
