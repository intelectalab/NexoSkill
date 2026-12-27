<?php

declare(strict_types=1);

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    // Servicios internos: solo se alcanzan desde la red del servidor.
    'clamav' => ['host' => env('CLAMAV_HOST', 'antivirus'), 'port' => (int) env('CLAMAV_PORT', 3310)],
    'math' => ['url' => env('MATH_URL', 'http://math:8000'), 'token' => env('MATH_TOKEN', '')],
    // Las llaves no van aquí: cada institución conecta su cuenta
    // Solo para probar contra un Moodle del propio equipo: deja salir a direcciones internas y sin https
    'outside' => ['private' => (bool) env('OUTSIDE_PRIVATE', false)],
    // Preguntas dentro del cuestionario de Moodle: no se ofrece hasta probar el plugin en un Moodle como el del cliente
    'moodle_plugin' => (bool) env('MOODLE_PLUGIN', false),
    // Entrar con Google: las crea NexoSkill en console.cloud.google.com, con la dirección <dominio>/api/v1/google/callback
    'google' => ['client_id' => (string) env('GOOGLE_CLIENT_ID', ''), 'client_secret' => (string) env('GOOGLE_CLIENT_SECRET', '')],
    // Bancos de imágenes libres. Wikimedia exige decir quién consulta: un nombre y una dirección de contacto. Sin eso no se ofrece.
    // Openverse da su llave gratis en api.openverse.org; sin ella solo se busca en Wikimedia Commons
    'free_images' => ['agent' => (string) env('FREE_IMAGES_AGENT', ''), 'openverse_id' => (string) env('OPENVERSE_CLIENT_ID', ''), 'openverse_secret' => (string) env('OPENVERSE_CLIENT_SECRET', '')],
    'culqi' => ['url' => env('CULQI_URL', 'https://api.culqi.com')],
    // A quién se le escribe cuando algo falla. Vacío: solo queda en el registro.
    'alerts' => ['email' => env('ALERTS_EMAIL', ''), 'disk_percent' => (int) env('ALERTS_DISK_PERCENT', 15)],
    // La fecha de este archivo dice cuándo terminó bien el último respaldo
    'backup' => ['mark' => env('BACKUP_MARK', '')],
    'realtime' => ['url' => env('REVERB_INTERNAL_URL', 'http://reverb:8080')],

];
