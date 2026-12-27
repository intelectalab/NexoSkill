<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los Moodle que tienen instalado nuestro plugin. Cada uno firma lo que pide con su clave,
 * y con ella misma firma el permiso corto con que el navegador del alumno ve una pregunta.
 */
final readonly class PluginSites
{
    /** Cuánto puede tardar en llegar un pedido firmado. */
    private const int MINUTES = 5;

    public function __construct(private TenantContext $context, private AuditTrail $audit) {}

    /** @return list<array{id: string, address: string, open: bool, moodle: string|null, plugin: string|null, last_used_at: string|null}> */
    public function all(): array
    {
        return $this->context->elevate(fn (): array => array_values(DB::table('qtype_sites')->orderBy('created_at')->get()->map(fn (stdClass $s): array => [
            'id' => $s->id, 'address' => $s->origin, 'open' => $s->status === 'ACTIVE', 'moodle' => $s->moodle_version, 'plugin' => $s->plugin_version, 'last_used_at' => $s->last_used_at,
        ])->all()));
    }

    /** La clave se ve una sola vez. Pedir otra para el mismo Moodle deja sin efecto la anterior; lo ya respondido se conserva. */
    public function key(string $url, string $by): string
    {
        $problem = Tools::problemOf($url);
        if ($problem !== null) {
            throw ValidationException::withMessages(['address' => $problem]);
        }
        $origin = Tools::originOf($url);
        [$id, $secret] = [Str::lower(Str::random(16)), Str::random(48)];
        $this->context->elevate(fn () => DB::table('qtype_sites')->upsert(
            [['id' => (string) Str::uuid7(), 'tenant_id' => $this->context->tenantId(), 'origin' => $origin, 'key_id' => $id, 'secret_enc' => Crypt::encryptString($secret), 'status' => 'ACTIVE', 'created_by' => $by]],
            ['tenant_id', 'origin'], ['key_id', 'secret_enc', 'status'],
        ));
        $this->audit->note('plugin.key', 'institution', null, ['name' => $origin]);

        return "$id.$secret";
    }

    public function open(string $id, bool $open): void
    {
        $origin = $this->context->elevate(function () use ($id, $open): ?string {
            $origin = DB::table('qtype_sites')->where('id', $id)->value('origin') ?? abort(404);

            return DB::table('qtype_sites')->where('id', $id)->where('status', $open ? 'DISABLED' : 'ACTIVE')->update(['status' => $open ? 'ACTIVE' : 'DISABLED']) === 1 ? $origin : null;
        });
        $origin !== null && $this->audit->note($open ? 'plugin.resumed' : 'plugin.paused', 'institution', null, ['name' => $origin]);
    }

    /** Quién firma este pedido. Uno viejo, repetido o cambiado en el camino no pasa. */
    public function signedBy(Request $request): stdClass
    {
        [$key, $time, $nonce, $sign] = array_map(fn (string $name): string => (string) $request->header("X-Nexo-$name"), ['Key', 'Time', 'Nonce', 'Signature']);
        $site = $this->active($key);
        $path = Str::after('/'.$request->path(), '/api/v1/');
        $said = implode("\n", [$request->method(), $path, $time, $nonce, hash('sha256', $request->getContent())]);
        if ($site === null || ! hash_equals(hash_hmac('sha256', $said, $site->secret), $sign)) {
            self::refuse('La clave no corresponde a esta institución, o se cortó la conexión.', 401);
        }
        if (! ctype_digit($time) || abs(time() - (int) $time) > self::MINUTES * 60) {
            self::refuse('La hora del servidor de Moodle está mal. Revísala y vuelve a intentar.', 401);
        }
        if (preg_match('/^[0-9a-f]{32}$/', $nonce) !== 1 || ! Cache::add("qtype:nonce:$site->id:$nonce", true, self::MINUTES * 120)) {
            self::refuse('Este pedido ya se atendió.', 401);
        }
        if ($site->last_used_at === null || now()->subMinute()->gt($site->last_used_at)) {
            $this->context->elevate(fn () => DB::table('qtype_sites')->where('id', $site->id)->update(['last_used_at' => now()]));
        }

        return $site;
    }

    /**
     * El permiso con que se ve una pregunta: «datos.firma». Lo firma Moodle sin pedirnos nada, así su página nunca nos espera.
     *
     * @return array{site: stdClass, question: string, ref: string, review: bool, solution: bool}
     */
    public function pass(string $token): array
    {
        [$data, $sign] = [...explode('.', $token), ''];
        /** @var mixed $said */
        $said = json_decode((string) base64_decode(strtr($data, '-_', '+/'), true), true);
        $site = is_array($said) && is_string($said['k'] ?? null) ? $this->active($said['k']) : null;
        if ($site === null || ! hash_equals(hash_hmac('sha256', $data, $site->secret), $sign)
            || ! is_int($said['e'] ?? null) || ! is_string($said['q'] ?? null) || ! Str::isUuid($said['q']) || ! is_string($said['r'] ?? null) || preg_match('/^[0-9a-f]{40}$/', $said['r']) !== 1) {
            self::refuse('No se puede mostrar esta pregunta. Avisa a tu docente.', 403);
        }
        if ($said['e'] < time() || $said['e'] > time() + self::MINUTES * 120) {
            self::refuse('Pasó mucho tiempo. Vuelve a cargar la página de Moodle: tu respuesta guardada sigue ahí.', 410);
        }

        return ['site' => $site, 'question' => $said['q'], 'ref' => $said['r'], 'review' => ($said['m'] ?? '') === 'review', 'solution' => ($said['s'] ?? 0) === 1];
    }

    /** El único sitio que puede mostrar el marco. */
    public function originOf(string $key): ?string
    {
        return $this->active($key)?->origin;
    }

    /** @param array{moodle: string, plugin: string} $versions */
    public function met(string $id, array $versions): void
    {
        $this->context->elevate(fn () => DB::table('qtype_sites')->where('id', $id)->update(['moodle_version' => $versions['moodle'], 'plugin_version' => $versions['plugin']]));
    }

    public static function refuse(string $message, int $status): never
    {
        throw new HttpResponseException(new JsonResponse(['message' => $message, 'code' => 'REFUSED'], $status, ['Cache-Control' => 'no-store']));
    }

    private function active(string $key): ?stdClass
    {
        $site = preg_match('/^[a-z0-9]{16}$/', $key) !== 1 ? null
            : $this->context->elevate(fn (): ?stdClass => DB::table('qtype_sites')->where('key_id', $key)->where('status', 'ACTIVE')->first(['id', 'origin', 'secret_enc', 'last_used_at']));
        if ($site !== null) {
            $site->secret = Crypt::decryptString($site->secret_enc);
        }

        return $site;
    }
}
