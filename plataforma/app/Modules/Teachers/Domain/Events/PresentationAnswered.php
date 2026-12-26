<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Domain\Events;

/** Alguien de la institución leyó la presentación de un docente y pidió que NexoSkill le escriba. */
final readonly class PresentationAnswered
{
    /** @param 'DEMO'|'TRIAL' $wants */
    public function __construct(
        public string $presentationId, public string $tenantId, public string $teacherId, public string $teacher, public string $institution, public string $wants,
        public string $name, public string $email, public ?string $phone, public ?string $message,
    ) {}
}
