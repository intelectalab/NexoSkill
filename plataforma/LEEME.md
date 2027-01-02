# NexoSkill · Plataforma

El producto real. Se construye por paquetes. Hecho: **S01, proyecto nuevo**; **S02, base de datos e instituciones**; **S03, personas e ingreso**; **S04, aspecto y navegación**; **S05, cursos, contenido y matrículas**; **S06, preguntas y los 9 tipos básicos**; **S07, 12 tipos de lectura, idiomas y juegos**; **S08, 9 tipos para explorar y decidir, con la biblioteca de imágenes**; **S09, 10 tipos de matemática y ciencias**; **S10, cuestionarios, tareas y notas**; **S11, Practicar y Mi ruta**; **S12, participar, video y clases en vivo**; **S13, certificados, calendario, asistencia y paneles**; **S15, los tres niveles**; **S16, editor visual de láminas**; **S17, pantalla de kinder**; **S18, portadas y láminas de contenido**; **S19, insignias, retos e historial**; **S20, simulacros**; **S21, importar preguntas**; **S22, 17 tipos de ingeniería y salud** (ya están los 58), **S23, portal de familias**, **S24, comunicados, mensajes y agenda del día**, **S25, horarios y sedes**, **S26, roles, permisos y auditoría**, **S27, soporte y reclamaciones**, **S28, plantillas por tipo de institución**; **S29, catálogo y ventas**; **S30, cupones, paquetes y cuotas**; **S31, prospectos, web de ventas y blog**; **S33, pago en línea con Culqi**; **S34, academia y centro de capacitación**; **S35, probar gratis antes de comprar**; **S36, empresas cliente y sus trabajadores**; **S37, planes por mes con cursos a elegir**, y **S38, rutas que propone la institución**. En parte: **S14, salida a producción**; cómo instalarla, respaldarla y vigilarla está en [PRODUCCION.md](PRODUCCION.md).

## Encender
Solo hace falta Docker Desktop. Desde esta carpeta:

```powershell
docker compose up -d --build --wait
```

La primera vez descarga y prepara todo; las siguientes tardan segundos.

| Dirección | Qué es |
|---|---|
| http://nexoskill.localhost:5180 | La portada: desde aquí se entra a cada institución |
| http://nexoskill.localhost:5180/estado | Estado de los servicios |
| http://admin.nexoskill.localhost:5180 | Equipo de NexoSkill: instituciones y portada |
| http://DIRECCION.nexoskill.localhost:5180 | El aula de cada institución, por ejemplo `colegio-san-martin` |
| http://nexoskill.localhost:5180/DIRECCION | La misma aula, por ruta. También `/admin` |
| http://localhost:8180/horizon | Tareas en segundo plano, solo en desarrollo |
| http://localhost:8125 | Correos de prueba: aquí llegan todos, ninguno sale de tu máquina |
| `localhost:5440` | PostgreSQL, base `nexo`. Las claves locales están en `compose.yaml` |

Las tareas en segundo plano tardan hasta un minuto en aparecer como activas; es normal.

Abre las direcciones con Chrome, Edge o Firefox: resuelven solas las que terminan en `.localhost`.

## Entrar como equipo de NexoSkill
Nadie se registra solo. La cuenta se crea desde aquí, con tu correo y tu nombre; te pide una contraseña de 12 letras o más:

```powershell
docker compose exec app php artisan equipo:guardar correo@ejemplo.com --nombre="Nombre Apellido"
```

Al ingresar por primera vez vinculas una aplicación de autenticación en tu teléfono. Si cambias de teléfono, repite el comando con `--otro-telefono`.

## Entrar a una institución
1. En la administración, crea la institución y usa *Invitar administrador*.
2. Abre su correo en http://localhost:8125 y elige la contraseña con el enlace. Después vincula una aplicación de autenticación en tu teléfono.
3. Desde esa cuenta agrega docentes y alumnos, uno por uno o con una lista de Excel.

Un administrador entra siempre con su contraseña y con el código de su teléfono; docentes y alumnos, solo con su contraseña. Si pierde el teléfono, otro administrador lo quita en *Docentes › Administradores*; si no hay otro, el equipo de NexoSkill, con *Teléfono perdido*. En los dos casos le llega un correo para elegir otra contraseña.

Quien no tiene correo ingresa con su código y una clave temporal que muestra la pantalla una sola vez. Un menor de 14 años no entra hasta que se registra la autorización de su apoderado.

Las familias se crean en *Alumnos › Familias*. Cada una mira solo a los alumnos que el administrador le confirmó. En el código, una ruta con `person` a secas no deja entrar a una familia: tiene que nombrar `PARENT`.

Los mensajes entre familias y docentes están en el módulo `Messages`; la agenda del día y los avances por área, en `Kinder`. Las pestañas de kinder solo salen en los cursos de ese nivel.

Apagar sin perder datos: `docker compose down`.

## Probar

```powershell
docker compose exec app composer lint
```
```powershell
docker compose exec app composer test
```
```powershell
docker compose exec web npm run lint
```
```powershell
docker compose exec web npm test
```

Las pruebas de matemática están en `services/math-evaluator` y corren en GitHub con cada cambio. En tu equipo, con Python 3.12: `pip install -r requirements-dev.txt` y `pytest` en esa carpeta. Después de cambiar algo ahí: `docker compose up -d --wait --build math`.

Las pruebas del servidor usan una base aparte, `nexo_test`, que se borra y se crea en cada ejecución. No corras dos a la vez.

## Base de datos
- El esquema está en `database/sql`, en SQL. Una migración aplicada no se edita: el cambio va en un archivo nuevo, con su migración.
- Migrar: `docker compose exec app php artisan migrate --database=pgsql_owner`. Al final corre `99_guardia.sql`, que falla si una tabla quedó sin proteger.
- **La base separa las instituciones, no solo el código.** `TenantContext` le dice cuál es la de cada petición, y sin eso no muestra nada. Para una tarea en segundo plano, usa `runForTenant()`.

| Conexión | Para qué |
|---|---|
| `pgsql` | Todo lo de una institución. La aplicación se detiene si entra con otro rol |
| `pgsql_platform` | Solo el módulo `Platform`: ve todas las instituciones |
| `pgsql_owner` | Solo migrar |

Si tu base es anterior a S02, ejecuta una vez:

```powershell
docker compose exec db sh /docker-entrypoint-initdb.d/01-roles.sh
```

## Niveles
- La portada se edita en la administración, en *Portada*. Sin guardar nada, se ve la de `Platform/Domain/Landing.php`. Muestra las instituciones activas que tengan marcado *Mostrar en la portada*; las demás abren igual con su dirección.
- *Iniciar sesión*, en la portada, busca la institución por su nombre o su dirección y abre la entrada de cada una. El mensaje y la foto de esa entrada los pone su administrador en *Apariencia*; sin escribir nada, se ve el texto de su nivel (`welcome` en `institution/texts.ts`). Sin foto, lleva el dibujo de su tipo (`ui/Scene.tsx`), en tonos del color de la institución.
- Una institución abre por subdominio y por ruta. `InstitutionPath` traduce la segunda a la primera antes de las rutas; en la interfaz, todo enlace propio pasa por `hrefOf` (`frontend/src/router.ts`).
- La portada y la administración general son neutras a propósito: su color es `NEUTRAL`, en `theme/palette.ts`, y no se elige.
- La primera vez que entra el administrador de una institución ve *Crea tu sitio* (`institution/Setup.tsx`): tipo, logo, color, diseño y bienvenida. `tenant_settings.setup_at` dice si ya pasó por ahí; vuelve a abrirlo desde *Apariencia*. Los colores del logo se leen en el navegador (`theme/fromLogo.ts`).
- Hay tres diseños (`tenant_settings.style`): `COVER`, cuaderno; `CLEAN`, claro, y `FORMAL`. Van en `data-style`; las clases `flat:` y `clean:` son para lo poco que no se resuelve con valores.
- Al pie de cada elemento, el alumno pasa al siguiente y, al cerrar una sección, a la próxima (`courses/StepNav.tsx`; el orden está en `courses/steps.ts`).
- Una institución es `KINDER`, `PRIMARY`, `SCHOOL`, `HIGHER`, `ACADEMY`, `CENTER` o `COMPANY` (`tenant_settings.level`), y un curso puede usar otro (`courses.level`; vacío es el de la institución).
- La interfaz pone el nivel en `data-level` y `index.css` cambia los valores: letra, tamaños, colores y formas. Casi ningún componente pregunta en qué nivel está. Los colores están también en `theme/palette.ts`, y una prueba revisa su contraste.
- La excepción es la pantalla de los niños (`frontend/src/kids`): la ve el alumno cuyos cursos son todos de kinder (`child` en `/session`). Lo que puede llevar un curso de kinder está en `ItemType::isForChildren()`, y lo demás no se muestra.
- Con el ingreso por dibujo la sesión solo llega a sus cursos y a sus archivos (`Authenticate`). Si agregas una ruta que un niño necesita, permítela ahí. El ingreso abierto de cada sección está en `classroom_doors`.

## Archivos
Se guardan en `storage/app/files`, fuera de la carpeta pública y con un nombre que no es el original. Antes de entregarse pasan por el antivirus (ClamAV, el servicio `antivirus`), que tarda unos minutos en encender la primera vez. Se descargan con un enlace firmado que vence en 10 minutos y solo le sirve a quien lo pidió.

Hay un tope por día para cada persona (300 MB un alumno, 3 GB el personal) y el espacio del plan de cada institución; por encima está el techo del servidor (50 GB, `INSTITUCION_GB` en producción), que debe superar al plan más grande que se venda. Lo que entregan los alumnos no cuenta en el plan, pero sí en ese techo, que detiene solo al personal. Lo que se subió y nadie llegó a usar se borra solo cada madrugada. Si agregas una tabla que guarda archivos, inclúyela en `app.files_unused`: si no, se borrarían.

## Cursos
No hay botón de publicar: un curso está visible u oculto. Visible, cada cambio saca solo una foto (`course_versions`), que es lo que ven los alumnos; lo que está a medio escribir sigue como lo veían, o no aparece. Oculto, `published_version_id` queda vacío y nadie lo encuentra; el personal sigue leyendo la última foto (`LastVersion`). Las condiciones (fechas, orden, «después de») se comprueban cada vez que el alumno abre algo.

## Preguntas y actividades
- Hay un banco general por institución y uno por curso; se crean solos. Una pregunta del general se usa en un curso sin copiarla.
- Lo que ve el alumno (`prompt_json`) y la respuesta (`question_version_secrets`) se guardan aparte. El navegador recibe la respuesta recién cuando la pregunta se cierra.
- Una versión publicada no cambia. Editarla crea otra, y los intentos conservan la suya.
- Una *Actividad* es un elemento del curso con hasta 20 preguntas. Da dos oportunidades por pregunta, con una pista en medio, y se puede repetir. Es para practicar: no cuenta para la nota.

Juegos (memoria, tarjetas y contrarreloj):
- Cada jugada va al servidor, que lleva el tablero en `game_states` y mide el tiempo. El navegador recibe solo lo que ya se destapó. Se juegan una vez por intento.
- En la vista previa no se guarda nada: el navegador manda todas las jugadas y el servidor las repite.

Audio:
- El de una pregunta lo sube o graba el docente. Sus ejemplos no traen archivo: los lee la voz del navegador, y para publicar hay que poner un audio propio.
- La grabación de un alumno la oyen él y los docentes de su curso, nadie más. Cada una sirve para una sola respuesta. El docente la oye y la califica en *Por calificar*.
- Un navegador solo da el micrófono con HTTPS o en `localhost`.

Imágenes de las preguntas:
- Viven en la biblioteca de la institución, que ve todo su personal. Cada una guarda qué se ve, autor, licencia y fuente: sin eso, la base no la acepta. Al alumno le llega con su autor a la vista.
- La cambia o la borra quien la subió o un administrador. Si ya está en una pregunta, no se borra.
- En el contenido de una pregunta, una imagen va siempre en la clave `image` como `{id, ratio}`. `QuestionImages` revisa que exista y le agrega el enlace al mostrarla.
- Las figuras del enunciado van en `prompt_json.figures`, hasta 4. `[[figura 1]]` dice dónde va cada una; sin esa marca, va debajo del texto. El caso que comparten varias va en `prompt_json.case`.
- Cómo se muestran las opciones (fichas o lista) lo decide `questions/presentation.ts` al dibujarlas: no se guarda.
- Los dibujos de los ejemplos están en `frontend/src/questions/samples`. Sirven para probar un tipo, no para publicar.

Lámina interactiva (`board`):
- El editor está en `frontend/src/questions/board`. La pregunta guarda el nombre de cada dibujo y fondo, no el archivo.
- Agregar un dibujo: un SVG propio de 100 × 100 en `board/drawings`, con su nombre en inglés, y su línea en `catalog.ts`. No se quita ni se renombra uno que ya se usó.
- La portada (`courses.cover`) y las láminas de un curso (`SLIDES`) usan el mismo editor con `still`: nada se toca. Los cursos las revisan por `Questions\Application\Contracts\Scenes`. Sus plantillas están en `board/lookOnly.ts`.
- El alumno recibe qué puede tocar o mover, nunca cuáles son las correctas. Dos cosas iguales valen lo mismo.

Matemática y ciencias:
- El docente escribe una fórmula como texto, `(x+1)^2/3`, y se ve dibujada al instante. Dentro de un enunciado va entre comillas invertidas, o en LaTeX entre `\(` y `\)`: así llegan las de Moodle, y `LatexFormula` las dibuja sin pasar por HTML. `readFormula.ts` solo la dibuja: quien la calcula y la compara es el servicio de Python.
- El editor visual de fórmulas está en `ui/formula/` (MathLive, con `import()`: pesa y solo se pide al usarlo). En un texto se guarda LaTeX, con las variables en `\var{P}`. La respuesta de un alumno viaja como `\(…\)`, y `LatexToLine::sentence` la pasa a la escritura en línea en el servidor; si no puede, el intento no se gasta. Para un campo de fórmula del docente, `POST formulas/line` hace esa misma conversión. En producción necesita `style-src-attr 'unsafe-inline'`, ya puesto en el `Caddyfile`: pruébalo con la imagen de producción, porque en desarrollo no hay política.
- Con variables, al guardar se eligen y se resuelven hasta 50 combinaciones (30 en un circuito), y quedan con la clave. La semilla de cada alumno elige una: la misma semilla da siempre los mismos números (`Variants`).
- El servicio solo atiende con `MATH_TOKEN`, que va igual en `.env` y en `compose.yaml`. Uno distinto y secreto por servidor.
- Si el servicio no responde, la petición termina en 503 y no se guarda nada: el alumno conserva su intento. Un número, una balanza o un circuito numérico se corrigen sin él.
- Un tipo que lo necesita implementa `Calculated`. Nunca se evalúa el texto de nadie en PHP, en el navegador ni con `sympify`.
- Un circuito lo resuelve `circuits.py`. El docente nunca escribe la respuesta, y no se publica uno sin solución.

Agregar un tipo de pregunta:
1. En el servidor, una clase en `app/Modules/Questions/Domain/Kinds` y su línea en `KindCatalog`. Si es un juego, implementa `Game`. Una migración marca `has_builder` en `question_kinds`.
2. En la interfaz, un archivo en `frontend/src/questions/kinds` y su línea en `index.ts`. Los juegos usan `defineGame`.
3. Sus casos en `tests/Unit/KindsTest.php` y en `questions.test.tsx`.

## Cuestionarios, tareas y notas
Cuestionario:
- El tiempo lo cuenta el servidor desde que el alumno empieza. Recargar retoma el mismo intento, con lo guardado y el tiempo que de verdad queda. Si se acaba, se entrega solo: la tarea `CloseQuizzes` corre cada 15 segundos.
- Cada respuesta se guarda sola y se corrige al entregar. Entregar veinte veces a la vez da un solo resultado. Si el servicio de matemática no responde, el intento queda en revisión y se corrige después: nunca se vuelve cero.
- Los juegos y los casos por pasos no entran, porque dicen al momento si acertó.

Tarea: texto o archivos de hasta 25 MB, con plazo. Tarde puede no aceptarse, aceptarse o descontar un porcentaje por día empezado. El docente califica o devuelve para corregir.

Notas:
- Se guardan en porcentaje. Solo `GradingScale` las convierte a la escala, y solo `CourseGrade` calcula el promedio. Si una pantalla necesita una nota, se la pide a ellos.
- Cambiar una nota a mano exige un motivo. Se inserta en `gradebook_overrides` o `grade_overrides` junto con la anterior; nada se edita ni se borra.
- El administrador elige la escala de la institución en *Cursos*. Un curso puede usar otra. Pesos y grupos están en la pestaña *Evaluaciones*, y el alumno los ve al guardar.
- Un cuestionario o una tarea con entregas no se puede quitar del curso.

## Practicar y Mi ruta
- Las dos pantallas salen de `LearningMap::show`. Si una necesita un dato del avance, se agrega ahí: así nunca dicen cosas distintas.
- Una práctica trae hasta 5 preguntas de un nivel: primero las que falló, después las que nunca vio y al final las más antiguas. Quien vuelve sigue la que dejó.
- Un nivel se domina con dos aciertos seguidos a la primera. Fallar lo deja *por repasar*. Acertar con la pista no lo domina, pero tampoco quita lo ganado. La regla está en `LevelState`.
- Una pregunta fallada queda en *Errores por repasar* hasta acertarla dos veces seguidas a la primera.
- Los temas de sus cursos entran solos a *Mi ruta*. Los del banco general los agrega el alumno.
- No se practican los juegos, lo que califica el docente, lo marcado *Solo para evaluar* ni lo que está en un cuestionario, aunque sea un borrador.
- La práctica no cambia ninguna nota ni el avance del curso. La racha usa el día de la institución (`tenant_settings.timezone`).

## Participar, video y clases en vivo
- Los paquetes SCORM viven en `Modules/Scorm`. Se abren en `CONTENT_URL`, un dominio aparte: la página del aula nunca ejecuta su código. `resources/scorm/puente.js` les ofrece la API de SCORM y conversa por mensajes con `frontend/src/scorm/Viewer.tsx`, que comprueba el origen y el marco. El servidor vuelve a filtrar lo que llega (`Domain/Tracking`). Reemplazar un paquete crea otro; quien ya empezó termina con el suyo.
- Duplicar un elemento o una sección y traer de otro curso pasan por `CopyContent`; copiar el curso entero, por `CopyCourse`. Los dos usan `CopyItems`. «Ver como alumno» se arma en la interfaz (`courses/asStudent.ts`) con las reglas de cierre de `LearnerCourse`: si cambian allí, cambian aquí.
- Foro, muro, elección, encuesta, glosario, video y clase son elementos del curso. Lo que el docente configura pasa por `SharedItems`; a quién se le abre cada uno lo decide `Rooms`. Quien no está matriculado recibe un 404.
- Un voto entra solo por `app.choice_vote()`: bloquea el cupo y deja un voto por persona aunque la petición se repita.
- En una encuesta anónima se guarda quién respondió por un lado y las respuestas por otro, sin nada que las una. El docente ve resultados desde 3 respuestas.
- En el muro y el glosario, lo del alumno espera la revisión del docente, salvo que la apague. El estado lo pone la base.
- Cada mensaje lleva una clave creada en el navegador: reintentar no lo publica dos veces. El límite es de 10 por minuto por persona.
- Un video es de YouTube, Vimeo, Bunny o un archivo `.mp4` o `.webm` en otro sitio; aquí no se guarda ninguno. El reproductor carga cuando la persona toca el botón, y la pregunta va debajo: YouTube no permite poner nada encima.
- Las preguntas del video salen del banco y se corrigen en el servidor, como las demás. No cuentan para la nota.
- El enlace de una clase nunca viaja en los datos del curso: el servidor redirige al entrar, desde 10 minutos antes hasta 60 después. Cambiar la hora o el enlace vale al instante, sin publicar. Queda anotado quién entró, no cuánto se quedó.
- Un elemento donde ya participaron se oculta, pero no se quita.

## Certificados
- El docente lo activa en la pestaña *Certificado* del curso. Sale solo cuando el alumno termina lo obligatorio y, si se pide, aprueba. `Issuer` decide las dos cosas: qué le falta a alguien y cuándo se le da.
- Para el certificado, lo que no entregó vale cero. Si algo espera al docente, el certificado también espera.
- La base guarda uno solo vigente por alumno y curso, y no deja cambiar lo que dice. Uno equivocado se anula con un motivo y se da otro.
- `/certificado/CODIGO` lo abre cualquiera, sin cuenta. Uno anulado lo dice, sin contar el motivo. Descargarlo es imprimir esa página: el navegador la guarda en PDF.

## Calendario, asistencia y avisos
- El calendario reúne lo que ya tiene fecha en cada módulo y los eventos que alguien escribe. No copia nada: si cambia un plazo, cambia ahí.
- La asistencia la confirma el docente. En una clase en vivo se sugiere a quienes abrieron la sala. Tarde cuenta como asistir; una falta justificada no cuenta.
- Un aviso se crea solo en `Notifier`, a partir de un evento. El correo respeta lo que eligió cada persona, no lleva la nota y de 8 de la noche a 8 de la mañana espera, en la hora de la institución.

## Avance y riesgo
- `FollowUp` arma una sola lista de personas; cada cifra cuenta esa misma lista. Si agregas una cifra, sácala de ahí.
- Llama la atención quien pasa 10 días sin entrar, avanza menos de 35 % o tiene promedio desaprobado. Los primeros 10 días desde su matrícula no cuentan.
- Un docente ve solo a los alumnos de sus cursos; el administrador, a todos.

## Pago en línea
Cada institución conecta su cuenta de Culqi en *Ventas › Precios y cómo pagar*. No hay llaves en `.env`.

- La pasarela es una clase, `Sales/Infrastructure/Culqi.php`. Otra se agrega cumpliendo `Sales/Domain/OnlineGateway.php`.
- Todo cobro se escribe en `online_payments` antes de pedirlo. Si no llega la respuesta queda en `SENT`, y la tarea `CheckOnlinePayments` averigua cada 5 minutos si se cobró. Nunca se repite un cobro solo.
- Las llaves `test` solo hacen el pago de prueba de la institución: no pagan órdenes.
- El programa de Culqi corre únicamente en `/catalogo/pagar/…` y `/ventas/prueba-de-pago`. Esas dos páginas tienen su propia política de seguridad en `docker/prod/Caddyfile`, así que se abren y se dejan con un enlace común (`<a>`), nunca con `Link` ni `navigate`.
- Para probar sin una cuenta de Culqi, pon en `CULQI_URL` la dirección de un servidor tuyo que responda como su API. En producción no se define.

## Correos y tareas en segundo plano
Un correo se anota en `outbox_events` dentro de la misma transacción que lo causa (`Outbox::add`) y sale después. Si falla, se reintenta hasta 8 veces.

Si agregas una dependencia de la interfaz, `docker compose restart web` la instala.

Las tareas no leen los cambios de código solas. Después de tocar algo que corre en segundo plano:

```powershell
docker compose restart horizon programador
```

## Dónde está cada cosa
- `app/Modules/<Modulo>`: el servidor, por módulos. Uno usa a otro solo por `Application/Contracts` o `Domain/Events`; una prueba lo vigila.
- `frontend/`: la interfaz en React. Los colores salen de `src/index.css` y `src/theme`; el de cada institución se ajusta solo para que se lea. Letras: Sofia Sans en todo, Baloo 2 para los niños y Playwrite PE solo para lo que anota el lapicero rojo (`src/ui/Pen.tsx`), que aparece al corregir y nunca de adorno. Los menús de cada rol están en `src/institution/menus.ts`, y una prueba (`menus.test.ts`) los compara con los aprobados.
- `services/math-evaluator/`: corrige fórmulas y resuelve circuitos. Solo se alcanza desde dentro.
- `app/Shared/Tenancy`: de qué institución es cada petición.
- `app/Modules/Identity`: ingreso, contraseñas, personas y carga por lista.
- `app/Modules/Files`: subida, antivirus y descarga de archivos.
- `app/Modules/Courses`: cursos, publicación, avance, matrículas y secciones de alumnos.
- `app/Modules/Questions`: bancos, tipos de pregunta, corrección, intentos y cuestionarios.
- `app/Modules/Assessment`: tareas, notas, pesos y escalas.
- `app/Modules/Practice`: práctica por niveles, errores por repasar y *Mi ruta*.
- `app/Modules/Participation`: foro, muro, elección, encuesta, glosario, video y clases en vivo.
- `app/Modules/Certificates`: cuándo se da un certificado, su anulación y su página pública.
- `app/Modules/Rewards`: puntos, retos con premio e insignias que se entregan solas.
- `app/Modules/MockExams`: simulacros por áreas, con su puntaje y su puesto. El intento usa el motor de los cuestionarios.
- `app/Modules/Agenda`: calendario y asistencia.
- `app/Modules/Notices`: avisos, anuncios y sus correos.
- `app/Modules/Reports`: *Avance y riesgo* y el informe de cada curso.
- `app/Modules/Platform`: instituciones, equipo de NexoSkill, estado de los servicios y avisos de fallas (`plataforma:vigilar`).
- `docker/` y `compose.yaml`: el entorno de desarrollo. `docker/prod` y `compose.prod.yaml`: el de producción.
