<!doctype html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4eef3;color:#2b0f2b;font:17px/1.5 system-ui,sans-serif">
  <div style="max-width:480px;margin:0 auto;padding:28px;background:#fff;border-radius:16px;border-top:8px solid {{ $color }}">
    <p style="margin:0 0 16px;font-weight:700">{{ $institution }}</p>
    <p style="margin:0">Hola, {{ $name }}:</p>
    <h1 style="margin:8px 0 12px;font-size:24px;line-height:1.2">{{ $title }}</h1>
    <p style="white-space:pre-line">{{ $body }}</p>
    <p style="margin:24px 0">
      <a href="{{ $url }}" style="display:inline-block;padding:14px 26px;border-radius:99px;background:#2b0f2b;color:#fff;font-weight:700;text-decoration:none">{{ $action ?? 'Verlo en la plataforma' }}</a>
    </p>
    <p style="color:#6d566c">Para dejar de recibir avisos por correo, entra a tu cuenta.</p>
  </div>
</body>
</html>
