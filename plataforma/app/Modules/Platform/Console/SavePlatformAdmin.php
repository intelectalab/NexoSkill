<?php

declare(strict_types=1);

namespace App\Modules\Platform\Console;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamStore;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

/** Nadie se registra solo en el equipo de NexoSkill: hace falta entrar al servidor. */
final class SavePlatformAdmin extends Command
{
    protected $signature = 'equipo:guardar {correo} {--nombre= : Obligatorio la primera vez}
        {--otro-telefono : Olvida la aplicación de autenticación y la vuelve a vincular al ingresar}';

    protected $description = 'Crea a una persona del equipo de NexoSkill o le cambia la contraseña';

    public function handle(TeamStore $team): int
    {
        $email = mb_strtolower(trim((string) $this->argument('correo')));
        $admin = PlatformAdmin::query()->firstOrNew(['email' => $email]);
        $name = $this->option('nombre') ?? $admin->full_name ?? '';
        $password = $this->secret('Contraseña, de 12 letras o más (no se ve al escribir)');

        $validator = Validator::make(['email' => $email, 'name' => $name, 'password' => $password], [
            'email' => ['required', 'email', 'max:254'],
            'name' => ['required', 'max:120'],
            'password' => ['required', 'string', 'min:12', 'max:255'],
        ], [
            'email.*' => 'El correo no es válido.',
            'name.*' => 'Falta el nombre: agrega --nombre="Nombre Apellido".',
            'password.*' => 'La contraseña necesita 12 letras o más.',
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        if ($password !== $this->secret('Escríbela otra vez')) {
            $this->error('Las contraseñas no coinciden.');

            return self::FAILURE;
        }

        $admin->fill(['full_name' => $name, 'password_hash' => $password]);

        if ($this->option('otro-telefono')) {
            $admin->two_factor_secret_enc = null;
        }

        $isNew = ! $admin->exists;
        $admin->save();
        // Quien entra al servidor ya puede todo; los demás se invitan desde «Equipo»
        $isNew && $team->makeOwner($admin->id);
        $this->info("Listo. {$email} ya puede ingresar en ".str_replace('{slug}', 'admin', config()->string('tenancy.institution_url')).'.');

        return self::SUCCESS;
    }
}
