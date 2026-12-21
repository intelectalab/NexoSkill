<!doctype html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4eef3;color:#2b0f2b;font:17px/1.5 system-ui,sans-serif">
  <div style="max-width:480px;margin:0 auto;padding:28px;background:#fff;border-radius:16px;border-top:8px solid {{ $color }}">
    <p style="margin:0 0 16px;font-weight:700">{{ $institution }}</p>
    <h1 style="margin:0 0 12px;font-size:24px;line-height:1.2">Hola, {{ $name }}</h1>
    @if ($isInvitation)
      <p>Ya tienes una cuenta. Elige tu contraseña para empezar.</p>
    @else
      <p>Pediste cambiar tu contraseña. Elige una nueva con este botón.</p>
    @endif
    <p style="margin:24px 0">
      <a href="{{ $url }}" style="display:inline-block;padding:14px 26px;border-radius:99px;background:#2b0f2b;color:#fff;font-weight:700;text-decoration:none">{{ $isInvitation ? 'Elegir mi contraseña' : 'Cambiar mi contraseña' }}</a>
    </p>
    <p style="color:#6d566c">{{ $isInvitation ? 'El enlace sirve una sola vez, durante 7 días.' : 'El enlace sirve una sola vez, durante 1 hora. Si no lo pediste, ignora este correo: tu contraseña no cambia.' }}</p>
  </div>
</body>
</html>
