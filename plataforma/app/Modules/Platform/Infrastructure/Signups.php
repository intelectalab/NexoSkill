<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Identity\Application\Contracts\AccountOpener;
use App\Modules\Platform\Application\SignupLetter;
use App\Modules\Platform\Domain\InstitutionAddress;
use App\Shared\Leads\LeadBook;
use App\Shared\Leads\LeadWork;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Quien se registra por su cuenta: un docente o una institución que quiere probar. El aula se crea recién al confirmar el correo. */
final readonly class Signups
{
    public const int HOURS = 24;

    /** El tipo de institución como lo guarda el CRM. */
    private const array LEAD_KINDS = ['KINDER' => 'kinder', 'PRIMARY' => 'school', 'SCHOOL' => 'school', 'HIGHER' => 'higher', 'ACADEMY' => 'academy', 'CENTER' => 'center', 'COMPANY' => 'company'];

    public function __construct(private InstitutionStore $institutions, private ClientPlans $plans, private AccountOpener $accounts) {}

    /**
     * Manda el enlace. A quien ya tiene su cuenta de docente le dice por dónde entrar.
     *
     * @param  'INSTITUTION'|'TEACHER'  $kind
     * @param  array<string, string|null>  $data
     */
    public function ask(string $kind, string $email, array $data, string $terms): void
    {
        $slug = $kind === 'TEACHER' ? $this->teacherAddress($email) : null;
        if ($slug !== null) {
            Mail::to($email)->send(new SignupLetter('Ya tienes tu cuenta', "Hola, {$data['first_name']}. Este correo ya tiene una cuenta de docente en NexoSkill.\n\nEntra con tu contraseña. Si la olvidaste, ahí mismo puedes pedir otra.", self::address($slug), 'Entrar a mi aula'));

            return;
        }
        $token = Str::random(48);
        $this->db()->table('signup_requests')->insert([
            'kind' => $kind, 'email' => $email, 'data_json' => json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'token_hash' => self::hash($token), 'terms_version' => $terms, 'expires_at' => now()->addHours(self::HOURS),
        ]);
        // Tras el «#»: el navegador no lo manda al servidor, así que no queda en ningún registro
        Mail::to($email)->send(new SignupLetter('Confirma tu correo y elige tu contraseña', "Hola, {$data['first_name']}. Falta un paso para abrir ".($kind === 'TEACHER' ? 'tu cuenta de docente' : "el aula de {$data['name']}").".\n\nEl enlace sirve por ".self::HOURS.' horas. Si no fuiste tú, no hagas nada: sin confirmar no se crea ninguna cuenta.', rtrim(config()->string('app.url'), '/')."/crear-cuenta#$token", 'Elegir mi contraseña'));
    }

    /** El pedido de ese enlace, si todavía sirve. */
    public function find(string $token): ?stdClass
    {
        /** @var stdClass|null */
        return $this->db()->table('signup_requests')->where('token_hash', self::hash($token))->where('expires_at', '>', now())->first();
    }

    /**
     * Crea el aula con su primera persona. Abrirlo dos veces no crea dos.
     *
     * @return string|null la dirección para entrar; nulo si ese enlace ya se usó
     */
    public function confirm(string $token, string $password, ?string $slug): ?string
    {
        $request = $this->find($token);
        if ($request === null) {
            return null;
        }
        /** @var array{first_name: string, last_name: string, name?: string, slug?: string, level: string} $data */
        $data = json_decode($request->data_json, true, flags: JSON_THROW_ON_ERROR);
        $teacher = $request->kind === 'TEACHER';
        $person = ['first_name' => $data['first_name'], 'last_name' => $data['last_name'], 'email' => (string) $request->email];
        $role = $teacher ? 'TEACHER' : 'COORDINATOR';
        $this->accounts->check($person, $role, $password);

        $created = $this->db()->transaction(function () use ($request, $data, $teacher, $slug): ?array {
            // Dos pestañas, o dos pedidos del mismo correo a la vez: pasa una sola
            $this->db()->select('select pg_advisory_xact_lock(hashtextextended(?, 0))', ["signup|$request->email"]);
            $fresh = $this->db()->table('signup_requests')->where('id', $request->id)->lockForUpdate()->value('tenant_id');
            if (is_string($fresh) && $this->isEmpty($fresh)) {
                // La vez anterior se cortó antes de crear a su persona: se termina en la misma aula
                $aula = $this->db()->table('tenants')->where('id', $fresh)->sole(['slug', 'name']);

                return [$fresh, $aula->slug, $aula->name];
            }
            if ($fresh !== null || ($teacher && $this->teacherAddress((string) $request->email) !== null)) {
                return null;
            }
            $address = $teacher ? $this->freeAddress("{$data['first_name']} {$data['last_name']}") : ($slug ?? $data['slug'] ?? '');
            if ($this->taken($address)) {
                throw ValidationException::withMessages(['slug' => 'Mientras confirmabas, otra institución tomó esa dirección. Elige otra.']);
            }
            $name = $teacher ? mb_substr("Aula de {$data['first_name']} {$data['last_name']}", 0, 150) : (string) ($data['name'] ?? '');
            $id = $this->institutions->create(['name' => $name, 'slug' => $address, 'listed' => false, 'own_brand' => ! $teacher, 'brand_color' => '#b0124a', 'level' => $data['level'], 'contact_email' => $teacher ? null : (string) $request->email, 'contact_phone' => null], null, $request->kind);
            $teacher && $this->db()->table('tenant_settings')->where('tenant_id', $id)->update(['setup_at' => now()]);
            $this->plans->startTrial($id, null, $request->kind);
            $this->db()->table('signup_requests')->where('id', $request->id)->update(['tenant_id' => $id]);

            return [$id, $address, $name];
        });
        if ($created === null) {
            return null;
        }
        [$id, $address, $name] = $created;
        $entry = $this->accounts->open($id, $person, $role, $password);
        $teacher || $this->tellTeam($id, $name, $person, $data['level'], array_filter($data, fn (string $field): bool => str_starts_with($field, 'utm_'), ARRAY_FILTER_USE_KEY));

        return self::address($address)."/entrar#$entry";
    }

    /** Se creó el aula y todavía nadie puede entrar a ella. */
    public function isEmpty(string $tenantId): bool
    {
        return $this->db()->table('users')->where('tenant_id', $tenantId)->doesntExist();
    }

    public function taken(string $slug): bool
    {
        return in_array($slug, InstitutionAddress::RESERVED, true) || $this->db()->table('tenants')->where('slug', $slug)->exists();
    }

    /** La dirección de la cuenta personal de ese correo. Los invitados no tienen correo: es la de su docente. */
    public function teacherAddress(string $email): ?string
    {
        $slug = $this->db()->table('tenants as t')->join('users as u', 'u.tenant_id', '=', 't.id')->where('t.kind', 'TEACHER')->where('u.email', $email)->value('t.slug');

        return is_string($slug) ? $slug : null;
    }

    private function freeAddress(string $name): string
    {
        $base = trim(mb_substr(Str::slug($name), 0, 50), '-');
        $base = preg_match(InstitutionAddress::PATTERN, $base) === 1 ? $base : 'docente';
        for ($n = 1, $slug = $base; $this->taken($slug); $slug = "$base-$n") {
            $n++;
        }

        return $slug;
    }

    /**
     * Llega al CRM ya como prueba en curso.
     *
     * @param  array{first_name: string, last_name: string, email: string}  $person
     * @param  array<string, string>  $utm  de qué anuncio llegó
     */
    private function tellTeam(string $id, string $name, array $person, string $level, array $utm): void
    {
        $work = new LeadWork(new LeadBook(new TeamLeads));
        $this->db()->transaction(function () use ($work, $id, $name, $person, $level, $utm): void {
            $lead = $work->add([...$utm, 'name' => $person['first_name'], 'email' => $person['email'], 'interest' => $name, 'source' => 'WEB', 'origin' => 'TRIAL', 'kind' => self::LEAD_KINDS[$level] ?? null, 'consented_at' => null], ['last_name' => $person['last_name']]);
            $work->becameClient($lead, $id, $name, true);
        });
    }

    public static function address(string $slug): string
    {
        return str_replace('{slug}', $slug, config()->string('tenancy.institution_url'));
    }

    private static function hash(string $token): string
    {
        return hash('sha256', "signup|$token");
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
