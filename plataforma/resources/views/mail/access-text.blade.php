Hola, {!! $name !!}

{!! $isInvitation ? "Ya tienes una cuenta en $institution. Elige tu contraseña aquí:" : "Pediste cambiar tu contraseña en $institution. Elige una nueva aquí:" !!}
{!! $url !!}

{!! $isInvitation ? 'El enlace sirve una sola vez, durante 7 días.' : 'El enlace sirve una sola vez, durante 1 hora. Si no lo pediste, ignora este correo.' !!}
