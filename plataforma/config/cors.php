<?php

declare(strict_types=1);

// Cada aula habla solo con su propia dirección: ninguna otra página puede leer la API.
return [
    'paths' => [],
    'allowed_methods' => [],
    'allowed_origins' => [],
    'allowed_origins_patterns' => [],
    'allowed_headers' => [],
    'exposed_headers' => [],
    'max_age' => 0,
    'supports_credentials' => false,
];
