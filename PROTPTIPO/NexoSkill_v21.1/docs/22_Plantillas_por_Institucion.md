# NexoSkill · Plantillas por Tipo de Institución v21

> **Desde la v17:** en la academia se dice **curso**, no *skill*; hay temas con precio o condición, rutas y simulacros propios, y el niño entra de cinco formas. `docs/25` manda en esos temas.

## 1. A quién le vende quién
**NexoSkill le cobra a la institución, por suscripción. Nunca al alumno.** Lo que pasa después depende de la institución, y por eso cada una recibe una plantilla distinta.

| Plantilla | `template` | Cómo llegan sus alumnos | Ve precios |
|---|---|---|---|
| **Jardín de niños** | `KINDER` | Los **matricula** en un aula | El niño, nunca. La familia, solo la pensión, si el jardín la cobra por aquí (`docs/24` §5) |
| **Colegio** | `SCHOOL` | Los **matricula** por grado y sección | Solo la familia, si se cobra la pensión por aquí |
| **Academia** | `ACADEMY` | Les **vende** planes, cursos, temas o simulacros | Sí, los de la academia |
| **Centro de capacitación** | `TRAINING` | Les **vende** cursos; también **matricula** al personal de una empresa cliente | Sí |
| **Universidad o instituto** | `UNIVERSITY` | Los **matricula** por ciclo, o llegan desde Moodle | No |
| **Empresa** | `COMPANY` | Les **asigna** cursos con fecha límite | No |

- La forma de ingreso es `tenant_profiles.access_modes`: `ENROLL`, `SELL`, `ASSIGN`. Se pueden combinar. **Un jardín no puede vender: lo impide la base.**
- El dinero de una venta de la academia entra a **la cuenta de la academia**, con su pasarela y su comprobante (`Sales`, `Invoicing`, por institución). NexoSkill no lo recibe ni lo retiene.
- El «Portal abierto» de versiones anteriores pasa a ser una academia más. Úsalo solo si tu empresa quiere vender directo; si no, déjalo suspendido.

**Cada institución tiene su aula y su dirección, separada de las demás: `docs/24`.**

**En el prototipo:** la barra negra de arriba deja elegir el rol o saltar a otra aula. Código: `prototipo/fuente/plant.js` (datos, ingreso, inicio, portada, configuración), `jardin.js` (aula y familias) y `academia.js` (skills, planes, catálogo y asignaciones).

## 2. Qué es una plantilla
Una plantilla es **configuración inicial, no otro producto**. Hay un solo código. Define:

| Parte | Dónde se guarda |
|---|---|
| Forma de ingreso | `tenant_profiles.access_modes` |
| Pantalla de ingreso: bienvenida, registro, Google, Moodle, dibujos | `tenant_portals.login_json` |
| Bloques del inicio y su orden | `tenant_portals.home_json` |
| Menú por rol (`docs/23` §6) | Código, en una lista por plantilla; lo apagado en `hidden_menu_json` |
| Palabras: alumno o colaborador, curso o taller | `tenant_portals.words_json` |
| Módulos encendidos | `tenant_profiles.module_overrides` |
| Apariencia base | `tenant_profiles.edition` (`docs/14`) |

**Reglas**
- Nunca escribas `if template == 'ACADEMY'` en un controlador ni en un componente. Pregunta por la forma de ingreso, el módulo o el permiso. La plantilla solo llena valores al crear la institución.
- La institución ajusta todo en *Configuración → Plantilla* y ve el resultado con un toque.
- Cambiar de plantilla conserva personas, cursos, notas y pagos. Antes de aplicar, muestra qué deja de verse. Pasar a Jardín exige apagar la venta y no tener suscripciones activas.
- Ocultar una opción del menú no quita el permiso. El permiso lo decide el servidor.

## 3. Qué ve cada persona

### 3.1 Jardín de niños
| Quién | Qué tiene |
|---|---|
| **Niño** | Ingreso con dibujos · Inicio con *Mis clases* (sus cursos), *Juegos de hoy*, Jugar, Avisos con voz, Mi camino y Mi álbum |
| **Familia** | Inicio por hijo, comunicados con *Enterado*, avances por área, agenda del día, asistencia con justificación, juegos para casa, límite de tiempo y mensajes con la maestra. Cambia entre hijos sin otra cuenta |
| **Maestra** | Hoy en el aula, ***Mis cursos*** (crea cursos, materias y material con IA, como cualquier docente), *Por calificar*, banco y *Mis aulas*. Al abrir un aula: actividades, asistencia, agenda, avances por área, niños y comunicados. Aparte, mensajes |
| **Dirección** | Lo mismo de todas las aulas, más matrícula, aulas, tarjetas de ingreso, usuarios y configuración |

- **Los cursos funcionan igual que en las demás aulas.** Cambia cómo los ve el niño: `docs/24` §6.
- **Ingreso del niño:** cinco formas, de un toque a dibujos secretos (`docs/25` §5). La de dibujos: aula → animalito → dos dibujos. Son 30 combinaciones: **no es una contraseña**. En producción exige equipo autorizado y QR del aula que vence al terminar la jornada (`docs/14` §3). Tras 5 fallos, lo desbloquea la maestra. El dibujo se guarda con hash en `kid_login_cards`, que nadie puede leer desde la aplicación.
- **Avances:** *En inicio, En proceso, Logrado*. Nunca números ni comparación con otros niños. Cada registro se agrega; el anterior no se reescribe.
- **Agenda:** la familia la ve recién cuando la maestra la envía.
- Las áreas vienen de ejemplo. Cada institución pone las de su programa; que las revise una docente de inicial.

### 3.2 Colegio
Alumno: horario de hoy, tareas por entregar, cursos, reto del día, comunicados. Familia: notas y avance por curso, asistencia, tareas y mensajes. La familia **mira**; entregar lo hace el alumno con su cuenta.

### 3.3 Academia
El estudiante aprende por su cuenta, sin horario. Elige los temas y hasta qué nivel llegar.

1. **Portada pública** de la academia, en su dominio. Toca los cursos que le interesan y la página le dice qué plan le conviene y cuánto costarían sueltos.
2. **Cuenta gratis**, sin tarjeta: el primer nivel de todos los cursos y los temas gratis.
3. **Compra** un plan mensual, un curso suelto (pago único, 6 meses), **un curso o paquete en cuotas**, o un solo tema. Con tarjeta el acceso se abre al instante; con Yape, Plin, transferencia o depósito, cuando la academia confirma el aviso de pago.

   **En cuotas** (decisión del 17/12/2026). Cada cuota abre lo publicado hasta esa fecha. Si una cuota vence sin pagar, por omisión **el alumno conserva lo que ya tenía abierto y todo su avance**; solo lo publicado después queda en espera, y se abre al regularizar, sin perder nada. Un bloqueo nunca interrumpe un examen en curso. **Cada institución lo configura**: puede ser más estricto, cerrar todo el curso, o no cortar nada. En jardines y colegios la base impide cortar por deuda, y eso no se puede configurar (`docs/07` §3).
4. **Mis cursos:** cada uno se estudia como un curso, con sus temas, niveles, prueba final y certificado (`docs/23` §5). Usa los cupos de su plan. Puede cambiar uno por periodo; su avance se conserva.
5. **Mi ruta** es su pantalla de inicio: sus temas, qué practicar ahora y qué le falta profundizar. Aparte, puede seguir una de las *Rutas* que propone la academia. Retos, cuaderno de errores y práctica en dos paneles: `docs/27` §6.
6. **Mis avances:** cuánto domina de cada curso, últimas sesiones y qué repasar.

La academia administra *Cursos y planes*, *Rutas* y *Simulacros* (nombres, precios, cupos, nivel gratis, vender o no por separado), *Suscripciones*, ventas, comprobantes y cupones.

> **Cuidado con el nombre.** Lo que se vende como «skill» es `skill_products`: un banco con nombre y precio. La tabla `skills` del motor guarda los **temas** de un banco. En pantalla el alumno ve *curso* y *tema*.

### 3.4 Centro de capacitación
Portada con catálogo, precios, qué incluye cada curso y paquetes. Mis cursos, certificados y compras. La administración fija precio y horas en *Catálogo y precios*. El participante empieza en *Mi ruta*, igual que en la academia (`docs/27` §6). Vende también **en cuotas**, con las mismas reglas de §3.3.

> **Demo:** `demo-salud/` muestra este caso con un centro de preparación para una facultad de salud: catálogo, elegir temas propios, autopráctica con tutor, un curso con horario y notas, y el aviso de cuota por vencer. Va en edición **`SCHOOL`**, no `HIGHER`, porque sus alumnos son de pregrado: el aspecto se elige por el público (`docs/24` §8).

### 3.5 Universidad o instituto
Cursos del ciclo con promedio, evaluaciones, calificaciones y autorrepaso por niveles. Ingreso con código o desde Moodle. Sin nada comercial.

### 3.6 Empresa
El colaborador ve si está al día, qué le toca y hasta cuándo, y sus certificados con vencimiento. Recursos Humanos asigna por área o a toda la empresa, ve quién falta y recuerda. «Toda la empresa» crea una fila de `org_area_requirements` por área. El cumplimiento se calcula (`area_compliance`).

## 4. Acceso en una academia
Una sola función decide el nivel: `app.skill_level(usuario, banco)`. La usan el inicio, la práctica, los simulacros y la API.

```text
el mayor entre:
  nivel gratis de la academia (tenant_portals.free_level)
  nivel del plan vigente, si incluye todos los skills o ese skill fue elegido (3 días de gracia)
  compra suelta vigente de ese skill (access_grants)
```

- **El cupo lo garantiza la base.** `subscription_skill_guard` bloquea la suscripción, cuenta y rechaza el que sobra, aunque lleguen dos peticiones a la vez. También limita el cambio a uno por periodo.
- Errores: `402 LEVEL_REQUIRES_UPGRADE` con el plan sugerido · `409 PLAN_SKILLS_LIMIT` · `409 SKILL_CHANGE_USED` con la fecha en que podrá.
- Subir de plan: se cobra la diferencia proporcional y los skills elegidos se conservan. Bajar: se aplica al renovar, y la persona elige con cuáles se queda. En el prototipo es inmediato y se quedan los primeros.
- Cancelar: conserva el acceso hasta el fin del periodo. Su avance no se borra.
- Cambiar un precio no afecta a quien ya paga hasta que renueva, y se le avisa antes.

## 5. Crear una institución
*Probar gratis* pregunta primero el tipo y explica cómo funcionará. Al terminar crea, en una transacción: institución, plantilla, módulos, palabras, marca, dirección y contenido de ejemplo **marcado como ejemplo**, que se borra con un botón. Un aula que crea NexoSkill para un cliente empieza **vacía** (`docs/24` §2). El administrador llega a su panel con tres *Primeros pasos* propios de su tipo: matricular, poner precios o asignar un curso.

## 6. Quién puede ver qué (lo garantiza la base)

| Dato | Niño o alumno | Familia verificada | Docente | Otra institución |
|---|:-:|:-:|:-:|:-:|
| Skills, planes y portada | Sí | Sí | Sí | No |
| Qué skill eligió | Solo lo suyo | Su hijo | Sí | No |
| Agenda del día | No | Su hijo, ya enviada | Sí | No |
| Avances y asistencia del aula | No | Su hijo | Sí | No |
| Mensajes familia y docente | No | Los de su hijo | Sí | No |
| Comunicado de un aula | Su aula | El aula de su hijo | Sí | No |

El recorte «solo mis aulas» del docente va en la Policy de Laravel, como en los cursos.

## 7. API · P33

| Ruta | Quién |
|---|---|
| `GET /portal` | Público. Marca, plantilla, ingreso y palabras |
| `GET /portal/skills` · `GET /portal/plans` · `GET /portal/courses` | Público, solo con `SELL` |
| `PATCH /institution/template` · `GET·PATCH /institution/portal` | Coordinador |
| `POST /auth/kid/classroom` · `POST /auth/kid/login` | Equipo autorizado con QR del día |
| `POST /kids/{id}/login-card` | Coordinador o su maestra. Muestra los dibujos una vez |
| `GET /me/home` | Cada persona. Bloques ya resueltos, en su orden |
| `GET·POST /me/skills` · `POST /me/skills/{bank}/replace` | Alumno con plan |
| `GET·PUT /me/path` | Alumno. Temas y orden |
| `GET·POST /skill-products` · `PATCH /skill-products/{bank}` · `GET·POST /learner-plans` · `PATCH /learner-plans/{id}` · `GET /subscriptions` | Coordinador |
| `GET·POST /classrooms` · `PUT /classrooms/{id}/members` · `PUT /classrooms/{id}/attendance` · `PUT /classrooms/{id}/daily-log` · `POST /classrooms/{id}/daily-log/send` | Personal |
| `GET·POST /classrooms/{id}/assignments` · `GET·POST /students/{id}/development` | Personal |
| `POST /announcements/{id}/ack` · `GET /announcements/{id}/pending` | Familia / personal |
| `GET·POST /students/{id}/family-messages` | Personal y familia verificada |
| `GET /family/children` · `GET /family/children/{id}/summary` | Familia |

## 8. Pruebas de aceptación
- [ ] Crear una institución de cada tipo y recorrer ingreso, inicio y tarea principal sin ver una sola opción que no le sirva.
- [ ] En un jardín no aparece ningún precio, en ninguna pantalla ni respuesta de la API, para niño ni familia.
- [ ] Un niño de 3 años entra solo con un toque en la tablet de su aula.
- [ ] Diez peticiones a la vez para elegir el último cupo del plan dejan un solo skill.
- [ ] Un pago con Yape sin confirmar no abre nada; confirmarlo dos veces abre una sola vez.
- [ ] La familia con dos hijos en aulas distintas ve los comunicados de cada una.
- [ ] Un apoderado sin verificar no ve nada.
- [ ] Un colaborador ve solo lo que le asignaron, con su fecha.
- [ ] Cambiar de plantilla y volver deja personas, notas y pagos intactos.
- [ ] Todo a 360 px y con teclado.

## 9. Qué es simulado en el prototipo
Las seis instituciones, sus personas, ventas y mensajes son inventados. El ingreso acepta cualquier dato. Google, Moodle, el pago y los recordatorios no están conectados. Cada institución guarda lo suyo, solo en ese navegador.
