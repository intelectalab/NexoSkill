<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width">
</head>
<body style="margin:0;padding:24px 12px;background:#f3f4f6;color:#1f2328;font:17px/1.5 'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:480px;margin:0 auto;padding:28px;background:#ffffff;border-radius:16px;border-top:8px solid {{ $brand->color }}">
@if ($brand->logo !== null)
    <img src="{{ $brand->logo }}" alt="{{ $brand->name }}" height="56" style="display:block;height:56px;width:auto;max-width:220px;margin:0 0 20px;border:0">
@else
    <p style="margin:0 0 20px;font-weight:700">{{ $brand->name }}</p>
@endif
@yield('content')
@if (($url ?? null) !== null)
    <p style="margin:24px 0">
      <a href="{{ $url }}" style="display:inline-block;padding:14px 26px;border-radius:99px;background:{{ $brand->color }};color:{{ $brand->ink() }};font-weight:700;text-decoration:none">{{ $button }}</a>
    </p>
@endif
    <p style="margin:0;font-size:14px;color:#59636e">@yield('foot')</p>
  </div>
</body>
</html>
