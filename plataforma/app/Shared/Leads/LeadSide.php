<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Modules\Identity\Application\Contracts\OwnFields;
use Illuminate\Database\Connection;

/** De quién son los prospectos: de una institución o de NexoSkill. Lo demás del CRM es igual para los dos. */
interface LeadSide
{
    public function db(): Connection;

    /** «sales_leads» o «platform_leads»; las demás tablas empiezan con ese nombre. */
    public function table(): string;

    /** Nulo: los de NexoSkill. */
    public function tenantId(): ?string;

    /** @return array{id: string|null, name: string} quien hace el cambio; sin id si llegó desde la web */
    public function me(): array;

    /** @return array<string, string> el nombre de cada uno que puede atender */
    public function staff(): array;

    public function zone(): string;

    /** @return list<array{name: string, kind: string, chance: int}> con qué etapas empieza */
    public function firstStages(): array;

    /**
     * Le avisa a quien mencionaron en una nota o le asignaron un prospecto.
     *
     * @param  list<string>  $to
     * @param  'MENTION'|'ASSIGNED'  $why
     */
    public function tell(array $to, string $why, string $leadId, string $lead): void;

    /**
     * Los datos propios que esta parte pide a sus interesados. Null: no usa (NexoSkill), ni separa nombres de apellidos ni liga lo que interesa a un curso.
     */
    public function own(): ?OwnFields;

    /** El país de donde se entienden los teléfonos que llegan sin su prefijo. */
    public function country(): string;

    /** @return list<array{id: string, title: string, bundle: bool}> lo que se le puede ofrecer: cursos y paquetes; en NexoSkill, sus planes */
    public function products(): array;

    /** Un correo para el prospecto. La respuesta le llega a quien lo escribió. */
    public function mail(string $email, string $subject, string $body): void;

    /** Publicidad: con la marca de quien la manda, su formato y cómo darse de baja. */
    public function advertise(string $email, string $subject, string $body, string $leave): void;

    /**
     * Estas imágenes van en un correo: quien lo abre no ingresó.
     *
     * @param  list<string>  $images
     */
    public function share(array $images): void;

    /** Con qué dirección empieza el enlace para darse de baja. */
    public function home(): string;

    /** Cómo se llama la ruta de ese enlace. */
    public function leaving(): string;

    /** Deja dicho que se envió una campaña. */
    public function campaignSent(string $id, string $name, int $count): void;
}
