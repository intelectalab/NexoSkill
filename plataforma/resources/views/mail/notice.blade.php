@extends('mail.frame', ['button' => $action ?? 'Verlo en la plataforma'])
@section('content')
    <p style="margin:0">Hola, {{ $name }}:</p>
    <h1 style="margin:8px 0 12px;font-size:24px;line-height:1.2">{{ $title }}</h1>
@if ($marked)
    {!! $html !!}
@else
    <p style="white-space:pre-line">{{ $body }}</p>
@endif
@endsection
@section('foot', 'Para dejar de recibir avisos por correo, entra a tu cuenta.')
