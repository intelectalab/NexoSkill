@extends('mail.frame', ['button' => $isInvitation ? 'Elegir mi contraseña' : 'Cambiar mi contraseña'])
@section('content')
    <h1 style="margin:0 0 12px;font-size:24px;line-height:1.2">Hola, {{ $name }}</h1>
@if ($isInvitation)
    {!! $html !!}
@else
    <p>Pediste cambiar tu contraseña. Elige una nueva con este botón.</p>
@endif
@endsection
@section('foot', $isInvitation ? 'El enlace sirve una sola vez, durante 7 días.' : 'El enlace sirve una sola vez, durante 1 hora. Si no lo pediste, ignora este correo: tu contraseña no cambia.')
