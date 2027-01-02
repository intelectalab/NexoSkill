<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Files\Domain\Events\ServerFull;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Cuánto cabe: primero manda el espacio del plan. Después, el techo del servidor: todas las instituciones comparten el disco
 * y ninguna puede llenarlo sola. Lo que entregan los alumnos no cuenta en el plan; el techo sí lo cuenta, pero solo detiene al personal.
 */
final readonly class UploadQuota
{
    /** Lo que siempre queda libre en el disco, para que la base y los respaldos sigan andando. */
    private const int SPARE = 200 * 1048576;

    public function __construct(private TenantContext $context, private Plan $plan) {}

    /** Para lo que se copia desde otra cuenta: cuenta el espacio de la institución, no lo que una persona sube en un día. */
    public function room(int $bytes): void
    {
        if (! $this->inPlan($bytes)) {
            throw ValidationException::withMessages(['file' => 'Sus archivos no caben en el espacio de la institución.']);
        }
        $this->onServer($bytes, 'file', staff: true);
    }

    public function check(int $bytes, string $field = 'file'): void
    {
        // A un alumno no se le rechaza una entrega porque su institución llenó su plan o el techo del servidor
        $staff = in_array($this->context->role(), ['TEACHER', 'COORDINATOR'], true);
        if ($staff && ! $this->inPlan($bytes)) {
            throw ValidationException::withMessages([$field => $this->plan->full('STORAGE_MB')]);
        }
        $this->onServer($bytes, $field, $staff);

        $me = $this->context->userId();
        $mine = $me === null ? 0 : (int) $this->context->elevate(fn (): mixed => DB::table('files')->where('uploaded_by', $me)->where('scan_status', '<>', 'INFECTED')->where('created_at', '>', now()->subDay())->sum('size_bytes'));
        $limit = $this->context->role() === 'STUDENT' ? config()->integer('filesystems.quota.student_day_mb') : config()->integer('filesystems.quota.staff_day_mb');
        if ($mine + $bytes > $limit * 1048576) {
            throw ValidationException::withMessages([$field => 'Hoy ya subiste mucho. Vuelve a intentar mañana.']);
        }
    }

    /** Sin guardar el lugar: la base vuelve a contar al agregar el archivo. Así quien sube uno grande no hace esperar a los demás. */
    private function inPlan(int $bytes): bool
    {
        $left = $this->plan->left('STORAGE_MB');

        return $left === null || (int) ceil($bytes / 1048576) <= $left;
    }

    /** La última barrera. La institución no puede hacer nada con esto: el aviso es para quien atiende el servidor. */
    private function onServer(int $bytes, string $field, bool $staff): void
    {
        $gb = config()->integer('filesystems.quota.institution_gb');
        $used = (int) $this->context->elevate(fn (): mixed => DB::table('files')->where('scan_status', '<>', 'INFECTED')->sum('size_bytes'));
        $full = $used + $bytes > $gb * 1024 ** 3;
        $noDisk = self::diskFull($bytes);
        if (! $full && ! $noDisk) {
            return;
        }
        event(new ServerFull((string) $this->context->tenantId(), $noDisk ? null : $gb));
        if (! $staff && ! $noDisk) {
            return;
        }

        throw ValidationException::withMessages([$field => 'Por ahora el servidor no puede guardar más archivos. Ya le avisamos a quien lo atiende: prueba más tarde.']);
    }

    private static function diskFull(int $bytes): bool
    {
        $disk = 'filesystems.disks.'.config()->string('filesystems.files_disk');
        $root = config("$disk.root");
        if (config("$disk.driver") !== 'local' || ! is_string($root) || ! is_dir($root)) {
            return false;
        }
        $free = disk_free_space($root);

        return $free !== false && $free < $bytes + self::SPARE;
    }
}
