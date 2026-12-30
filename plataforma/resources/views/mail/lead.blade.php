@extends('mail.frame', ['url' => null])
@section('content')
    <p style="margin:0;white-space:pre-line">{{ $body }}</p>
    <p style="margin:24px 0">{{ $author }}<br>{{ $owner }}</p>
@endsection
@section('foot')
Si no quieres que te escribamos, responde este correo y lo anotamos.
@endsection
