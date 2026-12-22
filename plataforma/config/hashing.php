<?php

declare(strict_types=1);

// Argon2id con los valores que recomienda OWASP. Con más costo, 300 alumnos que entran a la vez esperan 15 segundos.
// Si cambian, también cambia la clave de adorno de App\Shared\Security\Passwords.
return [
    'driver' => env('HASH_DRIVER', 'argon2id'),
    'bcrypt' => ['rounds' => 12, 'verify' => true],
    'argon' => ['memory' => 47104, 'threads' => 1, 'time' => 1, 'verify' => true],
    'rehash_on_login' => true,
];
