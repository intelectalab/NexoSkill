<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{ $brand->name }}</title>
</head>
<body style="margin:0;padding:24px 16px;background:#f3f4f6;color:#1f2328;font:18px/1.5 system-ui,sans-serif">
  <main style="max-width:480px;margin:8vh auto 0;padding:28px;background:#ffffff;border-radius:16px;border-top:8px solid {{ $brand->color }}">
    <p style="margin:0 0 16px;font-weight:700">{{ $brand->name }}</p>
@if ($done)
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">Listo, ya no te escribiremos</h1>
    <p style="margin:0">No recibirás más publicidad de {{ $brand->name }}.@if ($teaches) Si estudias aquí, los avisos de tus cursos siguen llegando.@endif</p>
@else
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">¿Dejar de recibir publicidad?</h1>
    <p style="margin:0 0 24px">{{ $brand->name }} no volverá a escribirte para ofrecerte @if ($teaches) cursos.@else la plataforma.@endif</p>
    <form method="post">
      <button type="submit" style="min-height:48px;padding:0 26px;border:0;border-radius:99px;background:{{ $brand->color }};color:{{ $brand->ink() }};font:inherit;font-weight:700;cursor:pointer">Sí, darme de baja</button>
    </form>
@endif
  </main>
</body>
</html>
