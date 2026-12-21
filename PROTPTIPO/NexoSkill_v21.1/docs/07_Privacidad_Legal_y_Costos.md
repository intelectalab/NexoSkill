# NexoSkill · Privacidad, Requisitos Legales y Costos

> Resumen técnico para programar con cuidado. No es asesoría legal ni tributaria: un abogado y un contador deben validarlo antes de publicar.

## 1. Datos personales
Norma: Ley 29733 y su reglamento, D.S. 016-2024-JUS, vigente desde el 30 de marzo de 2025 [1][2].

| Regla | Qué implica en NexoSkill |
|---|---|
| **Servicios para menores de 14:** se necesita el consentimiento de padres o tutores (art. 25.3) | Cuenta en `PENDING` hasta registrar la autorización |
| **De 14 a 17:** pueden consentir en servicios digitales (art. 25.2) | Texto de privacidad corto y en lenguaje sencillo. Un adulto paga |
| El responsable hace esfuerzos razonables por verificar quién consiente (art. 25.4) | Enlace al correo del apoderado, o autorización que la institución recaba y declara |
| No se piden al menor datos que revelen información de su grupo familiar sin consentimiento (art. 23.1) | No hay campos sobre ingresos ni ocupación de los padres |
| **Incidentes:** aviso a la Autoridad y a los afectados en 48 horas (art. 34) | Manual de incidentes y contacto responsable, en P22 |
| **Envío de datos al extranjero** (arts. 18 a 21) | Nube, IA y CRM fuera del Perú: informarlo, contrato con garantías y registro |
| **Oficial de Datos Personales** para grandes volúmenes o datos sensibles (art. 37) | Evaluar si corresponde. Para microempresas el plazo publicado es noviembre de 2028; para pequeñas, noviembre de 2027 [1] |

**Roles:** la institución suele ser responsable de los datos de sus alumnos y NexoSkill, encargado; se firma un contrato de encargo. También en las academias: el estudiante contrata con la academia, que es la responsable y emite su comprobante. Si algún día NexoSkill vende directo con su propia academia, ahí sí es responsable.

**Finalidades separadas:** `TERMS`, `PRIVACY`, `MINOR_PROCESSING`, `AI_PROCESSING`, `PHOTO_UPLOAD`, `WHATSAPP`, `MARKETING`, `CROSS_BORDER`. Ninguna casilla viene marcada y rechazar `MARKETING` no limita el servicio.

### Conservación (propuesta, por validar)
| Dato | Plazo |
|---|---|
| Foto de cuaderno | 30 días |
| Conversación con la IA | 12 meses |
| Apuntes propios | Hasta que el alumno los borre o 12 meses sin uso |
| Notas y certificados | Según contrato con la institución |
| Comprobantes | El plazo tributario que indique el contador |
| Cuenta B2C sin actividad | Aviso a los 24 meses y anonimización |

La baja **anonimiza**: reemplaza nombre, correo y fecha de nacimiento, y borra apuntes, fotos y chats. Conserva comprobantes y resultados sin identificar.

## 2. WhatsApp: por qué se cobra aparte
Meta cobra cada mensaje según el país del destinatario [3]. Para Perú, la tarifa de utilidad publicada es de alrededor de **S/ 0.0998 por mensaje** desde octubre de 2026 [4]. Confirmarla en la tabla oficial al contratar; si Meta clasifica el resumen como marketing, cuesta más del doble.

| Plan | Apoderados | Mensajes al mes (1 por semana) | Costo aprox. | Parte del precio |
|---|:-:|:-:|:-:|:-:|
| Inicial (S/ 290) | 150 | 650 | S/ 65 | 22% |
| Profesional (S/ 590) | 400 | 1,732 | S/ 173 | 29% |
| Business (S/ 1,190) | 1,000 | 4,330 | S/ 432 | 36% |

No incluye la tarifa de ConexionPro360. Por eso el resumen semanal sale de una bolsa contratada, con tope, y con correo como alternativa sin costo por mensaje.

## 3. Cobros

**Mensualidades a alumnos:** las cobra cada institución con su pasarela; NexoSkill no toca ese dinero. En jardines y colegios la base impide cortar el acceso por deuda. Confirma con tu abogado las reglas peruanas sobre pensiones y qué avisos se pueden enviar. El detalle, en `docs/24` §5.
- Las suscripciones de Culqi asocian una tarjeta guardada a un plan [5]. En Perú ya existen comercios con Yape recurrente [6]; falta que Culqi confirme si lo habilita en tu cuenta.
- Cada venta descuenta la comisión de la pasarela y su IGV. En el plan de S/ 15 un cargo fijo por transacción pesaría mucho: conviene negociar la tarifa y ofrecer pago semestral o anual.
- Precio final con IGV visible antes de pagar. Cancelar debe ser tan fácil como contratar.
- Libro de Reclamaciones virtual visible, y términos con las condiciones de reembolso.

## 4. Costo de la IA
> Crear con IA lo paga la institución con créditos: `docs/26`. Vencimiento y devolución deben estar en los términos, con lenguaje claro y antes de comprar.

No se fija aquí un precio por consulta porque depende del modelo elegido. Antes de abrir el registro:
1. Medir 200 consultas reales por función y calcular el costo promedio y el p95.
2. Comprobar que `cuota × costo p95` no supere el 25% del ingreso neto del plan.
3. Ajustar cuotas en `learner_plans` y `plan_entitlements` sin tocar código.
4. Definir un tope diario global que pause la IA y avise.

Costos por pregunta creada, proveedores y prueba de elección: `docs/13`.

## 5. Contenido
- Las preguntas creadas con IA las revisa una persona, que queda registrada. Informa a la institución qué funciones usan IA.
- Un banco importado de Moodle pertenece a la institución. No se reutiliza para otros clientes ni para el catálogo sin autorización escrita.
- La bitácora de examen (salidas de ventana) es un dato personal del alumno: se informa antes de empezar, la ve su docente y se borra según el plazo pactado. Propuesta: 12 meses.
- El modo infantil tiene reglas propias en `docs/14` §3.
- Licencia escrita de todo banco importado. Los exámenes pasados y libros comerciales pueden tener derechos de terceros.
- Las marcas de universidades se usan solo para describir el examen, sin sugerir respaldo.
- Medicina: autor, revisor, fecha de revisión y guía de referencia en cada caso; vuelve a revisión cada 12 meses.
- La proyección de ingreso se presenta como estimación.

## Fuentes
1. PPU Legal, alerta del nuevo reglamento: https://ppulegal.com/actualidad-legal/alerta-de-nuevo-reglamento-de-la-ley-n-29733-ley-de-proteccion-de-datos-personales/
2. D.S. 016-2024-JUS: https://www.congreso.gob.pe/Docs/DGP/DIDP/files/ds_016-2024-jus.pdf
3. Meta, precios de WhatsApp Business Platform: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
4. Tarifas para Perú publicadas en https://pe.linkedin.com/in/briguittecarrasco2908 (fuente secundaria; verificar con Meta)
5. SDK de Culqi: https://pkg.go.dev/github.com/culqi/culqi-go
6. Canva, pago con Yape: https://www.canva.com/es_es/help/pay-yape/

Consultadas el 16 de diciembre de 2026.
