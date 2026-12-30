<!doctype html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f4eef3;color:#2b0f2b;font:17px/1.5 system-ui,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:28px;background:#fff;border-radius:16px;border-top:8px solid {{ $color }}">
    <p style="margin:0 0 16px;font-weight:700">{{ $owner }}</p>
    <p style="margin:0">Hola, {{ $sheet['name'] }}:</p>
@if ($sheet['answer'] === null)
    <h1 style="margin:8px 0 12px;font-size:24px;line-height:1.2">Recibimos tu reclamación {{ $sheet['code'] }}</h1>
    <p>La respuesta llega a este correo a más tardar el {{ $due }}.</p>
@else
    <h1 style="margin:8px 0 12px;font-size:24px;line-height:1.2">Respuesta a tu reclamación {{ $sheet['code'] }}</h1>
    <p style="white-space:pre-line">{{ $sheet['answer'] }}</p>
@endif
    <h2 style="margin:24px 0 8px;font-size:18px">Lo que registraste</h2>
    <p style="margin:0">{{ $kind }} por: {{ $sheet['service'] }}@if ($sheet['amount'] !== null) ({{ $currency->write($sheet['amount']) }})@endif</p>
    <p style="white-space:pre-line">{{ $sheet['detail'] }}</p>
    <p style="white-space:pre-line"><b>Lo que pides:</b> {{ $sheet['request'] }}</p>
    <p style="color:#6d566c">Si no presentaste esta reclamación, ignora este correo.</p>
  </div>
</body>
</html>
