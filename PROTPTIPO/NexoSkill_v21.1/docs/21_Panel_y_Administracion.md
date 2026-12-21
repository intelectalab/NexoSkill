# NexoSkill · Panel y Administración v21

Cada rol entra a un panel con lo que debe atender hoy y un menú lateral con todos sus módulos, agrupados como en Capacita360.

Prototipo: elige la vista arriba a la derecha (*administrador, docente, alumno* o *dueño de NexoSkill*). Código: `prototipo/fuente/panel.js` (menú, panel, buscador) y `prototipo/fuente/gest.js` (módulos).

## 1. Qué se reutiliza y qué es nuevo
Se revisó Capacita360 en la confirmación `85dabd4`. **La mayor parte del servidor ya existe**: no la vuelvas a escribir.

| Pantalla de NexoSkill | Ya existe en | Qué falta |
|---|---|---|
| Panel del administrador | `AcademyDashboard`: secciones académico, ventas, personas y atención, con periodo y comparación | Reunirlas en una pantalla de tarjetas que cada persona ordena |
| Panel del dueño | `PlatformDashboard`: instituciones, ingresos, uso y alertas | Embudo de ventas, desde `docs/19` |
| Pendientes | `PendingSummary` y `GET /alerts/summary`: 10 contadores según permisos | Agregar los de §4 |
| Ventas, cuotas, devoluciones | `Sales` | Que el alumno avise que pagó (`payment_reports`) |
| Comprobantes, notas de crédito, reenvío a SUNAT | `Invoicing` | Nada |
| Cupones y paquetes | `Promotions`, `Sales` | Nada |
| Alumnos y docentes, con ficha | `Reports`: `/students`, `/teachers` | Notas internas (`student_notes`) |
| Horarios, cruces y días no disponibles | `Schedules` | Nada |
| Asistencia: presente, tarde, falta, justificada | `Schedules`: `/courses/{id}/attendance` | Nada |
| Soporte y reclamaciones | `Support`, `Claims` | Nada |
| Créditos de IA | **Nuevo** | Paquetes, tarifas, saldo y uso: `docs/26` |
| Clientes del SaaS | **Nuevo** | Ficha, salud, tareas y renovaciones: `docs/25` §4 |
| Prospectos de la institución | `Crm` | Curso de interés (`leads.course_id`) |
| Auditoría, roles, correos, mi plan | `Audit`, `Identity`, `Tenancy`, `Billing` | Nada |
| Respaldos, entrar a una institución | `Platform`: ingreso de 30 minutos, con auditoría | Pedir el motivo |
| Anuncios de un curso | `course_announcements` | **Nuevo:** para toda la institución (`announcements`) |
| Calendario | Feriados y exámenes por separado | **Nuevo:** una sola vista (§6) |
| Familias | `guardian_links` (NexoSkill) | Pantalla para vincular y confirmar |
| Áreas y cumplimiento | — | **Nuevo:** `org_areas` y sus tablas |
| Sedes | `campuses` (NexoSkill) | Dirección, responsable y aforo |
| Buscador, «+ Crear», tarjetas a medida | — | **Nuevo** |
| Novedades y cupones de planes | — | **Nuevo:** `platform_news`, `plan_coupons` |

## 2. Menú por rol
El menú sale de una sola lista, como `frontend/src/config/modules.tsx`. Cada entrada dice su permiso y su módulo; **sin uno de los dos, no aparece**.

**Las opciones de cada rol están en `docs/23` §6.** Alumno, docente y familia ven una lista corta, sin grupos. El administrador ve tres opciones fijas y grupos que se abren al tocarlos. Matrículas, evaluaciones, calificaciones, clases en vivo y asistencia ya no están en el menú: viven dentro de cada curso.

| Rol | Opciones |
|---|---|
| **Administrador** | Panel, calendario, anuncios · **Académico**: cursos, banco general, secciones, horarios, certificados, insignias · **Personas**: alumnos, docentes, familias, áreas, usuarios, roles · **Comercial**: ventas, cuotas, comprobantes, cupones, paquetes, prospectos · **Atención**: soporte, reclamaciones · **Análisis**: avance y riesgo, auditoría · **Configuración**: institución, sedes, marca, módulos, correos, integraciones, Moodle, mi plan |
| **Dueño de NexoSkill** | Panel, calendario · **Vender**: prospectos, sitio web, blog, cupones · **Clientes**: instituciones, cobros, uso, soporte, reclamaciones · **Producto**: precios, qué incluye cada plan, novedades · **Plataforma**: estado y respaldos, equipo, auditoría |

- El número junto a una entrada es lo que espera respuesta, con la misma cifra que *Pendientes*.
- Se encoge a íconos y lo recuerda (`panel_preferences.menu_collapsed`). En el celular se abre con un botón y se cierra al elegir.
- El modo infantil **no** tiene este menú (`docs/14`).
- Según el tipo de institución, un módulo apagado quita su entrada, sus tarjetas, sus pendientes y su opción en «+ Crear» (`docs/11` §8). Una empresa ve *Áreas y cumplimiento* y no ve *Ventas*.

## 3. Tarjetas del panel

| Tarjeta | Roles | De dónde sale |
|---|---|---|
| Cifras con variación | Todos | Secciones de `AcademyDashboard` o `PlatformDashboard` |
| Pendientes | Todos | `/alerts/summary` |
| Próximos 7 días | Administrador, docente | `/calendar` |
| Ingresos · Ventas por curso · Cómo pagan | Administrador | `/dashboard/sales` |
| Matrículas · Cursos · Docentes | Administrador | `/dashboard/academic`, `/teachers` |
| Cuándo entran | Administrador, docente | **Nuevo:** `activity_hours`, un conteo por hora y curso, sin nombres |
| Alumnos que necesitan ayuda | Administrador, docente | Regla de riesgo de `docs/18` |
| Consultas · Movimientos · Anuncios | Administrador | `/tickets`, `/audit-events`, `/announcements` |
| Tu plan | Administrador | `/subscription` |
| Cobrado por planes · Instituciones por plan · Uso · Últimos pagos | Dueño | `PlatformDashboard` |
| Embudo · De dónde llegan | Dueño | `leads`, `utm_json` |

**Reglas**
- **Periodo:** 7, 30 o 90 días y 6 meses. Se compara con el periodo anterior del mismo largo. Si antes era cero, se muestra «Sin datos antes», nunca un porcentaje.
- **Personalizar:** ocultar y ordenar. Se guarda por persona y por panel. Si mañana se agrega una tarjeta nueva, aparece al final para todos.
- Cada tarjeta se pide aparte. Si una falla, las demás se ven y esa ofrece reintentar.
- Cada cifra lleva a la lista que la explica, ya filtrada. **La suma del gráfico es igual a la lista**: usan la misma consulta.
- Los días se cortan en la zona horaria de la institución. Dinero en `NUMERIC`; no sumes soles con dólares.
- Guarda en caché 60 segundos por institución, periodo y permisos. Nunca por institución sola: dos personas con permisos distintos verían lo mismo.
- Los gráficos usan un color y una línea punteada para el periodo anterior, se leen con teclado y tienen «Ver tabla».

## 4. Pendientes
Una sola clase arma la campana, la tarjeta y los números del menú. A los 10 contadores que ya trae `PendingSummary` se suman:

| Clave | Cuenta | Permiso |
|---|---|---|
| `payment_reports` | Avisos de pago sin revisar | `payments.confirm` |
| `invoices_observed` | Comprobantes rechazados u observados | `payments.confirm` |
| `manual_reviews` | Respuestas abiertas sin nota | `submissions.review` o las de sus cursos |
| `guardians_unverified` | Vínculos familiares por confirmar | `users.update` |
| `invitations_unused` | Personas invitadas que no entraron | `users.read` |
| `compliance_overdue` | Áreas por debajo de la meta | `reports.read` |
| `leads_due` | Seguimientos de venta vencidos | `crm.manage` |

Lo vencido y lo que es dinero va primero. Sin pendientes, lo dice: «Estás al día».

## 5. Buscador y «+ Crear»
- **Ctrl + K** (⌘ K en Mac) desde cualquier pantalla. Encuentra secciones, acciones, personas, cursos, órdenes y, para el dueño, instituciones y prospectos.
- `GET /search?q=` devuelve hasta 5 por tipo y **solo lo que esa persona puede abrir**. Ignora tildes y mayúsculas. Desde 2 letras, con espera de 200 ms.
- Nunca busca por documento de identidad completo ni devuelve correos a quien no tiene `users.read`.
- «+ Crear» abre el mismo formulario de cada módulo. No hay un segundo formulario.

## 6. Calendario
**No copies nada.** `GET /calendar?from=&to=` une, en el servidor, lo que ya tiene fecha:

| Tipo | Tabla |
|---|---|
| Cierre de cuestionario o examen | `assessment_assignments` |
| Entrega de Tarea | `tasks` |
| Clase en vivo | `class_sessions` |
| Cuota por vencer | `order_installments`: el administrador todas, el alumno las suyas |
| Feriado | `holidays` |
| Seguimiento de venta | `lead_activities` |
| Evento escrito a mano | `calendar_events` |

Se puede crear un evento para todos, para el personal, para un curso o solo para uno mismo. Un evento personal **no lo ve ni la coordinación**: lo garantiza la base de datos. Máximo 62 días por consulta. El enlace iCal que ya existe incluye lo mismo.

## 7. Módulos con regla propia

**Aviso de pago.** El alumno escribe método y número de operación, y adjunta la captura si quiere. No activa nada. Quien tiene `payments.confirm` acepta, y recién ahí se registra el pago y se abre el curso; o rechaza con motivo. La misma operación no puede pagar dos órdenes. Usa el `confirm-payment` que ya existe, en la misma transacción que marca el aviso.

**Venta asistida.** Alumno nuevo o existente, curso o paquete, cupón y cuotas. El total lo calcula el servidor. Al repartir en cuotas, los céntimos que sobran van en la última.

**Anular.** Siempre con motivo. Si ya había comprobante aceptado, emite nota de crédito. La orden no se borra.

**Ficha del alumno.** Cursos y avance, notas, asistencia, pagos, familia, consultas y notas internas. El docente ve solo la de sus alumnos y **sin la parte de pagos**. Las notas internas no las ven el alumno ni su familia; recuérdalo junto al campo, porque la ley permite pedir los propios datos (`docs/07`).

**Áreas y cumplimiento.** Se asigna un curso obligatorio a un área, con plazo y vigencia en meses. La vista `area_compliance` calcula quién está al día. En el prototipo esas cantidades se escriben a mano; **en el producto, nunca**.

**Correos automáticos.** Solo se aceptan las variables de una lista. Una variable desconocida no se guarda. Los correos de seguridad (clave, ingreso) no se pueden apagar.

**Integraciones.** Una pantalla que reúne lo que ya está en cada módulo: pagos, SUNAT, WhatsApp, correo, Moodle y videollamadas. Las claves se escriben y no se vuelven a mostrar.

**Reclamaciones.** Muestra los días que quedan. Responder exige un texto completo y no se edita después. El plazo legal lo confirma tu abogado.

**Módulos.** Apagar uno no borra datos. Pide confirmar si hay algo en curso, por ejemplo cuotas pendientes.

**Novedades (dueño).** Llegan al personal de las instituciones, nunca a alumnos ni familias.

**Cupones de planes (dueño).** La institución escribe el código y `Billing` lo valida con la conexión de plataforma. El uso se descuenta con `UPDATE … SET used_count = used_count + 1` en la misma transacción del pedido: la base rechaza pasarse del límite.

**Equipo (dueño).** Debe quedar siempre al menos un dueño. Doble verificación obligatoria.

**Entrar a una institución (dueño).** Ya existe: dura 30 minutos y queda en la auditoría **de la institución**. Agrega el motivo obligatorio y una franja visible mientras dura.

## 8. Listas
Todas iguales: buscar, filtros con cantidad, ordenar, 10 por página y **Excel**.
- Filtro, página y orden van en la dirección, para volver o compartir.
- La exportación respeta filtros y permisos, se registra en la auditoría y con más de 5,000 filas se prepara en segundo plano.
- En CSV y Excel, un texto que empieza con `=`, `+`, `-` o `@` se guarda como texto, para que no se ejecute como fórmula.
- Una lista vacía explica para qué sirve y ofrece crear el primero.

## 9. Auditoría
Se registra quién, qué, antes y después en: pagos, anulaciones, notas, roles, módulos, ajustes, exportaciones, correos e ingresos de soporte. No se registra la clave, el contenido de un mensaje ni la respuesta de un examen. Nadie puede editarla.

## 10. Aceptación
- [ ] Los cuatro paneles abren en menos de 1.5 s con 400 alumnos y 12 meses de ventas.
- [ ] Un docente no recibe cifras de dinero, ni en la respuesta de la API.
- [ ] El total de *Ingresos* es igual a la suma de la lista de ventas del mismo periodo.
- [ ] Apagar *Ventas y cobros* quita menú, tarjetas, pendientes y búsqueda, y la API responde `403 MODULE_DISABLED`.
- [ ] La persona ordena sus tarjetas, cierra sesión y las encuentra igual en otro equipo.
- [ ] El buscador de un docente no encuentra a un alumno que no es suyo.
- [ ] Un alumno avisa su pago dos veces: queda uno. Confirmarlo dos veces a la vez registra un solo pago.
- [ ] Un evento personal no aparece a nadie más.
- [ ] Todo se usa con teclado y a 360 px sin desborde.

## 11. Qué es simulado en el prototipo
Las órdenes, cuotas, comprobantes, consultas, actividad e instituciones son inventadas. SUNAT, la pasarela, los correos, las integraciones, los respaldos y el estado de los servicios **no están conectados**: los botones muestran cómo funcionará. Todo se guarda solo en ese navegador.
