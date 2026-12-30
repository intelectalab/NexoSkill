<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Identity\Application\Contracts\AdministratorInviter;
use App\Modules\Platform\Infrastructure\ClientFollowUp;
use App\Modules\Platform\Infrastructure\ClientPlans;
use App\Modules\Platform\Infrastructure\InstitutionStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamLeads;
use App\Shared\Leads\AnswersLeads;
use App\Shared\Leads\LeadBook;
use App\Shared\Leads\LeadSide;
use App\Shared\Leads\LeadWork;
use App\Shared\Money\Country;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response as Sent;

/** Las instituciones interesadas en NexoSkill: escriben desde la portada y las atiende el equipo. */
final readonly class LeadController
{
    use AnswersLeads;

    /** Desde qué página escribió: demostración, contacto, prueba de 30 días o prueba para docentes. El de una presentación lo pone el servidor. */
    private const array ORIGINS = ['DEMO', 'CONTACT', 'TRIAL', 'TEACHER'];

    /** Desde el sitio de ventas, sin cuenta. */
    public function ask(Request $request): Response
    {
        $request->validate(['kind' => ['nullable', Rule::in(array_keys(LeadBook::KINDS))], 'origin' => ['nullable', Rule::in(self::ORIGINS)], 'phone_country' => ['nullable', Rule::in(Country::codes())]], ['kind.*' => 'Elige un tipo de institución.']);
        $request->request->remove('source');
        $origin = $request->string('origin')->value() ?: 'DEMO';
        (new LeadWork(new LeadBook(new TeamLeads)))->add([...LeadWork::read($request, fromWeb: true), 'kind' => $request->string('kind')->value() ?: null, 'origin' => $origin, ...($origin === 'TEACHER' ? ['source' => 'TEACHER'] : [])], ['country' => $request->string('phone_country')->value() ?: null]);

        return new Response(status: 204);
    }

    /** Al ganar, o al empezar su prueba, crea el aula con lo que ya se sabe e invita a quien la administrará. */
    public function client(InstitutionRequest $request, InstitutionStore $store, AdministratorInviter $inviter, ClientPlans $plans, string $lead): JsonResponse
    {
        $request->validate(['trial' => ['required', 'boolean'], 'invite' => ['required', 'boolean'], 'first_name' => ['required_if_accepted:invite', 'nullable', 'string', 'max:80'], 'last_name' => ['required_if_accepted:invite', 'nullable', 'string', 'max:80'], 'email' => ['required_if_accepted:invite', 'nullable', 'string', 'email', 'max:254']],
            ['first_name.*' => 'Escribe su nombre.', 'last_name.*' => 'Escribe su apellido.', 'email.*' => 'Escribe un correo válido.']);
        $admin = self::admin();
        // Ventas da pruebas; un aula sin plazo la crea quien administra las instituciones
        if (! $request->boolean('trial') && ! $admin->may('institutions.edit')) {
            throw ValidationException::withMessages(['trial' => 'Tu rol solo crea aulas de prueba.']);
        }
        $id = $this->side()->db()->transaction(function () use ($request, $store, $plans, $lead, $admin): string {
            if ($this->work()->locked($lead)->client_id !== null) {
                throw ValidationException::withMessages(['name' => 'Ya tiene su aula.']);
            }
            $id = $store->create([...$request->details(), 'slug' => $request->string('slug')->value()], $admin->id);
            $this->work()->becameClient($lead, $id, $request->string('name')->value(), $request->boolean('trial'));
            ClientFollowUp::fromLead($lead, $id);
            $request->boolean('trial') && $plans->startTrial($id, $admin->id);

            return $id;
        });
        // El aula ya existe: si el correo falla, se invita después desde Instituciones
        if ($request->boolean('invite')) {
            $store->recordInvitation($id, $inviter->invite($id, $request->only(['first_name', 'last_name', 'email'])), $admin->id);
        }

        return $this->show($lead);
    }

    public function textFile(TextFiles $files, string $file): Sent
    {
        return $files->openFromSite($file) ?? abort(404);
    }

    protected function side(): LeadSide
    {
        return new TeamLeads(self::admin());
    }

    private static function admin(): PlatformAdmin
    {
        $admin = Auth::guard('platform')->user();
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin;
    }
}
