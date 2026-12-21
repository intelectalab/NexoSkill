# NexoSkill · Especificación Maestra v21

Reemplaza por completo a la v13. **Todo lo descrito aquí entra en una sola entrega: no hay fases.**
Ante una contradicción mandan, en este orden: `database/sql/` → este documento → los demás → el prototipo.

**Stack:** Laravel 12 · PHP 8.4 · PostgreSQL 17 con RLS · Redis, Horizon y Reverb · React 19 + TypeScript + Vite + Tailwind · TipTap + MathLive · Python 3.12 + SymPy (servicio interno).

---

## 1. Qué es NexoSkill

**Un campus virtual completo, como Moodle, con actividades más interactivas**, para Perú (precios en soles) y LATAM. Tiene cursos, materiales, SCORM, tareas, cuestionarios, foros, libro de notas, roles, matrículas, insignias, certificados y reportes (`docs/18`). Encima suma 62 tipos de actividad, práctica por niveles, exámenes con valores distintos por alumno y creación con IA. Incluye su propia web de ventas con blog y CRM (`docs/19`). Su dominio es **nexoskill.com**; cada institución entra por `{institucion}.nexoskill.com` o por su propio dominio.

**NexoSkill le vende a la institución, no al alumno.** Al contratar, cada institución recibe una **plantilla** según su tipo: jardín, colegio, academia, centro de capacitación, universidad o empresa. La plantilla define cómo entran sus alumnos (los matricula, les vende o les asigna), qué ven al entrar y con qué palabras (`docs/22`). También puede funcionar **junto a un Moodle** que la institución ya tiene. Es un producto independiente que reutiliza módulos ya construidos en Capacita360. Ver `docs/11`.

### 1.1 Usuarios

| Perfil | Qué hace |
|---|---|
| **Alumno escolar** | Ruta visual, pistas, racha, insignias. Puede entrar con código de alumno, sin correo |
| **Alumno preuniversitario** | Simulacros con la fórmula oficial, proyección de ingreso, recuperación de errores |
| **Alumno de ingeniería** | Ejercicios paramétricos y simbólicos, teclado matemático, entrada desde Moodle |
| **Alumno de medicina** | Casos clínicos ramificados, imágenes con capas, preparación ENAM |
| **Estudiante de una academia** | Compra un plan o un skill **a la academia**, elige sus temas y arma su ruta |
| **Niño de 3 a 11 años** | Juegos con dibujos y voz, sin leer. Su familia ve el avance (`docs/14`) |
| **Trabajador de una empresa** | Cursos, evaluación y certificados |
| **Docente** | Crea, importa, asigna, dirige el Aula en Vivo y revisa resultados |
| **Coordinador** | Administra sedes, cursos, usuarios, apoderados, Moodle y analítica |
| **Apoderado** | Ve el avance, la asistencia y la agenda de sus hijos vinculados, confirma comunicados y escribe a la docente |
| **Superadmin** | Opera la plataforma: instituciones, planes, catálogo. Vive en `platform_admins`, con su propio ingreso y MFA |

Cada cuenta pertenece a **una** institución y puede tener varios roles en ella. Quien estudia en dos tiene dos cuentas, aunque use el mismo correo.

### 1.2 Fuera de alcance
Aplicaciones nativas (la web es instalable como PWA), H5P, **transmisión de video propia** (las clases ocurren en Zoom, Meet o Teams), grabación de cámara o pantalla en exámenes, planillas, importar exámenes de Wiris y química con estructuras moleculares. La IA crea borradores; **nunca publica sola**. Las imágenes siguen la regla de `docs/29` §8: biblioteca para los diagramas técnicos, generación para la ilustración narrativa.

---

## 2. Niveles de complejidad

El nivel describe la **exigencia mental de la pregunta**, no el tipo de actividad. Un `hotspot` puede ser N1 (ubicar el ventrículo izquierdo) o N4 (ubicar la lesión en una radiografía). Lo asigna el autor.

| Nivel | Nombre | El alumno debe |
|:-:|---|---|
| N1 | Exploración | Recordar y comprender |
| N2 | Aplicación | Aplicar una regla en un paso |
| N3 | Análisis | Encadenar pasos y elegir procedimiento |
| N4 | Diagnóstico | Evaluar un caso complejo y justificar |
| N5 | Maestría | Resolver bajo condiciones reales de examen |

Tres llaves distintas e independientes controlan el acceso:
1. **Nivel:** `question.complexity_level` ≤ nivel efectivo del alumno.
2. **Módulo:** algunas funciones exigen un módulo del plan (`clinical`, `live_arena`, `lti`…), sin importar el nivel.
3. **Categoría de consumo:** cada tipo de pregunta pertenece a Esencial, Visual, Cálculo o Voz y revisión, y el plan define cuáles puede **crear** el docente. La IA es la quinta categoría. Ver `docs/10`.

---

## 3. Planes

> **Quién cobra.** §3.2 es lo que NexoSkill cobra a la institución. §3.1 es un **ejemplo** de lo que una academia puede cobrar a sus estudiantes: cada una pone sus planes, precios y cupos (`docs/22` §3.3). En este documento, «B2C» significa *estudiante que le paga a su academia*.

Los precios B2C incluyen IGV. Los precios y cuotas se guardan en `learner_plans` (lo que paga el alumno) y en `plans` con `plan_entitlements` (lo que paga la institución), nunca en el código.

### 3.1 Ejemplo de planes de una academia (B2C)

| Código | Plan | S/ mes | Niveles | Límites | Incluye |
|---|---|:-:|:-:|---|---|
| `B2C_FREE` | Gratuito | 0 | N1–N2 | 15 preguntas/día · 3 temas activos | Diagnóstico inicial, ruta propia, flashcards, insignias |
| `B2C_SCHOOL` | Escolar / Básico | 15 | N1–N3 | 10 fotos · 50 páginas de apuntes | Práctica ilimitada, cuaderno de errores, foto y apuntes propios |
| `B2C_PRE` | Preuniversitario | 25 | N1–N4 | 100 consultas al tutor · 20 fotos · 100 páginas | Simulacros oficiales, proyección, paramétricas, Tutor IA |
| `B2C_UNI_MED` | Universitario / Medicina | 39 | N1–N5 | 300 consultas · 40 fotos · 200 páginas | Casos clínicos, simbólico, certificados |
| — | Compra de un banco | 19–49 | Los del banco | 6 meses | Pago único, sin renovación |

Las cuotas son mensuales y no se acumulan. **No se ofrece "Tutor IA ilimitado"**: cada consulta tiene un costo real.

### 3.2 B2B

| Código | Plan | S/ mes | Alumnos | Niveles | Módulos |
|---|---|:-:|:-:|:-:|---|
| `B2B_PILOT` | Piloto | 0 (30 días) | 50 | N1–N3 | 1 curso, importador, constructor |
| `B2B_STARTER` | Inicial | 290 | 150 | N1–N3 | + bancos privados, actas |
| `B2B_PRO` | Profesional | 590 | 400 | N1–N4 | + simulacros, portal de apoderados, Aula en Vivo, analítica por sede y grado |
| `B2B_BUSINESS` | Business | 1,190 | 1,000 | N1–N4 | + Moodle LTI, SCORM, 200 créditos básicos de IA al mes |
| `B2B_ENTERPRISE` | Enterprise | desde 2,400 | 1,001 o más | N1–N5 | + casos clínicos, certificados, marca blanca, 1,000 créditos básicos de IA al mes, SLA |

**Por consumo** (propuesta; se cambia en `plan_cost_categories`, sin programar):

> **El Tutor IA no depende del plan.** Decisión del 17/12/2026: está disponible en todos, incluido el Piloto, y **la institución paga lo que sus alumnos consumen**, como bolsa en `quota_overrides.tutor`. Antes estaba solo en Business, y eso lo dejaba fuera del alcance de la academia o el colegio que más lo necesita. Las protecciones de §4.9 son obligatorias: sin ellas, el consumo de los alumnos puede vaciar la bolsa de la institución en días.

| | Piloto | Inicial | Profesional | Business | Enterprise |
|---|:-:|:-:|:-:|:-:|:-:|
| Esencial y Visual | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cálculo: variables, unidades, simbólico | | | ✓ | ✓ | ✓ |
| Voz y revisión | | | ✓ | ✓ | ✓ |
| Sugerencia de nota | | | ✓ | ✓ | ✓ |
| **Tutor IA y corrección por foto** | ✓ | ✓ | ✓ | ✓ | ✓ |
| Crear con IA (gasta créditos) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Alumnos rindiendo a la vez | 25 | 50 | 100 | 200 | 500 o más |

Una facultad con Cálculo, Moodle y hasta 200 a la vez corresponde a **Business**. `B2B_PILOT` es un periodo de prueba de `Billing`, no un plan aparte.

- **Alumno activo:** respondió al menos una pregunta en el mes calendario. Al 100% del límite se avisa al coordinador; al 110% no se admiten alumnos nuevos. Nunca se corta a quien ya está estudiando.
- **Crear con IA se paga con créditos**, en cualquier plan (`docs/26`). Todos los planes traen créditos básicos cada mes; los adicionales se compran aparte.
- **WhatsApp se contrata aparte**, como bolsa mensual de mensajes (`quota_overrides.whatsapp`). Motivo y cálculo en `docs/07`.
- El plan institucional cubre a sus alumnos dentro de la institución. No da acceso a otras instituciones.

### 3.3 Cálculo del acceso (`EntitlementService`)

Para academias con skills elegidos, la regla completa es `app.skill_level()` (`docs/22` §4).

```text
nivel_efectivo(usuario, banco) =
   B2B:  nivel del plan de la institución
   B2C:  máximo entre
           - plan gratuito (N2)
           - plan de la suscripción ACTIVE o PAST_DUE dentro de los 3 días de gracia
           - access_grants vigentes sin banco (premios)
           - access_grants vigentes de ESE banco (compra única)
```

| Situación | Respuesta |
|---|---|
| B2C pide un nivel superior | `402 LEVEL_REQUIRES_UPGRADE` con el plan recomendado |
| B2C gratuito llega a 15 preguntas | `402 DAILY_LIMIT_REACHED` con `resets_at` |
| B2C gratuito agrega el 4.º tema | `402 PATH_TOPICS_LIMIT` |
| No alcanzan los créditos para crear con IA | `402 AI_CREDITS_REQUIRED`. Solo lo ve el personal |
| Se agota una cuota de IA | `402 QUOTA_EXHAUSTED` con `resets_at` |
| Alumno **institucional** sin nivel o módulo | `403 NOT_IN_INSTITUTION_PLAN`. No se le muestra un botón de pago |

El límite diario cuenta preguntas respondidas por primera vez, no reintentos. El diagnóstico inicial no consume límite. El día cambia a medianoche en la zona horaria del usuario.

---

## 4. Funcionalidad

Cada apartado indica el paquete de trabajo (`P##`, en `docs/05`) que lo construye.

### 4.1 Diagnóstico inicial · P10
- Un examen de 12 a 20 preguntas por banco o examen objetivo, con niveles N1 a N3 repartidos entre los temas.
- Resultado: dominio inicial por tema y propuesta de ruta con los 3 temas de mayor prioridad.
- Se rinde una vez por banco; puede repetirse a los 30 días.
- En B2C, completarlo valida la invitación de un referido. Solo se envía al CRM si la persona aceptó `MARKETING`.

### 4.2 Ruta propia · P11
1. El alumno explora especialidades y temas, agrega los que quiere y fija un nivel objetivo.
2. Practica en `SELF_SIMULATION`: sin nota oficial, con pistas, capas y tutor. Tiene un reintento por pregunta.
3. Marca **"Me falta profundizar"** cuando quiera y anota qué le falta.

| Estado | Regla |
|---|---|
| `QUEUED` | Agregado, sin práctica |
| `EXPLORING` | Tiene al menos una respuesta |
| `NEED_DEPTH` | Lo marcó el alumno, o dominio < 60% con 3 o más respuestas |
| `PROFICIENT` | Dominio ≥ 75% con 5 o más respuestas y un acierto N3 (o el nivel máximo del tema) sin pistas |
| `MASTERED` | Dominio ≥ 85%, aciertos en 2 o más días distintos y un acierto N4 (o el nivel máximo del tema) |

Una marca manual de `NEED_DEPTH` solo la quita el alumno o llegar a `PROFICIENT`. Al entrar en `NEED_DEPTH`, el sistema agrega las flashcards del tema al mazo, sube el tema en la Misión de Hoy y sugiere los prerrequisitos con dominio bajo.

### 4.3 Dominio, Misión de Hoy y semáforo · P11

**Dominio de un tema (0–100).** Se toman las últimas 10 respuestas definitivas, de la más reciente a la más antigua, con pesos 10, 9, 8…1:

```text
valor    = puntos obtenidos / puntos máximos  × (0.7 si usó pistas, 1 si no)
dominio  = 100 × Σ(peso × valor) / Σ(peso)  × min(1, respuestas / 5)
```

**Misión de Hoy:** `prioridad = (100 − dominio) × peso del tema en el examen objetivo`. El peso sale de `exam_skill_weights`. Si el alumno no tiene examen objetivo, todos los temas de su ruta pesan igual. La misión se arma con los 3 temas de mayor prioridad, los errores pendientes y las flashcards que vencen hoy.

**Semáforo:** `URGENTE` < 40 · `REFORZAR` 40–74 · `DOMINADO` ≥ 75.

### 4.4 Actividades interactivas · P06, P07
**62 tipos** nativos, sin H5P, construidos con 53 contratos. Los tipos 58 a 62, de razonamiento y psicotécnicos, son de la v21.1 y los construye P43. Los 15 originales están en `docs/03`; el catálogo completo, con su categoría y los 36 contratos nuevos, en `docs/10`. Los originales:

`single` · `multi` · `tf` · `drag_classify` · `drag_words` · `mark_words` · `order` · `match` · `hotspot` · `image_overlay` · `slider_lab` · `equation_builder` · `parametric_num` · `symbolic` · `branched_clinical`

Además: video interactivo desde YouTube, Vimeo, Bunny o un archivo, con preguntas sobre la línea de tiempo (`docs/20`).

### 4.5 Evaluaciones y notas · P10
- **Los parámetros completos, su equivalencia con Moodle, la vigilancia y los avisos están en `docs/09`**, que manda sobre este apartado.
- Modos: `SELF_SIMULATION`, `LESSON`, `PRACTICE`, `QUIZ`, `DIAGNOSTIC`, `EXAM`, `MOCK_EXAM`, `REWARD_QUIZ`, `ERROR_DRILL`, `DUEL`, `LIVE_ARENA`.
- Al iniciar, el servidor fija preguntas, orden, semilla y hora de cierre. Recargar la página retoma la misma sesión.
- **En modos evaluados no hay pistas, tutor ni capas que delatan la respuesta**, y el resultado aparece según `review_json`.
- El reloj es del servidor, con 5 segundos de tolerancia de red. Lo que no se respondió vale 0 y un job cierra las sesiones vencidas.
- Nota institucional sobre 20 con 2 decimales. Intento válido: el mejor, el promedio, el último o el primero.
- Un docente puede corregir una nota con motivo; queda en `grade_overrides` y se reenvía a Moodle.
- **Actas:** consolidado por sección en pantalla, `.xlsx` y PDF.

### 4.6 Simulacros y proyección de ingreso · P10
- Cada `exam_profile` guarda la fórmula (puntos por correcta, incorrecta y en blanco, por área), duración, vigencia y **enlace al prospecto oficial**. No se publica un perfil sin fuente.
- El alumno recibe el puntaje oficial además de la nota sobre 20.
- **Proyección:** con 3 o más simulacros del mismo perfil, se muestra el rango `promedio ± desviación` de los últimos 5 frente al último puntaje mínimo de la carrera: "por debajo", "en el rango" o "por encima". Es una **estimación**; nunca se muestra como probabilidad o promesa de ingreso.

### 4.7 Cuaderno de errores · P11
Guarda cada pregunta fallada y la resuelve con 2 aciertos seguidos en días distintos. "Solo mis errores" arma un simulacro de 10, 20 o 50 preguntas. Si hay menos pendientes, usa las que existan y lo dice.

### 4.8 Flashcards y modo manos libres · P11
Repetición espaciada tipo SM-2 con cuatro respuestas: Otra vez, Difícil, Bien, Fácil. El modo manos libres lee la tarjeta en voz alta y acepta la respuesta por voz donde el navegador lo permite; si no, usa botones grandes. La voz también lee enunciados para Primaria.

### 4.9 Tutor IA · P15
- Responde solo con el enunciado, la explicación aprobada y la ficha del tema. No recibe datos personales.
- Guía con preguntas. No entrega la respuesta antes de que el ítem esté cerrado.
- Fuera de ese material responde que el dato no está en el contenido aprobado (`OUT_OF_SCOPE`) y no descuenta cuota.
- El alumno puede reportar una respuesta. Los reportes llegan al autor del contenido.
- **Reduce el riesgo de error, no lo elimina.** La interfaz lo advierte, y en Medicina indica que es material de estudio, no orientación clínica.

**Quién paga y cómo no se dispara.** La institución compra una bolsa (`quota_overrides.tutor`) y paga lo que consumen sus alumnos. Como quien gasta no es quien paga, estas cinco protecciones son obligatorias:
1. **Tope por alumno y mes**, que fija la institución. Por omisión, 40 consultas.
2. **Contador visible para el alumno**: cuántas le quedan este mes, antes de preguntar.
3. **Aviso a la institución** al 70% y al 90% de la bolsa, y al agotarse.
4. **Al agotarse la bolsa, el tutor se apaga y nada más se interrumpe:** practicar, los cursos y las evaluaciones siguen igual. Nunca se cobra automáticamente una bolsa nueva sin que la institución lo pida.
5. Una respuesta `OUT_OF_SCOPE` **no descuenta** ni de la bolsa ni del tope del alumno.

### 4.10 Estudia con tus apuntes · P15
Acepta PDF, PPTX (máx. 50 MB y 200 páginas) o un video de YouTube con subtítulos. Genera flashcards y preguntas de práctica, cada una con su página (o minuto). Son privadas, no entran al banco ni dan nota, y se rechaza todo ítem cuya cita no exista en el texto extraído. Un PDF escaneado sin texto se informa con claridad.

### 4.11 Corrección de procedimiento por foto · P15
1. El alumno sube la foto. Se eliminan los metadatos (EXIF).
2. La IA transcribe las líneas y **el alumno confirma o corrige la lectura**.
3. El sistema señala la primera línea con error y da una pista, sin la respuesta final. Las líneas algebraicas se comprueban también con SymPy.

Una foto ilegible no descuenta cuota. La imagen se borra a los 30 días.

### 4.12 Gemas, insignias y ligas · P13
Todo movimiento pasa por `reward_ledger`, que no admite duplicados.

| Motivo | Premio | Tope |
|---|---|---|
| Acierto al primer intento / con pista | 10 / 5 XP | Solo la primera vez que resuelve la pregunta en el día |
| Meta diaria cumplida | 10 gemas | 1 por día |
| Reto superado | XP y gemas del reto | **1 vez por reto**, aunque lo repita |
| Insignia | Gemas de la insignia | 1 vez |
| Duelo ganado / empatado | 15 / 5 gemas | 5 duelos premiados por día y 1 por rival |

Las gemas sirven para avatares y un protector de racha (máx. 2). **No se compran ni se canjean por dinero.** Ligas semanales de hasta 30 personas con 5 categorías; solo se ve el alias.

### 4.13 Duelos y grupos · P13
Cinco preguntas, mismas versiones y semillas para ambos. El retado tiene 24 horas. Gana quien acierta más; si empatan en aciertos, es empate. Los grupos tienen meta semanal de preguntas y no incluyen chat.

### 4.14 Aula en Vivo · P14
El docente abre una sala con PIN de 6 dígitos que caduca a las 3 horas, proyecta las preguntas y ve el avance. Los alumnos deben estar identificados. Meta: 200 alumnos por sala. Si el WebSocket cae, la respuesta viaja por HTTP y el alumno se reincorpora sin perder puntaje.

### 4.15 Portal de apoderados · P17
Acceso solo con vínculo verificado por la institución. Muestra racha, minutos, notas, temas por profundizar y próximas evaluaciones. No muestra conversaciones con la IA ni datos de otros alumnos.

### 4.16 WhatsApp · P17
Resumen semanal al apoderado y, si lo activa, alerta de racha al alumno de 14 años o más. Se envía mediante **ConexionPro360**, con plantillas aprobadas, consentimiento registrado y baja al responder `BAJA`. Con la bolsa agotada se usa correo. Sin envíos entre 20:00 y 08:00.

### 4.17 Constructor e importador · P08, P09
- **Editor:** enunciado con TipTap, fórmulas con MathLive y variables propias (`docs/15`).
- **Tareas:** entrega de archivos con la escala que elige el docente: base 10, base 20, letras u otra (`docs/17`).
- **Problemas de examen:** circuitos dibujados con valores variables, incisos con puntaje y ecuaciones diferenciales (`docs/16`).
- **Constructor:** tipo → contenido → vista previa y publicación. La vista previa usa el mismo componente que ve el alumno.
- **Con IA:** propone borradores que el motor comprueba y el docente aprueba (`docs/13`).
- **Importador:** `.docx`, `.xlsx`, `.csv` y Moodle XML. Nada se publica sin revisión. Una fila con error no bloquea a las demás.
- **Medicina:** una pregunta solo se publica si la revisó alguien distinto del autor.

### 4.18 Calidad del banco (psicometría) · P18
Cada noche, para versiones con **30 o más alumnos distintos**, usando su primera respuesta:
- **Dificultad (p):** proporción de aciertos. `TOO_EASY` si p > 0.92; `TOO_HARD` si p < 0.15.
- **Discriminación (D):** aciertos del 27% superior menos los del 27% inferior, según el puntaje total de la misma evaluación. `REVIEW_KEY` si D < 0.15.

Con 30 respuestas el dato es orientativo; con 100 es razonable. La pantalla muestra siempre el tamaño de la muestra y nunca despublica sola.

### 4.19 Moodle · P16
LTI 1.3 Advantage: ingreso único, elección de actividad (Deep Linking), envío de notas (AGS) y lista de alumnos (NRPS). Desde Moodle **5.2**. Sin Web Services REST ni tokens de administrador de Moodle. Además, el plugin `qtype_nexo` para usar las preguntas dentro del cuestionario de Moodle. Detalle en `docs/02` §7 y `docs/12`.

### 4.20 Cobros y comprobantes · P12
Módulos `Sales`, `Promotions` e `Invoicing` reutilizados, con Culqi. Detalle en `docs/02` §8.

### 4.21 Referidos y becas · P13
- Por cada 3 invitados **nuevos** que verifican su correo y completan el diagnóstico: 7 días de N5. Máximo 4 premios al año.
- Quien ya paga N5 recibe en su lugar un cupón de 25% para su siguiente pago.
- 30 días de racha: cupón personal de 20%, uno cada 6 meses.

### 4.22 Agenda · P11
Enlace iCal privado y revocable con misiones, repasos y evaluaciones. Sin datos personales en los eventos.

### 4.23 Certificados y SCORM · P19
- **Certificado** con código y QR al aprobar una evaluación que lo otorgue. La página pública solo muestra nombre, título, institución, nota, fecha y vigencia. El diseño no imita títulos oficiales.
- **SCORM 1.2, 2004 y xAPI** a través de Aptio SCORM. Un paquete SCORM corre en el navegador, así que **contendría las respuestas**: solo se exportan actividades de práctica, nunca exámenes.

### 4.24 Superadmin, CRM y catálogo · P20
- Instituciones, planes, contratos, consumo y suspensión.
- **Prospectos y ventas:** los módulos `Crm` y `B2b` reutilizados.
- **Catálogo compartido:** copia aprobada de un banco hacia otra institución, con registro de quién autorizó la licencia. Las instituciones nunca comparten filas entre sí.
- **Marca blanca:** logo, colores y dominio propio verificado.

### 4.25 Uso sin conexión · P21
Las flashcards y fichas descargadas funcionan sin internet y sincronizan después. **Las preguntas calificadas exigen conexión**: funcionar sin ella obligaría a enviar las respuestas al navegador. Si la red cae durante un examen, la respuesta escrita se conserva en el dispositivo y se envía al reconectar, dentro del plazo.

### 4.26 Exámenes completos · P23
Editor en cinco pasos, cuatro plantillas, excepciones por alumno, vigilancia en vivo, reserva de capacidad y revisión de respuestas abiertas. `docs/09`.

### 4.27 Academias, empresas y clases en vivo · P24, P25
Módulos según el tipo de institución, clases externas con asistencia, y cursos, ventas y certificados reutilizados. `docs/11`.

### 4.28 Creación con IA · P27
`docs/13`.

### 4.29 Estilo según el plan y modo infantil · P28
Cuatro ediciones (infantil, colegio, superior, empresa) con la marca del cliente encima. `docs/14`.

### 4.30 Campus virtual · P29
Cursos por secciones con índice, 13 tipos de elemento, condiciones, finalización, foros, libro de notas con historial, inscripción libre, insignias y reportes. `docs/18`.

### 4.31 Web de ventas, blog y prueba gratis · P30
Portada con actividades reales, planes, blog, formulario, tablero de prospectos y creación de la institución de prueba. `docs/19`.

### 4.32 Video interactivo · P31
Editor sobre la línea de tiempo, ocho tipos de pausa, reglas de avance y nota. `docs/20`.

### 4.33 Panel y administración · P32
Menú lateral por rol, panel con cifras, gráficos y pendientes que cada persona ordena, buscador, calendario único y los módulos de gestión: ventas, cuotas, comprobantes, cupones, familias, áreas, soporte, reclamaciones, auditoría y plataforma. `docs/21`.

### 4.34 Plantillas por tipo de institución · P33
Ingreso, inicio, menú, palabras y forma de recibir alumnos para jardín, colegio, academia, centro de capacitación, universidad y empresa. Aulas, agenda, avances, comunicados y mensajes con la familia; skills, planes y suscripciones de la academia; asignaciones de la empresa. `docs/22`.

### 4.35 El curso como centro y navegación simple · P34
Como en Moodle, evaluaciones, notas, participantes, banco, asistencia, certificado e informes viven dentro de cada curso. Afuera quedan el banco general, *Mis certificados*, *Por calificar* y el calendario. Menús cortos y práctica por niveles con botones. `docs/23`.

---

### 4.36 Accesos, dominios y aulas independientes · P35
En `nexoskill.com` entran solo el equipo del SaaS y los clientes. Cada cliente recibe un aula propia, con subdominio o dominio suyo, por donde entran sus alumnos. El cliente crea a sus usuarios, registra los pagos iniciales y, si quiere, cobra una mensualidad. El aula infantil funciona como las demás, con dibujos y voz. El docente crea material con IA en cualquier aula. `docs/24`.

### 4.37 Autoaprendizaje, simulacros, clientes e ingreso de niños · P36
La institución arma cursos a ritmo propio: cada tema es una caja que se abre gratis, al aprobar la anterior, pagando, o con una combinación. El alumno sigue una ruta o elige un curso según su nivel, y paga por tema, por curso o por plan. Docentes y administradores crean simulacros por áreas, con tiempo, descuento por error y puesto. NexoSkill lleva la ficha, la salud, las tareas y la renovación de cada cliente. Los niños entran de cinco formas, la más corta con un toque. La portada muestra un video. `docs/25`.

### 4.38 Créditos de IA y cursos creados con IA · P37
Cada plan trae créditos básicos y la institución compra adicionales a NexoSkill. Su personal los gasta al crear cursos completos, contenidos y preguntas. Se muestra el costo antes, se cobra solo lo entregado y nada se publica sin que una persona lo revise. `docs/26`.

### 4.39 Compartir, preguntas básicas y Mi ruta · P38
En todas las aulas, el docente comparte textos, archivos, videos y audios en un paso, y agrega recursos y actividades como en Moodle: carpeta, libro, elección, glosario y un muro donde también comparten los alumnos. Las preguntas básicas están a la vista, en una galería, dentro del banco, del cuestionario y del simulacro, y se responden tocando o arrastrando. En academias y centros, el alumno empieza en *Mi ruta*: sus temas, lo que le falta profundizar, retos con insignia, cuaderno de errores y práctica en dos paneles con segunda oportunidad. `docs/27`.

### 4.40 Sistema de diseño · P39
Tokens, componentes base y las cuatro ediciones obtenidas solo con tokens. El lenguaje gráfico de `SCHOOL` y `KIDS` es amigable: una acción por pantalla, aire, radios grandes, paleta corta, botones con peso y retroalimentación que ocupa espacio. `docs/29`.

### 4.41 Reconversión de banco · P40
Al importar, la IA propone convertir preguntas planas a tipos interactivos. La original nunca se pierde, nada se publica sin revisor y se aprueba por lote. `docs/28` §4.2.

### 4.42 Biblioteca de medios · P41
Diagramas por materia con fuente, licencia y atribución, y los formularios de `hotspot` e `image_overlay`. La IA busca en la biblioteca; **no genera imágenes**. `docs/28` §4.3.

### 4.43 Camino visual · P42
*Mi ruta* con un nodo por tema, junto a la lista. Mismos datos, misma consulta. `docs/28` §4.4.

### 4.44 Tipos de razonamiento · P43
Serie numérica, analogía, serie de figuras, matriz lógica y atención. Para razonamiento matemático y psicotécnicos de oposiciones. `docs/28` §4.5.

### 4.45 Ayuda, manuales y guías · P44
Centro de ayuda buscable por rol, ayuda contextual en las cinco pantallas que más cuestan, una guía imprimible de dos caras por rol y un recorrido de primeros pasos. `docs/28` §4.6.

### 4.46 Actas oficiales y reporte a UGEL · P45
Solo en `KINDER` y `SCHOOL`. Calificación por competencia en la escala literal `AD · A · B · C`, conclusión descriptiva de hasta 350 caracteres con sus reglas de obligatoriedad, y exportación llenando la plantilla que el colegio descargó del SIAGIE. **No hay integración con SIAGIE:** no tiene API pública y solo el directivo registra. `docs/28` §4.8.

### 4.47 Generador de reportes · P46
La institución arma sus propios reportes eligiendo base, filtros, columnas, agrupación y periodo; los guarda, los comparte por rol y los programa. Los de gestión vienen cargados como reportes guardados del mismo generador. Lee **vistas con RLS**, nunca tablas, y no existe ningún cuadro donde escribir consultas. Compartir un reporte no amplía el alcance de nadie, y **el docente no obtiene ningún número calculado sobre datos fuera de sus cursos**, ni siquiera un agregado de comparación. Una sola puerta de exportación: pantalla, `.xlsx` y PDF, con auditoría. `docs/28` §4.9.

## 5. Requisitos no funcionales

| Tema | Meta |
|---|---|
| Validar una respuesta (sin simbólica) | p95 < 150 ms medido en el servidor |
| Validar una respuesta simbólica | p95 < 300 ms en el servidor; el servicio SymPy, p95 < 100 ms |
| Carga | 300 alumnos rindiendo a la vez con p95 < 400 ms (1.5 veces el máximo previsto de 200) |
| Disponibilidad | 99.5% mensual (99.9% en SLA Enterprise) |
| Respaldo | Pérdida máxima 15 min; recuperación en 4 h; restauración probada cada mes |
| Accesibilidad | WCAG 2.2 AA. Toda actividad de arrastre funciona con teclado y con toques |
| Dispositivos | Desde 360 px de ancho; últimas 2 versiones de Chrome, Safari, Edge y Firefox |
| Idioma | Español de Perú; textos en archivos de traducción |

La red agrega su propia latencia: conviene alojar la aplicación en la región con menor retardo medido desde Lima.

---

## 6. Criterios de aceptación globales

1. **Aislamiento.** Dos instituciones con el mismo código de curso y un alumno compartido no ven datos cruzados. `database/tests/01_aislamiento.sql` pasa completo y como `nexo_app`.
2. **Secreto de la respuesta.** Ninguna respuesta de la API a un alumno contiene clave, retroalimentación, capa reveladora ni explicación antes de cerrar el ítem. Se verifica con los 50 contratos.
3. **Acceso.** Un alumno gratuito practica N1–N2, recibe `402` en N4 y lo mismo al llegar a 15 preguntas, incluso con 10 peticiones simultáneas.
4. **Cero duplicados.** 20 peticiones simultáneas de cierre producen una nota, un premio, una insignia y un envío a Moodle.
5. **Retos.** Superar 3 veces el mismo reto paga una sola vez.
6. **Matemática.** `(x+1)^2` y `x^2+2x+1` son equivalentes; `x^2+1` no. Una entrada maliciosa se rechaza sin ejecutarse.
7. **Profundizar.** Marcar `NEED_DEPTH` agrega flashcards, sube la prioridad y aparece en el panel.
8. **Duelos.** Ambos reciben las mismas 5 versiones y semillas; el premio se acredita una vez.
9. **Psicometría.** Con 60 alumnos simulados y una clave invertida, se marca `REVIEW_KEY`. Con 29 alumnos, `INSUFFICIENT`.
10. **Pago.** El mismo webhook recibido 3 veces activa un plan y emite un comprobante. Un monto alterado no activa nada.
11. **Moodle.** Ingreso, elección de actividad y nota comprobados en un Moodle real. Un `nonce` repetido se rechaza.
12. **Menores.** Un alumno de 13 años sin autorización registrada no puede activar su cuenta.
13. **Celular.** Las pantallas del alumno funcionan a 360 px sin desborde horizontal y con menú.

14. **Equivalencia con Moodle.** Un mismo cuestionario de 10 preguntas configurado en Moodle y en NexoSkill da la misma nota en los comportamientos diferido, inmediato, con reintentos y por certeza.
15. **Tiempo.** Con el equipo apagado, el examen se cierra a la hora y conserva lo guardado. La gracia deja entregar y no cambiar. Una excepción de 1.5 veces se respeta.
16. **Capacidad.** Con el límite lleno, quien ya rinde no nota nada y quien llega espera en cola sin perder tiempo.
17. **Unidades.** `12.5 kN` y `12500 N` son correctas; `12.5 N` falla con el mensaje de conversión; `12.5` avisa que falta la unidad y no consume intento.
18. **IA.** Un borrador sin clave, con fórmula inválida o división entre cero se descarta solo; si la segunda opinión no coincide, se marca «dudosa». Ninguno se publica sin revisor.
19. **Categorías.** Un docente del plan Inicial no crea un problema con unidades, ni por la interfaz ni por la API.
20. **Infantil.** Un niño de 4 años completa un mundo sin leer. No hay enlaces externos, compras ni chat. Al llegar al límite de tiempo, se detiene.
21. **Independencia.** Con Capacita360 apagado, todo funciona. Ninguna línea del código lo llama.
22. **Construir como en Wiris.** Un docente arma un problema con 3 variables, unidades y 2 errores típicos en menos de 10 minutos, sin escribir LaTeX (`docs/15`).
23. **Plugin.** En Moodle 5.2 y 5.3, una pregunta de NexoSkill funciona dentro del cuestionario: guarda sola, califica, se revisa, se recalifica, se respalda y se restaura. Con NexoSkill caído no se pone ningún cero.
24. **Problema de examen.** Un docente dibuja un circuito con fuentes dependientes, pide Thévenin y f(t), y cada alumno recibe otros valores con su respuesta calculada (`docs/16`).
25. **En casa y en la universidad.** Un mismo examen se configura para cada modalidad con un toque, y el desarrollo en papel llega al docente como Tarea.
26. **Tarea.** Un docente pide archivos, elige base 10, base 20 o letras, califica o devuelve, y el alumno ve la nota en esa misma escala (`docs/17`).
27. **Campus.** Un docente arma y publica un curso con video, SCORM, foro, tarea y cuestionario; un alumno lo termina, gana una insignia y recibe un certificado que se verifica sin cuenta (`docs/18`).
28. **Condiciones.** Una actividad cerrada no se abre ni por la API, y las condiciones no pueden formar un círculo.
29. **De visita a cliente.** Una persona llena el formulario, aparece en el tablero, prueba gratis con su marca y pasa a un plan pagado sin perder lo que hizo (`docs/19`).
30. **Sin inventos.** La web no muestra testimonios, clientes, cifras ni sellos que no estén cargados con su permiso.
31. **Video.** Un docente pega un enlace de YouTube, Vimeo o Bunny, coloca 5 preguntas en menos de 5 minutos y el alumno las responde sin que el video avance (`docs/20`).
32. **Pesos.** Un docente reparte la nota entre evaluaciones o por grupos, y el alumno ve cuánto vale cada una y cuánto necesita para aprobar (`docs/18` §5).
33. **Panel.** Cada rol ve al entrar lo que espera por él, con cifras iguales a las de las listas, y ordena sus tarjetas (`docs/21`).
34. **Módulos y permisos.** Lo que una persona no puede ver no aparece en el menú, el panel, el buscador ni la API.
35. **Plantillas.** Una institución de cada tipo queda lista al crearse y nadie ve opciones que no le sirven (`docs/22`).
36. **Venta de la academia.** El estudiante compra a la academia un plan o un skill; el cupo se respeta con peticiones simultáneas y NexoSkill no toca ese dinero.
37. **Jardín.** Niño, familia, maestra y dirección tienen su propio espacio. Ninguna pantalla ni respuesta de la API muestra un monto al niño; la familia ve solo la pensión, si el jardín la cobra por aquí.
38. **Todo en el curso.** Un docente nuevo crea un curso con cuestionario, tarea, certificado e inscritos sin salir de él y sin ayuda, en menos de 15 minutos (`docs/23`).
39. **Dos bancos.** Una pregunta propia de un curso no aparece ni se usa en otro; una del banco general sirve para todos y se corrige una sola vez.
40. **Simple.** Ningún menú de alumno, docente o familia pasa de 10 opciones, y nada está a más de 3 toques.
41. **Cada quien por su puerta.** Un alumno no entra por `nexoskill.com`, un cliente no ve el aula de otro y cada aula responde solo en su dirección (`docs/24`).
42. **Aula propia.** Un cliente nuevo tiene su aula lista, vacía y en su dirección en menos de 2 minutos, y conecta su dominio sin ayuda.
43. **Mensualidad.** Se emite una vez al mes por persona, la ve solo quien paga y entra a la cuenta de la institución. En jardines y colegios nunca corta el acceso.
44. **Jardín como las demás.** La maestra crea un curso con material de IA, un juego y una tarea, y el niño lo termina sin leer.
45. **Aprender solo.** Un alumno nuevo elige ruta o curso según su nivel, termina un tema gratis, aprueba, abre el siguiente y paga otro, sin ayuda de nadie (`docs/25`).
46. **Tema cerrado.** Nada del contenido de un tema cerrado sale del servidor, ni llamando directo a la API.
47. **Simulacro.** Un docente crea y publica uno de varias áreas en menos de 10 minutos, y cada alumno ve su puntaje por área sin ver el de otros.
48. **Cliente.** Un prospecto ganado pasa a cliente con su historia, sus contactos y sus tareas de los primeros 30 días. Ningún cliente en riesgo aparece sin la razón.
49. **Ingreso infantil.** Un niño de 3 años entra con un toque en la tablet de su aula. Sin tablet abierta, no se ve ningún nombre.
50. **Créditos.** Nadie gasta sin ver antes el costo, un fallo no cuesta nada y el saldo nunca queda en negativo, aunque lleguen pedidos a la vez (`docs/26`).
51. **Curso con IA.** Un docente obtiene un curso de 4 temas con lecciones y preguntas en menos de 15 minutos, y ningún alumno ve algo que una persona no revisó.
52. **Compartir.** En las seis plantillas, un docente publica un texto, un video y un archivo en menos de 30 segundos y sin activar el modo edición; y ningún alumno ve lo que otro compartió mientras espera revisión (`docs/27`).
53. **Preguntas básicas.** Un docente sin capacitación encuentra verdadero o falso y opción múltiple, arma un cuestionario de 5 preguntas y lo publica en menos de 10 minutos, sin salir de él.
54. **Mi ruta.** El alumno de una academia o de un centro sabe qué practicar con un solo toque desde que entra, y su docente ve qué temas piden profundizar.
55. **Sistema de diseño.** Las cuatro ediciones salen del mismo componente cambiando solo tokens, y ningún componente nuevo lleva un color, un radio o un espaciado escrito a mano (`docs/29`).
56. **Reconversión.** Un banco de 120 preguntas se importa, se reconvierte y se publica en menos de una jornada de una persona, sin perder ni modificar ninguna pregunta original.
57. **Licencia de imagen.** No se publica una imagen de la biblioteca sin fuente, licencia y atribución registradas.
58. **Hotspot.** Un docente sin capacitación arma «partes del corazón» con 6 puntos en menos de 10 minutos, y el punto correcto no sale del servidor antes de cerrar el ítem.
59. **Camino.** La vista de camino y la lista de *Mi ruta* muestran los mismos temas y estados, de la misma consulta, y las dos funcionan con teclado.
60. **Cuotas.** Con la política por omisión, vencer una cuota no borra ni oculta nada de lo que el alumno ya tenía abierto, ni su avance, y pagar con atraso abre lo retenido sin pérdida. Un bloqueo nunca interrumpe un examen en curso.
61. **Ayuda.** Una docente que no vio nunca la plataforma publica un curso con un material y una actividad sin preguntarle a nadie, usando solo la ayuda del producto.
62. **Tutor.** Al agotarse la bolsa del tutor se apaga solo el tutor: practicar, los cursos y las evaluaciones siguen igual, y no se cobra una bolsa nueva sin que la institución la pida.
63. **Actas oficiales.** Una competencia en C sin conclusión descriptiva no deja cerrar el periodo; una conclusión de más de 350 caracteres se rechaza al escribirla; y el acta exportada la acepta el SIAGIE sin corrección a mano.
64. **Reportes.** Un reporte construido con el generador no devuelve ni una fila que su autor no vería en la lista equivalente; las cifras coinciden entre pantalla, `.xlsx` y PDF; toda exportación con datos personales queda en auditoría con quién, qué, cuándo, filtros y filas; y ninguna ruta lleva texto del usuario a la base como consulta.
