@extends('mail.frame', ['url' => null])
@section('content')
    {!! $html !!}
@endsection
@section('foot')
Te escribimos porque aceptaste recibir información de {{ $brand->name }}. <a href="{{ $leave }}" style="color:#59636e">Darme de baja</a>
@endsection
