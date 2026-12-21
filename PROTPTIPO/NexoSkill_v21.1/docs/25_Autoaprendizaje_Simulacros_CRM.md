# NexoSkill · Autoaprendizaje, Simulacros, CRM de Clientes e Ingreso de Niños v21

Este documento manda sobre cursos a ritmo propio, temas con acceso o precio, rutas, simulacros que arma la institución, ficha de clientes del SaaS e ingreso de los niños. Si `docs/14`, `docs/19` o `docs/22` a `docs/24` dicen otra cosa, vale este.

Prototipo: `auto.js` (temas, rutas, nivel), `simu.js` (simulacros), `crm.js` (clientes), `kin.js` (niños) y `tourv.js` (video de la portada), todos en `prototipo/fuente/`.

## 1. Curso de autoaprendizaje
Un curso es **Con docente** (`TAUGHT`) o de **Autoaprendizaje** (`SELF_PACED`). Se elige al crearlo y se cambia en *Ajustes*. Es el mismo curso de siempre: secciones, recursos, actividades, banco, certificado. En autoaprendizaje cada **sección es un tema** y se muestra como una caja, «un curso dentro del curso».

| La caja muestra | De dónde sale |
|---|---|
| Número, nombre, descripción corta | `course_sections`, `course_topics.description` |
| Actividades terminadas y porcentaje | `topic_results` |
| Estado: abierto, aprobado, cerrado, de pago | `app.topic_open()` |
| Un solo botón: *Empezar*, *Continuar*, *Repasar*, *Comprar S/ 15* o qué falta para abrirlo | — |

Disponible en academia, centro, universidad, colegio y empresa. Precio solo donde la institución vende (`SELL`). En el jardín no se ofrece: el niño nunca ve un monto.

### Cómo se abre un tema

| En pantalla | `access` | Se abre |
|---|---|---|
| Abierto para todos | `FREE` | Siempre. Sirve para que prueben |
| Se abre al aprobar el tema anterior | `AFTER_PREVIOUS` | Al aprobar el anterior. Si el curso se vende, además debe tener el curso |
| De pago | `PAID` | Al comprar el tema o el curso |
| De pago, o gratis si aprueba el anterior | `PAID_OR_PREVIOUS` | Con cualquiera de los dos |
| De pago y además aprobar el anterior | `PAID_AND_PREVIOUS` | Con los dos |

- **Aprobar un tema** = terminar sus actividades obligatorias y llegar al porcentaje del tema (`pass_percent`, 60 al inicio). El promedio sale de las actividades con nota. Un tema sin notas se aprueba al terminarlo.
- Una vez aprobado no se pierde, aunque el docente agregue actividades o suba el mínimo.
- «El anterior» es el tema que está justo antes en el orden actual. El primer tema no tiene anterior.
- Comprar el curso completo equivale a comprar todos sus temas, **pero no salta el orden**.
- El profesor no puede dejar un curso en el que nadie pueda empezar: el primer tema no puede depender de otro, y si todo es de pago se avisa.
- **`app.topic_open(persona, tema)` es la única fuente.** La usan la pantalla, la API de contenido y el inicio de evaluaciones. Un disparador rechaza el intento si el tema está cerrado, aunque alguien llame directo a la API. Para recursos, video y SCORM la comprobación va al **entregar el archivo**.
- Las condiciones por actividad de `docs/18` siguen dentro de cada tema. Primero se abre el tema, después se aplican ellas.

### Pagar
- Tres formas, en la misma pantalla: un tema, el curso completo, o un plan de la academia que lo incluye.
- Una venta es de una sola cosa: curso, plan, producto de la academia, tema o simulacro (`order_items_one_product`).
- Con tarjeta se abre al confirmar la pasarela. Con Yape, cuando la institución confirma. Confirmar dos veces crea un solo acceso (`item_grants` único por línea de venta).
- Anular o devolver pone `revoked_at`: el tema se cierra y el avance se conserva.
- Quien ya compró temas sueltos y quiere el curso completo paga la diferencia. No se cobra más que el precio del curso; si ya pagó eso en temas, el curso se abre solo. Lo calcula el servidor con sus ventas pagadas y vigentes.
- Empezar por un tema gratis crea una matrícula `PARTIAL`. Comprar el curso, o que la institución lo inscriba, la pasa a `FULL`.

## 2. Nivel, catálogo y rutas
- Cada curso tiene nivel: **Básico, Intermedio o Avanzado** (`level_band`). Es una etiqueta para elegir; no impide comprar.
- *Explorar cursos* filtra por nivel y por área, y muestra de cada curso cuántos temas tiene, cuántos son gratis y desde cuánto cuesta.
- **¿No sabes tu nivel?** Cinco preguntas de un área, de fácil a difícil. 0 o 1 aciertos, Básico; 2 o 3, Intermedio; 4 o 5, Avanzado. Propone cursos; la persona decide. Se guarda en `placement_results` y no es una nota. Los cortes son un valor de partida: revísalos con resultados reales.
- **Ruta:** lista ordenada de cursos que propone la institución (`learning_paths`), con nombre y para quién es. El alumno la elige y su inicio muestra el siguiente curso. Elegir una ruta no compra ni bloquea nada.
- Un curso oculto o archivado no aparece en la ruta del alumno. Una ruta sin cursos visibles no se publica.

**La ruta propia del alumno** (*Mi ruta*) es otra cosa: sus temas, en su orden. Está en `docs/27` §6.1.

Dos caminos, siempre a la vista: **seguir una ruta** de la academia o **elegir un curso suelto**.

### La palabra «skill» salió de la pantalla
En la academia ahora se dice **curso**: *Mis cursos*, *Explorar cursos*, *Cursos y planes*. Así hay una sola palabra en todo el producto. Las tablas `skill_products` y `subscription_skills`, la función `app.skill_level()` y las rutas `/skill-products` **conservan su nombre**.

Para un curso de la academia que sale del banco, los temas del banco son sus cajas, cada una con sus cinco niveles de práctica. El plan decide hasta qué nivel (`app.skill_level()`); el tema decide si se abre (`app.topic_open()`). Se exigen ambos.

## 3. Simulacros
Menú *Simulacros*, para administración y docentes. El alumno lo ve cuando hay alguno publicado. Es una evaluación `MOCK_EXAM`, con el mismo motor, reloj y reglas de `docs/09`. Hay dos clases:

| | Oficial | Propio |
|---|---|---|
| Reglas de | Un reglamento con su fuente (`exam_profiles`) | La institución (`mock_exams`) |
| Proyección de ingreso | Sí | No |

**Crear uno propio**, en una pantalla con el resumen siempre al lado:
1. Elegir punto de partida: examen de admisión, simulacro rápido, por un tema, certificación o en blanco.
2. **Áreas:** nombre, de qué banco salen, nivel, cuántas preguntas y puntos por acierto. También se crean ahí con IA (`docs/26` §6). Las preguntas son al azar, distintas para cada uno, o elegidas una por una.
3. Puntos que resta cada error. **En blanco nunca resta.** Puntaje mínimo, si hay.
4. Minutos, intentos y fecha, o siempre disponible.
5. Quién puede darlo: todos, quienes tienen un plan que incluye simulacros, o con precio propio.
6. Cuándo ve las soluciones: al terminar, al cerrar la fecha o nunca.
7. Mostrar el puesto, o no.

**Antes de publicar** se revisa: que haya preguntas, que cada banco tenga las suficientes de ese nivel, minutos, puntajes y fechas coherentes. Lo que impide publicar va en rojo; lo que conviene mirar, en amarillo («menos de un minuto por pregunta»).

**Puntaje.** Por área: `aciertos × puntos − errores × descuento`. El total es la suma y **puede ser negativo**; se guarda tal cual en `submissions.official_score`, sin convertir a 20. Preguntas con respuestas parciales: suman su fracción y no descuentan. `mock_area_results` guarda correctas, erradas, en blanco y puntos por área.

**Resultado del alumno:** puntaje, si llegó al mínimo, una barra por área, las áreas por reforzar con un botón para practicarlas y, si está activado, su puesto («12 de 48»). `app.mock_rank()` devuelve **solo el puesto propio y el total**; nunca nombres ni puntajes de otros. Con empate, comparten puesto.

**Resultado de la institución:** quién lo dio, puntaje por área, promedio, la pregunta más fallada y descarga en hoja de cálculo.

- Con intentos, las áreas no cambian: se **duplica** el simulacro. Lo impide la base. *(El prototipo, para poder probar, deja editar y avisa que borra los intentos.)*
- Las preguntas al azar se eligen al empezar y quedan fijas en ese intento.
- «Al cerrar» exige fecha de cierre: evita que el primero en terminar pase las respuestas.
- `app.mock_open(persona, simulacro)` es la única fuente de acceso, y un disparador la exige al crear el intento.
- En el jardín no hay simulacros.

## 4. CRM: del prospecto al cliente
El embudo de ventas de `docs/19` §5 no cambia. Al ganar, el prospecto **se convierte en cliente y su historia lo acompaña** (`client_records.from_lead_id`). Menú de la administración: *Embudo de ventas · Clientes · Tareas · Renovaciones*.

**Ficha del cliente**

| Pestaña | Contenido |
|---|---|
| Resumen | Salud con sus razones, plan, alumnos que entraron en 30 días, espacio, renovación, responsable, etiquetas, próxima tarea y dirección del aula |
| Actividad | Llamadas, reuniones, correos, WhatsApp y notas, con fecha y autor, más lo que registra el sistema |
| Contactos | Personas de la institución, cargo, correo y teléfono |
| Pagos | Cobros de NexoSkill a ese cliente |
| Soporte | Sus consultas |

**Salud.** Suma razones y las muestra; nunca un número sin explicación.

| Razón | Peso |
|---|:-:|
| Pago vencido, aula suspendida o baja | 3 |
| Menos de la mitad de sus alumnos entró en 30 días (después de 14 días de cliente) | 2 |
| La prueba termina en menos de 7 días | 2 |
| Nadie le escribe hace 30 días | 1 |
| Tiene consultas sin cerrar | 1 |

0 = *Bien* · 1 o 2 = *Atención* · 3 o más = *En riesgo*. Son valores de partida. Se calcula al consultar; no se guarda.

- **Primeros 30 días:** cada cliente nuevo recibe cuatro tareas solas: llamada de bienvenida (día 1), comprobar que subió a sus usuarios (4), revisar su primer curso (10) y confirmar que sus alumnos entran (20). `playbook_step` evita repetirlas.
- **Correos con plantilla:** bienvenida, poco uso, renovación y pago vencido. Se abren llenos, la persona los revisa y los envía. Quedan en *Actividad*.
- **Renovaciones:** por mes, con monto y estado. Mensual o anual.
- **Baja:** exige motivo (precio, no lo usó, se fue con otro, cerró, le faltaba algo, otro). Suspende el aula y conserva los datos según `docs/07`. *Recuperar* la reabre.
- Lista con buscador, filtros por salud, estado, plan y etiqueta, y descarga.

**Quién lo ve.** Solo el equipo de NexoSkill (`platform_admins`, conexión `nexo_platform`). La conexión del aula no tiene permiso sobre estas tablas. `client_usage_daily` guarda cantidades, **nunca nombres de alumnos**. Escribe en las notas solo lo que podrías mostrarle al cliente: puede pedir sus datos.

> No confundir: este CRM es de NexoSkill. Cada institución tiene el suyo para sus interesados, con el módulo `Crm` reutilizado.

## 5. Cinco formas de entrar para los niños
Cada jardín activa las que quiera en *Plantilla*; la primera activa aparece al abrir. Todas se escuchan.

| Forma | Código | Dónde | Cuánto hace el niño | Qué la protege |
|---|---|---|---|---|
| **Tocar su foto** · recomendada | `toc` | Aula | Un toque | La tablet la abre la maestra y se cierra a la hora de salida |
| **Mostrar su tarjeta** | `qr` | Aula | Acercarla a la cámara | Solo sirve en una tablet abierta de su aula. Se anula si se pierde |
| **Con mamá o papá** · recomendada | `fam` | Casa | Un toque | La cuenta de la familia, con contraseña. Aparecen solo sus hijos |
| **Equipo recordado** | `enl` | Casa | Un toque | Enlace de un solo uso, vence en 48 horas. La familia lo olvida cuando quiere |
| **Dibujos secretos** | `dib` | Aula | Cuatro toques | Hash y 5 intentos. Son 30 combinaciones: no es una contraseña |

**Abrir las tablets.** La maestra toca *Abrir tablets* en su aula y recibe un código de 4 cifras, válido 10 minutos. Lo escribe en cada tablet. Cada una recibe su propia llave (`classroom_devices.token_hash`) que vence a la hora de salida, 12 horas como máximo. *Cerrar todas* funciona al instante. Limita a 5 códigos errados por equipo y por dirección IP.

**Reglas**
- Sin tablet abierta no se muestra **ningún** nombre, foto ni dibujo. `app.device_kids()` devuelve vacío.
- La foto es opcional y exige permiso de la familia (`consents`). Sin permiso se usa el dibujo, que es lo inicial.
- La tarjeta lleva un código al azar, no el nombre ni el documento. Se lee en el equipo; el video de la cámara **no se envía ni se guarda**. Se muestra el apodo, sin apellido.
- La sesión de un niño solo abre *Mis clases* y juegos. Pasar a la parte de la familia pide la contraseña; a la de la maestra, su clave.
- A los 10 minutos sin tocar, la tablet vuelve a *¿Quién eres?*
- El enlace de casa se ata al equipo que lo abre primero. Reenviarlo después no sirve. Quitar al apoderado lo anula.
- No uses huella ni reconocimiento facial: son datos sensibles de menores y no hacen falta.

## 6. Video en la web
- La portada muestra un recorrido de 50 segundos junto al titular, y cada solución el suyo. `/videos` los reúne. El menú *Plataforma* lleva a esa página.
- El del prototipo es una **animación dibujada**, con subtítulos y la voz del navegador. Sirve mientras no haya grabación.
- Para poner el propio: *Sitio web → Video de la portada*, con un enlace de YouTube, Vimeo o Bunny. Se guarda en `site_settings.videos_json` como `{"title","url","placement":"HOME"}`. Acepta solo esos dominios y `https`.
- No se reproduce solo con sonido. El reproductor externo se carga al tocarlo. Con *reducir movimiento* activado, queda la imagen fija.
- Todo video publicado lleva subtítulos y una descripción en texto.

## 7. API · P36

| Ruta | Quién |
|---|---|
| `GET /courses/{id}/topics` | Con acceso al curso. Cada tema con estado, avance, precio y qué falta |
| `PATCH /courses/{id}/topics/{section}` | Docente del curso. El precio, solo coordinación |
| `GET /catalog?level=&area=` · `GET /paths` | Alumno, o público si la institución vende |
| `GET·POST /learning-paths` · `PATCH·DELETE /learning-paths/{id}` · `PUT /learning-paths/{id}/courses` | Coordinación |
| `PUT·DELETE /me/path-choice` | Alumno |
| `POST /me/placement` · `POST /me/placement/{id}/finish` | Alumno. El nivel lo calcula el servidor |
| `GET·POST /mock-exams` · `GET·PATCH /mock-exams/{id}` · `POST …/{id}/publish` · `POST …/{id}/duplicate` | Docente con permiso de evaluaciones |
| `GET /mock-exams/{id}/results` · `GET …/results.xlsx` | Docente |
| `POST /mock-exams/{id}/attempts` · `GET /me/mock-exams/{submission}/result` | Alumno |
| `POST /orders` con `section_id` o `assessment_id` | Alumno, si la institución vende |
| `GET·PATCH /platform/clients/{id}/record` · `GET·POST …/contacts` · `GET·POST …/activities` · `GET·POST …/tasks` · `POST …/churn` · `POST …/recover` | Equipo de NexoSkill |
| `GET /platform/tasks?due=` · `GET /platform/renewals?month=` | Equipo de NexoSkill |
| `POST /classrooms/{id}/device-code` · `DELETE /classrooms/{id}/devices` | Maestra del aula |
| `POST /auth/kid/device` · `GET /auth/kid/faces` · `POST /auth/kid/face` · `POST /auth/kid/badge` | Tablet |
| `POST /kids/{id}/badge` (anula la anterior) · `POST /kids/{id}/home-link` | Maestra o dirección |
| `POST /auth/kid/home/{invite}` · `DELETE /me/children/{id}/devices/{device}` | Equipo de casa · familia |

Errores: `402 TOPIC_REQUIRES_PAYMENT` con el precio · `403 PREVIOUS_TOPIC_REQUIRED` con el tema que falta · `409 MOCK_HAS_ATTEMPTS` · `422 MOCK_INCOMPLETE` con la lista · `403 MOCK_NOT_OPEN` con la fecha · `403 DEVICE_NOT_OPEN` · `410 LINK_EXPIRED`.

## 8. En la base de datos
`database/sql/21_autoaprendizaje_simulacros_crm.sql`: 18 tablas nuevas.

| Tema | Tablas |
|---|---|
| Autoaprendizaje | `course_topics`, `topic_results`, `item_grants`, `learning_paths`, `learning_path_courses`, `learner_path_choices`, `placement_results` |
| Simulacros | `mock_exams`, `mock_exam_areas`, `mock_area_results` |
| CRM de clientes | `client_records`, `client_contacts`, `client_activities`, `client_tasks`, `client_usage_daily` |
| Ingreso de niños | `classroom_devices`, `kid_badges`, `kid_home_devices` |

Además: `courses` gana `learning_mode` y `level_band`; `enrollments`, `access_scope`; `order_items`, `section_id` y `assessment_id`. Un `MOCK_EXAM` ya no exige banco ni reglamento oficial. No modifica datos. **Si ya aplicaste la v16, ejecuta solo este archivo.**

Funciones: `app.topic_open`, `app.mock_open`, `app.mock_rank`, `app.device_kids`, `app.kid_from_badge`, `app.kid_from_home`.

`assessment_items.area_code` lleva el `id` del área (`mock_exam_areas.id`) cuando las preguntas se eligen una por una.

## 9. Pruebas de aceptación
- [ ] Una academia crea un curso con un tema de cada tipo de acceso, y un alumno nuevo ve abiertos solo los que corresponden.
- [ ] Aprobar un tema abre el siguiente sin recargar. Reprobarlo no.
- [ ] Pedir por la API el video, el archivo o la evaluación de un tema cerrado responde `402` o `403`, y no devuelve nada del contenido.
- [ ] Un tema pagado con Yape sigue cerrado hasta confirmar. Dos avisos iguales de la pasarela dan un solo acceso. Anular lo cierra y conserva el avance.
- [ ] Comprar tres temas y después el curso cobra solo la diferencia.
- [ ] Un simulacro con 2 aciertos de 4 puntos, 3 errores de 0.25 y 1 en blanco da 7.25.
- [ ] Publicar un simulacro con un banco sin preguntas suficientes se rechaza y dice cuál.
- [ ] La respuesta del puesto no contiene nombres, códigos ni puntajes de otros.
- [ ] Un prospecto ganado conserva sus notas en la ficha del cliente, con sus cuatro tareas.
- [ ] La conexión del aula no puede leer ninguna tabla `client_*` del CRM.
- [ ] Un niño de 3 años entra en menos de 10 segundos con la foto, sin ayuda.
- [ ] Con la tablet cerrada, el ingreso no muestra ni un nombre. Una foto de la tarjeta no sirve fuera del aula.
- [ ] La portada con video cumple la meta de 2.5 s en 4G.

## 10. Qué es simulado en el prototipo
Los pagos, los correos, WhatsApp, el porcentaje de uso de los clientes, los compañeros del puesto y de los resultados, los códigos de tablet y la cámara (se toca la tarjeta en vez de acercarla; el dibujo del código no es un QR real). Las preguntas, el puntaje, los descuentos, las condiciones de los temas, el nivel y las tareas del CRM sí se calculan de verdad, dentro de ese navegador.
