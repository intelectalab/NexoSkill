# NexoSkill · Accesos, Dominios y Aulas Independientes v21

**Regla:** hay tres lugares distintos y nadie los mezcla. En `nexoskill.com` entran solo quien administra el SaaS y los clientes que contratan. Los alumnos, docentes y familias entran por la dirección del aula de su institución.

Este documento manda sobre accesos, dominios, cuenta del cliente y cobros mensuales. Si `docs/19`, `docs/21` o `docs/22` dicen otra cosa, vale este.

Prototipo: la barra negra de arriba muestra la dirección en la que estaría cada pantalla y deja cambiar de lugar y de rol. Código: `prototipo/fuente/landing.js` (web) y `portal.js` (cuenta, configuración del aula, mensualidades, jardín, material con IA).

## 1. Los tres lugares

| Lugar | Dirección | Quién entra | Qué hace |
|---|---|---|---|
| **Web y cuenta** | `nexoskill.com` | Visitantes. Con cuenta: el **cliente** (dueño de academia, universidad, empresa, colegio o jardín) | Conocer, pedir demo. En `/mi-cuenta`: dirección del aula, plan, pagos a NexoSkill, soporte y datos |
| **Administración del SaaS** | `nexoskill.com/administracion` | El equipo de NexoSkill (`platform_admins`) | Vender, crear clientes, **configurar el aula de cada uno**, cobrar, dar soporte |
| **Aula virtual** | `{institucion}.nexoskill.com` o `aula.suinstitucion.pe` | Administrador, docentes, alumnos y familias **de esa institución** | Todo lo del campus: usuarios, cursos, notas, pagos de sus alumnos |

- `nexoskill.com/ingresar` **no acepta** a un alumno ni a un docente. Le dice que entre por la dirección de su institución y puede buscarla por nombre.
- La búsqueda de aula devuelve solo nombre y dirección, con 5 intentos por minuto. Una institución puede pedir no aparecer.
- No digas si un correo existe: la respuesta es la misma para un correo desconocido y para una contraseña equivocada.

## 2. Cada aula es independiente
- Tiene sus propios usuarios, cursos, bancos, notas, pagos, marca, módulos y auditoría. La misma persona en dos instituciones son dos usuarios, con dos contraseñas.
- La institución sale del **dominio** (`app.resolve_domain`), nunca de un parámetro.
- La sesión es una cookie del dominio exacto, sin `Domain=.nexoskill.com`: una sesión de un aula no sirve en otra ni en `nexoskill.com`.
- **Un aula nueva empieza vacía**, con el dueño como único usuario y tres primeros pasos. *Cargar contenido de ejemplo* agrega cursos y personas marcados como ejemplo, que se quitan con un botón.
- Todas tienen las mismas funciones. La plantilla cambia palabras, menú inicial y aspecto (`docs/22`).

## 3. De la venta a la primera clase
1. **NexoSkill** crea el cliente: nombre, tipo, subdominio, dueño, correo, alumnos y plan. O el interesado crea su prueba desde la web.
2. En una transacción se crean la institución, su aula, el subdominio, el usuario coordinador del dueño y su cuenta de cliente.
3. NexoSkill ajusta plan y apariencia y toca *Enviar acceso*. El dueño recibe un enlace de un solo uso, válido 72 horas, para crear su contraseña.
4. **El cliente** entra en `nexoskill.com/ingresar` → *Administrar mi aula*. Pone su marca y crea a sus usuarios, uno por uno o con una lista.
5. **El cliente** cobra la inscripción como siempre lo hace y registra el pago (*Ventas*), o la cobra en línea con su pasarela. Da acceso a los cursos.
6. Comparte el enlace de su aula. El alumno entra por ahí.

### Pasar de la cuenta al aula
- *Administrar mi aula* no pide otra contraseña: crea un **pase** de un solo uso (`classroom_passes`), válido un minuto, y el aula lo canjea con `app.redeem_pass()`. Viaja en un `POST`, no en la dirección.
- **Soporte de NexoSkill** entra igual, con un motivo obligatorio y 30 minutos como máximo. El cliente lo ve en su auditoría y recibe un aviso. No hay acceso silencioso.
- Durante el soporte no se puede exportar, ver contraseñas ni cambiar notas.

## 4. Dirección del aula

| | Subdominio | Dominio propio |
|---|---|---|
| Ejemplo | `institutoandino.nexoskill.com` | `aula.academiavertice.pe` |
| Quién lo pone | NexoSkill al crear, o el cliente después | El cliente o NexoSkill |
| Cuándo funciona | Al instante | Al comprobar los registros |

**Conectar un dominio propio**
1. Se escribe el dominio. Se guarda sin comprobar, con un código (`ownership_token`).
2. Se muestran dos registros: `CNAME` hacia `aulas.nexoskill.com` y `TXT` en `_nexoskill` con el código. El `TXT` prueba que el dominio es suyo: sin él, alguien podría tomar un dominio abandonado que aún apunta a NexoSkill.
3. Un job los revisa cada 10 minutos y al tocar *Comprobar*. Si están bien, pide el certificado y pone `verified_at`.
4. Un dominio sin comprobar no abre nada y se borra a los 7 días, para que nadie reserve el de otro.
5. Cada día se revisa de nuevo. Si deja de apuntar, se avisa; el subdominio sigue funcionando.

**Reglas que cuida la base:** nombres reservados; un subdominio vigente por institución; un dominio no está en dos aulas; un dominio propio no termina en `nexoskill.com`; solo el sistema comprueba.

> **Corregido en la v16:** con las reglas anteriores, un docente podía agregar un dominio y darlo por comprobado. Ahora lo pide la coordinación y lo comprueba un job.

- Al cambiar el subdominio, el anterior redirige 90 días (`redirect_until`) y nadie más lo puede tomar en ese tiempo.
- Certificados: uno `*.nexoskill.com` por DNS y uno por dominio propio, emitidos al comprobar. Recomendado: Caddy con emisión bajo demanda, que pregunta a la aplicación si el dominio está comprobado. Let's Encrypt limita cuántos certificados da por semana: revísalo antes de una carga masiva de clientes.
- Los enlaces de correos, certificados y calendarios usan la dirección principal del aula. Nunca `nexoskill.com`.

## 5. Quién le paga a quién

| Pago | De → a | Dónde |
|---|---|---|
| **Créditos de IA** | Cliente → NexoSkill | `nexoskill.com/mi-cuenta`, *Créditos de IA* (`docs/26`) |
| Suscripción | Cliente → NexoSkill | `nexoskill.com/mi-cuenta`, *Plan y pagos* |
| Inscripción o matrícula | Alumno → institución | El cliente la cobra y la registra en su aula, *Ventas* |
| **Mensualidad** | Alumno o familia → institución | Aula, *Mensualidades* y *Mis pagos* |
| Plan, curso, tema o simulacro | Estudiante → institución | Ya existía: `docs/22` §3.3 |

NexoSkill no recibe, no retiene y no comisiona lo que pagan los alumnos. Cada institución conecta su propia pasarela (`payment_gateway_accounts`).

### Mensualidad
- La institución la enciende y pone nombre, monto, día de vencimiento y días de espera. Puede ser para todos o para un grupo, con beca por persona.
- **El cobro es del pagador**, no del alumno: él mismo si es adulto, su apoderado si es menor. Nadie más lo ve; un docente tampoco.
- Un job crea el cobro del mes siguiente (`fee_charges`), una sola vez por persona y mes. Cambiar el monto no toca lo emitido.
- Se paga con tarjeta automática (*Culqi*), en línea o a mano. El aviso de un Yape lo confirma la institución, como en `docs/21`.
- **Pausar el acceso** es opcional y solo para adultos. Pasados los días de espera, `app.access_paused()` devuelve verdadero y el aula muestra *Tu acceso está en pausa*. Se conservan notas y avance. Nunca se corta un examen en curso. Se puede dar una prórroga.
- **En jardines y colegios no se pausa:** lo rechaza la base. En el Perú hay normas que protegen el servicio educativo y la dignidad del alumno frente a deudas; confirma el alcance con tu abogado.
- El niño nunca ve montos ni avisos de deuda.

## 6. El aula infantil funciona como las demás
Igual que todas, **solo que muy amigable**: la maestra crea cursos y materias, sube recursos, hace tareas y evaluaciones, usa el banco y crea material con IA. Lo que cambia es cómo lo ve el niño.

| | Igual que en las demás | Propio del jardín |
|---|---|---|
| Maestra | *Mis cursos*, pestañas del curso, *Por calificar*, banco, material con IA | Elige el **dibujo** del curso y el aula. Además: asistencia, agenda del día, avances por área |
| Niño | Secciones, recursos, tareas y avance | *Mis clases*: botones grandes con dibujo y voz. Sin menús, precios, notas ni foros |
| Familia | Tareas y avance | Comunicados con *Enterado*, agenda, mensajes |

- Elemento nuevo: **Juego con dibujos** (`course_activities.type = 'KID_GAME'`), uno de los 50 juegos, dentro de cualquier sección.
- Unir un curso a un aula (`classroom_courses`) inscribe a sus niños, como `course_groups`. Quien entra después queda inscrito solo.
- Escala: *Logrado, En proceso, En inicio*. Sin números.
- Entra de cinco formas, la más corta con un toque: `docs/25` §5.
- La tarea del niño termina con *¡Ya lo hice!*; la foto la envía la familia.
- Cada texto tiene un botón para escucharlo. Todo se resuelve tocando.
- Siguen las protecciones de `docs/14` §3: sin enlaces externos, compras, chat ni datos del niño hacia la IA.

## 7. Material con IA, en todas las aulas
*Crear con IA* está en cada sección del curso y en *+ Crear*.

| Tipo | `kind` | Se ofrece en |
|---|---|---|
| Lección | `LESSON` | Todas |
| Cuento | `STORY` | Jardín, colegio |
| Ficha de práctica | `SHEET` | Todas menos empresa |
| Guía de estudio | `GUIDE` | Todas menos jardín |
| Caso práctico | `CASE` | Empresa, academia, centro, universidad |
| Sesión de clase | `SESSION` | Jardín, colegio, academia, centro |
| Preguntas | — | Ya existía: `docs/13` |

1. El docente elige tipo, tema, para quién y extensión. Puede pegar su propio material: entonces la IA usa solo eso.
2. Llega un **borrador** editable. Nada se publica solo.
3. *Ya lo revisé, agregar al curso* lo guarda como página y registra quién lo revisó. El docente ve «creado con IA, revisado».

- La base exige `reviewed_by` para pasar a `REVIEWED`, y `REVIEWED` para unirlo a un recurso.
- Markdown limitado, nunca HTML. El tema y el material pegado van al modelo como contenido, no como instrucciones (`docs/13` §5).
- No se envían nombres, notas ni datos de alumnos. El texto pegado no se guarda.
- Gasta créditos según su extensión. Un fallo no cuesta (`docs/26`).
- El curso completo con IA, tema por tema, está en `docs/26` §5.
- Las fichas con cuentas se comprueban con el motor matemático; si una no coincide, se marca *Revisa este resultado*.

## 8. Aspecto: formal, escolar o infantil

| Aspecto | `edition` | Por defecto en | Cómo es |
|---|---|---|---|
| **Formal** | `HIGHER` | Universidad, instituto, centro | Títulos más chicos, bordes finos, esquinas de 5 a 9 px, portadas oscuras con una línea, un solo acento |
| **Formal compacto** | `COMPANY` | Empresa | Igual, más recto y con más datos por pantalla |
| **Escolar** | `SCHOOL` | Colegio, academia | Claro y cercano |
| **Infantil** | `KIDS` | Jardín | Dibujos, voz y botones grandes |

- La administración del SaaS y la cuenta del cliente usan siempre el formal.
- En el formal: sin dibujos de colores, sin signos de exclamación, sin premios a la vista. Las insignias siguen disponibles, apagadas al inicio.
- Cambiar el aspecto no cambia funciones ni datos. Lo elige NexoSkill en *Configurar aula* o el cliente en *Marca*.

> **La columna «por defecto en» es un punto de partida, no una regla. La edición se elige por quién estudia, no por cómo se llama la institución.** Un centro de capacitación puede atender a niños, a estudiantes de pregrado o a profesionales de 50 años, y las tres necesitan aspectos distintos. Lo mismo un instituto.
>
> Guía rápida por público: niños hasta 5 años → `KIDS`; escolares, preuniversitarios y **estudiantes de pregrado** → `SCHOOL`; posgrado, docentes y administración → `HIGHER`; personal de una empresa → `COMPANY`.
>
> Esto salió el 17/12/2026, cuando la demo de un centro de salud se armó en `HIGHER` por ser «centro» y resultó demasiado seria para sus estudiantes de pregrado. Al preguntar por el aspecto de un cliente nuevo, **pregunta por la edad y la situación de sus alumnos**, no por el tipo de institución.

## 9. API · P35

| Ruta | Quién |
|---|---|
| `POST /account/login` · `POST /account/logout` · `POST /account/invitations/{token}` | Visitante. Solo en `nexoskill.com` |
| `GET /account/institutions` · `GET /account/institutions/{id}` | Cliente. Solo las suyas |
| `POST /account/institutions/{id}/pass` | Cliente dueño. Devuelve la dirección y el pase |
| `POST /auth/pass` | Aula. Canjea el pase y abre sesión |
| `PUT /account/institutions/{id}/subdomain` | Cliente dueño o administrador |
| `POST·DELETE /account/institutions/{id}/domain` · `POST …/domain/check` | Cliente dueño o administrador |
| `GET /public/classrooms?name=` | Visitante. Nombre y dirección, con límite |
| `GET·POST /platform/clients` · `GET·PATCH /platform/clients/{id}` | Administrador del SaaS |
| `POST /platform/clients/{id}/invite` · `POST /platform/clients/{id}/support-pass` | Administrador. `{reason}` obligatorio en el segundo |
| `GET·PUT /fee-plans` · `GET /fees?period=` · `POST /fees/{id}/payments` · `POST /fees/{subscription}/extension` | Coordinación |
| `GET /me/fees` · `POST /me/fees/{id}/pay` · `PUT /me/fees/autopay` | Quien paga |
| `POST /courses/{id}/ai-materials` · `GET·PATCH /ai-materials/{id}` · `POST /ai-materials/{id}/accept` | Docente del curso |
| `PUT /courses/{id}/classrooms` | Maestra o dirección |

Errores: `403 USE_YOUR_CLASSROOM_ADDRESS` · `409 DOMAIN_IN_USE` · `422 DOMAIN_NOT_POINTING` con el registro que falta · `410 PASS_EXPIRED` · `402 ACCESS_PAUSED`, sin monto.

## 10. En la base de datos
`database/sql/20_aulas_independientes.sql`: 10 tablas nuevas (`reserved_subdomains`, `client_accounts`, `client_memberships`, `classroom_passes`, `fee_plans`, `fee_subscriptions`, `fee_charges`, `classroom_courses`, `course_kid_games`, `ai_material_drafts`), 6 columnas en `tenant_domains`, `courses.picture_code` y el tipo `KID_GAME`. No modifica datos. **Si ya aplicaste la v15, ejecuta solo este archivo.**

`client_accounts` no tiene institución: es de la plataforma. La conexión del aula (`nexo_app`) no puede leerla. La cuenta y la administración usan `nexo_platform` desde un servicio aparte de `nexoskill.com`.

## 11. Pruebas de aceptación
- [ ] Un alumno con su correo y contraseña correctos **no** entra por `nexoskill.com/ingresar`, y la página le dice dónde hacerlo.
- [ ] Un cliente nuevo queda con su aula abierta en su dirección en menos de 2 minutos, vacía y con un solo usuario.
- [ ] La cookie de un aula, enviada a otra, responde `401`.
- [ ] Un pase no sirve dos veces, ni en otra aula, ni pasado un minuto.
- [ ] Un dominio sin el registro `TXT` no se activa, aunque el `CNAME` esté bien.
- [ ] Un docente no puede agregar ni comprobar un dominio por la API.
- [ ] Dos ejecuciones del job del mes crean un solo cobro por persona.
- [ ] Un docente, un niño y otro alumno no ven quién debe. En un colegio nadie pierde el acceso.
- [ ] La maestra de un jardín crea un curso con un cuento hecho con IA, un juego y una tarea; el niño lo abre, lo escucha y lo termina sin leer.
- [ ] Ningún correo, certificado ni pantalla de un aula con dominio propio muestra `nexoskill.com`.
