Hola, {!! $sheet['name'] !!}

@if ($sheet['answer'] === null)
Recibimos tu reclamación {!! $sheet['code'] !!}. La respuesta llega a este correo a más tardar el {!! $due !!}.
@else
Respuesta a tu reclamación {!! $sheet['code'] !!}

{!! $sheet['answer'] !!}
@endif

Lo que registraste
{!! $kind !!} por: {!! $sheet['service'] !!}@if ($sheet['amount'] !== null) ({!! $currency->write($sheet['amount']) !!})@endif


{!! $sheet['detail'] !!}

Lo que pides: {!! $sheet['request'] !!}

{!! $owner !!}
Si no presentaste esta reclamación, ignora este correo.
