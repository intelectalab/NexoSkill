# NexoSkill · Cambios y Decisiones v21.1

## 00. Decisión del 21/12/2026: NexoSkill se construye desde cero

**Lo que dijiste:** es un producto muy aparte de Capacita360 y se hace desde cero, sin nada de él. **Esto anula** lo que digan sobre copiar, heredar o reutilizar sus módulos las secciones de abajo y cualquier otro documento.

| Qué cambió | Dónde |
|---|---|
| Las tablas que venían de fuera se diseñaron aquí, con aislamiento también entre personas | `database/sql/01_base.sql` |
| Se retiró el modo sin restricción de la aplicación | `referencia/TenantContext.php`, `docs/02` §2.2 |
| P01 crea un proyecto nuevo; P03 construye la identidad completa; P25 queda como integración | `docs/05` |
| Siete paquetes nuevos, **P48 a P54**, para lo que antes se copiaba | `docs/05`, `docs/06` |
| Lo «Heredado» pasa a «Por construir», con su paquete | `docs/30` |
| La estimación anterior deja de valer: el trabajo es mayor y hay que recalcularlo | `docs/05` §5 |

## 0. Qué cambió de la v21 a la v21.1

Revisión del 17/12/2026. El detalle completo está en `docs/28`.

| Lo que dijiste | Qué cambió |
|---|---|
| La plataforma Moodle de la UNI la proveemos nosotros y está en 5.2 | Se confirma el mínimo de `docs/12`. No hay que dar soporte a 4.x, y la autorización del plugin deja de ser incógnita (`docs/12` §7) |
| Quitemos química | Fuera de alcance. Retirada de `docs/15` §8 y agregada a `docs/01` §1.2 |
| De Duolingo quiero la parte gráfica, no su forma de trabajo | **P39, sistema de diseño** (`docs/29`), y **P42, camino visual** en *Mi ruta*. No se agregó ninguna mecánica nueva |
| Un cliente con banco extenso en Moodle lo ve muy seco | **P40, reconversión de banco**: al importar, la IA propone convertir a tipos interactivos, con aprobación por lote |
| Que la IA ayude en la búsqueda o creación de imagen | **P41, biblioteca de medios**. Se eligió biblioteca curada, no generación: un diagrama generado sale mal con frecuencia y en material de estudio eso no sirve |
| Que se puedan crear sin complicaciones, tipo H5P | **P08 pasa a ser lo primero** para academias: 24 de los 57 tipos no tienen formulario. Es a la vez «fácil de usar» y «cuesta cero» |
| Banco de psicotécnicos y repaso de RM | **P43**: cinco tipos nuevos (58 a 62) y dos contratos, `figure_series` y `logic_matrix`. El catálogo no tenía nada de razonamiento |
| En universidades cobramos por ciclo | Queda anotado en §1. `Billing` ya maneja periodos: es configuración |
| Que cueste menos que Aptio SCORM | Cumplido con mucho margen (`docs/28` §8). Aparece el riesgo contrario: los créditos están **subvaluados** |

**Segunda tanda, la misma tarde:**

| Lo que dijiste | Qué cambió |
|---|---|
| Para las imágenes serían ambas opciones: la biblioteca es más barata, pero hay centros a los que les interesan las generadas | **El corte quedó por tipo de imagen, no por cliente** (`docs/29` §7): diagrama técnico siempre de biblioteca, ilustración narrativa generada con IA. Así el nido tiene sus dibujos y la facultad de salud no recibe un corazón con tres ventrículos |
| El alumno no pierde lo avanzado, y lo define cada centro | **Venta en cuotas** dentro de P25, con tres políticas y `KEEP_OPENED` por omisión (`docs/28` §4.7) |
| Bajar el Tutor IA a Profesional · luego: que el cliente pague por consumo | **El Tutor IA salió del escalón de plan.** Está en todos, incluido el Piloto, y la institución paga su consumo como bolsa. Con cinco protecciones obligatorias en `docs/01` §4.9, porque quien gasta no es quien paga |
| Recomendaría añadir manuales y guías, bien documentado | **P44**, que no existía. Era un hueco real |
| Demo para un centro de capacitación de facultad de salud | `demo-salud/`, con catálogo, elegir temas propios, autopráctica con tutor, curso con horario y aviso de cuota |
| ¿Genera notificaciones, popup, recuperación de contraseña y todo lo demás, como toda plataforma e-learning? | Sí, pero por dos vías: lo nuevo está especificado y lo estándar se hereda sin verificar. Se escribió **`docs/30`**, el inventario completo con cuatro estados, y **P47** con las cinco piezas que faltaban: correo saliente, verificación de correo y sesiones, automatizaciones, página de estado y la decisión del idioma |
| El de salud lo veo muy serio, son para estudiantes de pregrado | La demo pasó a edición **`SCHOOL`** y se encendió lo que `HIGHER` apaga: racha, logros y meta de la semana. El hallazgo de fondo quedó en `docs/24` §8: **la edición se elige por el público, no por el tipo de institución** |
| El docente solo ve lo suyo | En P46 se descartó darle agregados de comparación: ni promedio del grado, ni posición de su sección frente a otras, ni como número sin detalle (`docs/28` §4.9, regla 6) |
| Entonces considera los reportes generales: un generador configurable y los de gestión | **P46.** La única exportación académica del kit era el acta de un curso. Se crea un **generador** con el que la institución arma sus reportes, y los de gestión vienen cargados como reportes guardados de ese mismo generador. Los documentos oficiales del periodo quedaron en P45, que es de donde dependen (`docs/28` §4.9) |
| Que permita exportar calificaciones y adecuarse a los reportes de UGEL | **P45.** Resultó ser estructural: la Educación Básica califica por **competencia** con letra, y el kit califica por curso con número. Además `docs/18` excluía expresamente la calificación por competencias; esa exclusión se levantó para `KINDER` y `SCHOOL` (`docs/28` §4.8) |

**Corregido de paso:** la especificación visual del producto eran doce filas de tabla entre `docs/14` §1 y `docs/24` §8. Ahora está en `docs/29`. Y una corrección sobre lo escrito horas antes: la generación de imágenes **no** está fuera de alcance; lo que está fuera es generar diagramas técnicos.

**Decisión que sigue abierta:** el precio del crédito. Ver §1 y `docs/26` §1.

## 0.1 Qué cambió de la v20 a la v21

| Lo que dijiste | Qué cambió |
|---|---|
| Para academias y centros, tomar como base el modelo *Nexo 16*, sin copiarlo | Inicio *Mi ruta* con temas, niveles y «me falta profundizar»; retos con insignia; cuaderno de errores con la pregunta; práctica en dos paneles con pista y segunda oportunidad (`docs/27` §6) |
| En todas las aulas, compartir archivos, videos y textos | Caja para publicar en un paso, en las seis plantillas. Los alumnos comparten en el muro y en el foro (`docs/27` §1 y §3) |
| Añadir actividades y recursos como Moodle, no todos | Nuevos: Texto, Audio, Carpeta, Libro, Elección, Glosario y Muro (`docs/27` §2) |
| No se ven verdadero o falso, opción múltiple y demás básicos | Existían, en una lista desplegable. Ahora hay una galería con los diez básicos primero, también dentro del cuestionario y del simulacro (`docs/27` §4) |
| Que sea más interactivo | Fichas con letra, arrastre y teclado (`docs/27` §5) |

**Corregido de paso**
- En el prototipo, el botón *Falsa* de verdadero o falso no respondía: solo se podían crear afirmaciones verdaderas.
- Una pregunta propia no se podía editar, solo borrar.
- Un cuestionario nuevo traía tres preguntas de relleno. Ahora empieza vacío.
- En un centro, *Practicar* abría los cinco niveles sin tener el curso.

**Del modelo no se tomó:** las gemas, la sala en vivo con PIN, el constructor paralelo y sus textos de una universidad concreta. La sala en vivo ya está prevista en `live_rooms`.

## 1. Decisiones que debes confirmar

| Decisión | Valor puesto | Por qué importa |
|---|---|---|
| Porcentaje de cada letra | AD 90, A 70, B 55, C 0 | Es un valor de partida; cada institución tiene su reglamento |
| Redondeo de la nota final | Apagado; el docente lo activa | Cada institución tiene su reglamento |
| Regla de partida del sustitutorio | La nota más baja, y el docente puede cambiarla | Solo es el valor inicial de una institución nueva |
| **Precio de los créditos** · *abierta al 17/12/2026* | 100 por S/ 29 · 500 por S/ 119 · 2,000 por S/ 399 | **Están bajos.** La referencia del mercado es S/ 400 por una cápsula SCORM de 30 pantallas; lo equivalente aquí sale en S/ 14. Recomendación: S/ 0.50 a S/ 0.60 por crédito y recortar los básicos de Enterprise (`docs/28` §8) |
| **Cuánto gasta cada cosa** | Pregunta 1 · contenido 2, 3 o 5 · proponer temas 1 | Se cambia en la administración |
| **Cuántos créditos básicos** trae cada plan | 20, 50, 200 y 1,000 al mes | Se cambia en la administración |
| Vigencia de partida | Básicos al mes, paquetes al año | Ya es configurable. Debe decirlo tu contrato |
| Preguntas que el docente descarta | Se cobran | Ya se generaron. Las que no pasan la comprobación, no |
| **Segunda oportunidad** | Solo en academias y centros; acertar ahí cuenta «con ayuda» | Si contara completo, se dominaría un nivel adivinando |
| **Revisión del muro y del glosario** | Encendida con menores; obligatoria en el jardín | Nadie publica ante niños sin que un adulto lo vea |
| **Puntos** | 10 por nivel dominado, más el premio del reto | Se cambia en la configuración. No son dinero |
| **Nivel libre en un centro** | Solo el primero, si no tiene el curso | Antes quedaban abiertos los cinco |
| Nota para aprobar un tema | 60% | Cada docente la cambia por tema |
| Comprar no salta el orden | Salvo en los temas *De pago* | Evita que alguien pague y se pierda; el docente decide por tema |
| Cortes de la prueba de nivel | 0 a 1 Básico, 2 a 3 Intermedio, 4 a 5 Avanzado | Son de partida; se ajustan con resultados reales |
| Simulacro: puntaje negativo | Se muestra tal cual | Algunas instituciones lo llevan a cero |
| Simulacro: puesto | Solo el propio | Publicar nombres y puntajes expone a los alumnos |
| Salud del cliente | Pesos de `docs/25` §4 | Se ajustan cuando haya clientes reales |
| Pausar el acceso por deuda | Solo adultos, y solo si la institución lo activa | En menores hay normas que lo limitan |
| Aula nueva | Vacía, con botón para cargar ejemplos | Evita confundir datos de ejemplo con reales |
| Subdominio anterior | Redirige 90 días | Los enlaces ya enviados siguen sirviendo |
| Acceso de soporte | Con motivo, 30 minutos y visible para el cliente | Son datos de su institución |
| Pregunta traída del banco general | Se comparte, no se copia | Corregirla la corrige en todos los cursos |
| Grupos en un curso | Una persona, un grupo | Evita duplicar notas y listas |
| Academia: cambio de skill | Uno por periodo | Evita que un plan de un skill se use como si fuera todos |
| Academia: nivel gratis | El primero | Cada academia lo cambia a dos |
| Academia: compra suelta | 6 meses | Cada academia pone su precio |
| Jardín: escala | En inicio, En proceso, Logrado | Debe validarla una docente de inicial |
| Jardín: pensiones | No se cobran en la plataforma | Si las necesitas, se agregan para la familia, nunca para el niño |
| Periodo del panel | 30 días | Cada persona lo cambia |
| Alumnos y familias no ven las novedades de la plataforma | Solo el personal | Evita ruido a los alumnos de tus clientes |
| Meses gratis al pagar el año | 2 | Es una oferta de ejemplo; se cambia en *Sitio web* |
| Alumno en riesgo | 10 días sin entrar o avance menor a 35% | Valor de partida |
| Prueba gratis | 30 días y 30 más en solo lectura | Define cuánto guardas datos de quien no compró |
| Tolerancia en circuitos | 1% en números, 1.2% en funciones | Redondear a 3 cifras debe alcanzar |

## 2. Lo que falta recibir
1. Si el cliente autoriza instalar el plugin de Moodle.
2. Cuentas de prueba en dos proveedores de IA.
3. Quién revisa el contenido de ingeniería e infantil.
4. Para la web: videos grabados, WhatsApp, correo de ventas, y testimonios con permiso si los hay. El dominio ya está definido.
5. Textos legales aprobados por un abogado.

## 3. Aviso sobre el repositorio
El repositorio de NexoSkill debe ser **privado**. Ya no se copia ningún otro.

---

# De la v19 a la v20 (histórico)

| Lo que dijiste | Qué cambió |
|---|---|
| Las preguntas «Lo sé», «Creo que sí», «No estoy seguro» no se entienden | Se quitaron de la práctica. Un solo botón: *Comprobar* (`docs/23` §7) |

El nivel dominado se decide ahora solo: dos aciertos seguidos sin abrir el ejemplo. **La base de datos no cambia:** `hints_used` ya existía.

# De la v18 a la v19 (histórico)

| Lo que dijiste | Qué cambió |
|---|---|
| Los créditos son un costo adicional, y además hay créditos básicos | **Confirmado.** Todos los planes traen básicos, también el Inicial (20 al mes). Los paquetes se pagan aparte |
| Vencen al mes o al año, según configuración | La administración elige la vigencia de los básicos y la de cada paquete (`docs/26` §2) |

**Si ya empezaron con la v18:** lo construido sirve. En la base de datos basta ejecutar `23_vigencia_creditos.sql`: una tabla y dos funciones.

---

# De la v17 a la v18 (histórico)

| Lo que dijiste | Qué cambió |
|---|---|
| Los pagos recurrentes de los alumnos los cobra el cliente | **Confirmado.** Ya estaba así: `docs/24` §5 |
| Foto y cuenta de la familia para los niños | **Confirmado.** `docs/25` §5 |
| Quien compró temas paga solo la diferencia por el curso completo | **Confirmado.** El prototipo ahora también lo hace |
| Los contenidos y, sobre todo, las preguntas se hacen con IA | Curso completo con IA, y preguntas con IA de cualquier materia desde el banco, el cuestionario y el simulacro (`docs/26` §5 y §6) |
| El cliente paga créditos a NexoSkill | Paquetes, saldo con vencimiento, costo a la vista y cobro solo de lo entregado (`docs/26` §1 a §4) |

**Cambio de regla:** crear con IA ya no depende del plan. Antes solo lo tenían Business y Enterprise.

**Si ya empezaron con la v17:** lo construido sirve. En la base de datos basta ejecutar `22_creditos_ia.sql`: 11 tablas nuevas y una columna que se reemplaza en `plan_entitlements`.

---

# De la v16 a la v17 (histórico)

| Lo que pediste | Qué cambió |
|---|---|
| Video en la landing | Recorrido de 50 segundos en la portada, uno en cada solución y la página `/videos`. Acepta tu enlace (`docs/25` §6) |
| CRM para manejar clientes | Ficha, salud con razones, contactos, actividad, tareas, renovaciones, baja y recuperación (`docs/25` §4) |
| Cursos de autoaprendizaje según el nivel, con pago | Rutas que propone la academia, catálogo por nivel, prueba de nivel y pago por tema, curso o plan (`docs/25` §1 y §2) |
| Temas en cajas, de pago o al aprobar el anterior | Cinco formas de abrir cada tema, garantizadas por la base |
| Crear simulacros de exámenes | Menú *Simulacros*, para administración y docentes, en todas las aulas menos jardín (`docs/25` §3) |
| Ingreso de niños más fácil | Cinco formas; las recomendadas son de un toque (`docs/25` §5) |

**Corregido de paso:** anular una venta no cerraba lo comprado, y una academia nueva aparecía con cursos de ejemplo aunque debía estar vacía.

**Cambio de palabra:** en la academia, *skill* pasó a llamarse *curso* en pantalla. Las tablas y rutas conservan su nombre.

**Si ya empezaron con la v16:** lo construido sirve. En la base de datos basta ejecutar `21_autoaprendizaje_simulacros_crm.sql`: 18 tablas nuevas.

---

# De la v15 a la v16 (histórico)

| Lo que pediste | Qué cambió |
|---|---|
| Web ejecutiva, de varias páginas, con un pie completo | `docs/19` §2: 21 tipos de página, menú con soluciones y pie de cinco columnas |
| En el SaaS entran solo sus administradores y los clientes | `docs/24`: tres lugares, cada uno con su puerta |
| Configurar el aula de cada cliente con subdominio o dominio | Pantalla *Configurar aula* y *Dirección y dominio*, con comprobación |
| Cada aula es independiente y el cliente maneja a sus usuarios y pagos | Un aula nueva empieza vacía. Plan y dominio salieron del aula y están en la cuenta del cliente |
| Un pago recurrente de los alumnos | *Mensualidades*: lo cobra la institución |
| Empresas y universidad más formales | Aspecto *Formal* y *Formal compacto* |
| El aula de niños funciona igual, pero muy amigable | Cursos, materias, tareas, banco e IA en el jardín; el niño los ve con dibujos y voz |
| Crear material educativo con IA, como todos | Lección, cuento, ficha, guía, caso y sesión, en todas las aulas |

**Corregido de paso:** un docente podía dar por comprobado un dominio, y *Clases en vivo* del prototipo mostraba clases de otra institución.

**Si ya empezaron con la v15:** lo construido sirve. Cambian la web pública, el inicio de sesión de clientes y el aspecto. En la base de datos basta ejecutar `20_aulas_independientes.sql`: 10 tablas nuevas.

---

# De la v14 a la v15 (histórico)

| Lo que pediste | Qué cambió |
|---|---|
| Respetar la estructura de Moodle: todo dentro del curso | `docs/23` nuevo, paquete P34 y `database/sql/19_curso_centro.sql` |
| Un banco de preguntas general, aparte | Banco del curso y banco general, separados por la base |
| Un apartado de certificados obtenidos | *Mis certificados*, con los que ya tiene y los que vienen. El certificado también aparece en el contenido del curso |
| Quitar los símbolos del quipu: se veía confuso | Sin cuerdas, nudos ni manta en ninguna pantalla. La práctica es una lista de temas con cinco botones |
| Que sea intuitivo y fácil de acceder | Alumno: de 14 opciones a 7. Docente: de 19 a 8. Administrador: grupos que se abren al tocarlos |

**Si ya empezaron con la v14:** lo construido sirve. Cambian la navegación, la pantalla del curso y la de práctica. En la base de datos basta ejecutar `19_curso_centro.sql`: 3 tablas nuevas, 3 columnas `course_id`, un tipo de actividad y se quita `courses.layout`.

# De la v13 a la v14 (histórico)

| Lo que pediste | Qué cambió |
|---|---|
| Plantillas según la institución, cada una con ingreso, inicio, cursos, avisos y avances | `docs/22` nuevo, paquete P33 y `database/sql/18_plantillas.sql`. Seis plantillas en el prototipo, con una institución de ejemplo cada una |
| La academia vende por planes o skills; el jardín matricula | Tres formas de ingreso: matricular, vender, asignar. Se definen por institución |

**Corrección de fondo:** los documentos anteriores mezclaban lo que NexoSkill cobra a la institución con lo que una academia cobra a sus estudiantes. Ahora está separado: **NexoSkill no le vende al alumno**.

**En la base de datos:** 13 tablas nuevas (portal, skills a la venta, skills elegidos, aulas, ingreso con dibujos, asistencia, agenda, avances, juegos asignados, confirmaciones y mensajes). `tenant_profiles`, `learner_plans`, `announcements` y `org_area_requirements` ganan columnas. La política de lectura de `announcements` cambia.

# De la v12 a la v13 (histórico)
| Lo que decidiste | Qué cambió |
|---|---|
| La marca es **NexoSkill** | Cambia el nombre visible en el prototipo, los textos y los documentos |
| El sustitutorio lo define el docente, bajo control del administrador | Dos reglas, una por institución y otra opcional por curso. `docs/18` §5, `CourseGrade.php` y el prototipo |

**Los nombres técnicos no cambian:** `nexo_app`, `nexo_owner`, `nexo_platform`, la base `nexo` y el plugin `qtype_nexo`. No se ven y cambiarlos solo agrega riesgo. En Moodle el plugin se muestra como «Pregunta NexoSkill».

**En la base de datos:** `tenant_profiles.substitute_rule` y `teachers_set_substitute`, `courses.substitute_rule`, `course_activities.replaces_activity_id` y la función `app.substitute_rule()`.

# De la v11 a la v12 (histórico)
| Lo que pediste | Qué cambió |
|---|---|
| El panel tenía pocas opciones; más completo, como los demás SaaS | `docs/21` nuevo, paquete P32 y `database/sql/17_panel_gestion.sql`. Menú lateral de 37 opciones para el administrador, 19 docente, 14 alumno y 17 dueño de NexoSkill |

**Se tomó de Capacita360** el orden del menú, los tableros por periodo y los pendientes. Casi todo el servidor de ventas, comprobantes, cupones, horarios, asistencia, soporte y auditoría ya está ahí.

**En la base de datos:** 12 tablas nuevas (preferencias del panel, anuncios, calendario, notas internas, avisos de pago, áreas, actividad por hora, novedades y cupones de planes) y la vista `area_compliance`. `campuses`, `leads` y `plan_orders` ganan columnas opcionales.

**Corregido en el prototipo:** con un archivo de video propio en pantallas grandes, la imagen podía tapar los controles.

# De la v10 a la v11 (histórico)
| Lo que decidiste | Qué cambió |
|---|---|
| El dominio será **nexoskill.com** | Direcciones, nombres reservados y correo en `docs/19` §1 |
| Videos con preguntas como H5P, desde YouTube, Vimeo, Bunny u otro | `docs/20` nuevo, paquete P31 y editor en el prototipo |
| Examen y Tarea, separados, con pesos configurables por evaluación | `docs/18` §5: pesos por evaluación o por grupos, sustitutorio, quitar la más baja y simulador. `referencia/CourseGrade.php` nuevo |

**Corrección:** la v10 decía que el promedio usaba solo lo ya calificado. En Capacita360 lo pendiente cuenta como cero. Ahora el docente elige, y al cerrar el curso siempre vale cero.

**En la base de datos:** nuevas `grade_groups` y `video_checkpoint_answers`. `video_lessons` y `video_checkpoints` cambian: si ya las creaste con la v10, vuelve a crearlas. `provider` deja `UPLOAD` y agrega `BUNNY` y `FILE_URL`.

# De la v9 a la v10 (histórico)
| Lo que pediste | Qué cambió |
|---|---|
| Que funcione como Moodle, pero más interactivo | NexoSkill pasa a ser un **campus virtual completo**. `docs/18` nuevo, `database/sql/15_campus.sql` y paquete P29 |
| Una web como la de referencia, con videos, beneficios, planes, blog y CRM | `docs/19` nuevo, `database/sql/16_web_ventas.sql` y paquete P30 |

**Casi todo el campus ya estaba en Capacita360:** cursos, SCORM, tareas, encuestas, matrículas, roles, certificados, reportes, páginas y CRM. Se construye lo que faltaba: condiciones, finalización, foros, historial de notas, inscripción con clave, insignias, blog y prueba gratis.

**Error corregido de la v9:** se había creado una tabla `grading_scales` sin notar que Capacita360 ya trae `grade_scales`. Ahora se amplía la existente. Si ya programaste con la v9, cambia `grading_scale_id` por `grade_scale_id`.

**En la base de datos:** 14 tablas nuevas y una menos. `course_activities.type` queda con lista cerrada; si tu copia tiene otro tipo, agrégalo antes.

# De la v8 a la v9 (histórico)
| Lo que decidiste | Qué cambió |
|---|---|
| Los exámenes quedan como demo, sin nombrar a la universidad | Se quitó su nombre, sus siglas y el código del curso del prototipo, los documentos, el SQL y el código |
| La subida de archivos se llama **Tarea** y ahí se configura la calificación | `docs/17` nuevo: base 10, base 20, letras u otra base. Se amplía el módulo de tareas ya construido |
| No hay exámenes de Civil ni Eléctrica | Sale de los pendientes |

**También**
- La misma escala se puede usar en los exámenes.
- El docente decide si un inciso a medias suma puntos (`partial_credit`).

**En la base de datos, rompe con la v8:** `assessments.pass_grade_20` y `grade_decimals` se reemplazan por `grading_scale_id`. Nuevas tablas `grading_scales` y `task_submission_files`. El código `UNIVERSIDAD` reemplaza a su abreviatura en `segment` y `student_persona`.

# De la v7 a la v8 (histórico)

| Lo que decidiste o enviaste | Qué cambió |
|---|---|
| ~~Copiar Capacita360 ahora~~ | Anulado el 21/12/2026: ver §00 |
| Una cuenta por institución | Confirmado |
| Exámenes en casa y en la universidad | `docs/09` §1.1, campo `venue`, foto del desarrollo y avisos cuando algo no corresponde |
| Exámenes y clases reales en PDF | `docs/16` nuevo: motor de circuitos, incisos con puntaje, f(t), gráfica, ecuaciones diferenciales e intervalos |

**En la base de datos:** `assessments.venue`, `assessments.require_work_photo`, tabla `submission_work_files` y tipo `multi_part`. Nada de la v7 se rompe.

# De la v6 a la v7 (histórico)

| Lo que decidiste | Qué cambió |
|---|---|
| NexoSkill es independiente y reutiliza módulos | `docs/11` nuevo. Se quita la conexión con Capacita360. El SQL se montó **sobre sus tablas reales** y se probó |
| Moodle desde la versión 5.2, con plugin | `docs/12` nuevo: diseño completo de `qtype_nexo`, tablas `qtype_sites` y `qtype_instances` |
| Máximo 200 alumnos a la vez | Planes con 50, 100, 200 y 500. Prueba de carga de 300 en lugar de 1,000 |
| Construir como Wiris, sin importar | `docs/15` nuevo, editor visual en el prototipo. Se quita el importador de Wiris |

**Cambios que rompen con la v6**
- Laravel baja de 13 a **12** y PHP sube a **8.4**, para reutilizar.
- Desaparecen 17 tablas propias que ya existen en los módulos reutilizados: `users`, `tenants`, `courses`, `enrollments`, `orders`, `payments`, `coupons`, `invoices`, `certificates`, entre otras.
- `memberships` pasa a `learner_profiles`; `sections`, a `course_editions`; `live_classes`, a `class_sessions`.
- Cada cuenta pertenece a una sola institución. La v6 permitía varias.
- Se quita HubSpot: el CRM reutilizado cubre prospectos.

---

# De la v4 a la v5 (histórico)

## Errores corregidos

| # | Problema en la v4 | Corrección |
|:-:|---|---|
| 1 | 9 tablas con `tenant_id` sin RLS: una academia leía claves y notas de otra | RLS en todas, guardia automática y prueba de barrido |
| 2 | Las pruebas podían correr como superusuario, que ignora RLS | Tres roles; la app se detiene si el suyo es privilegiado |
| 3 | `''::uuid` fallaba al reutilizar una conexión | `NULLIF` en `app.tenant_id()` |
| 4 | `SET LOCAL` no admite parámetros: riesgo de inyección | `set_config(..., true)` |
| 5 | Claves foráneas simples permitían enlazar datos de otra institución | Claves compuestas con `tenant_id` |
| 6 | Los alumnos B2C comparten tenant y se veían entre sí | Políticas por usuario |
| 7 | `is_public_b2c` no podía funcionar con RLS | Publicación por copia aprobada |
| 8 | La clave viajaba en la misma fila que el enunciado | Tabla `question_version_secrets`, ilegible para alumnos |
| 9 | Las preguntas entregadas no se guardaban al iniciar | `submission_items` con versión, orden y semilla |
| 10 | Solo cabía una respuesta por pregunta y sin puntaje parcial | Historial de intentos y puntos |
| 11 | No había cursos, secciones, pagos, suscripciones, apoderados, LTI, flashcards ni consentimientos | Agregados |
| 12 | Solo un prerrequisito por tema, y un peso único para todos los exámenes | Grafo y pesos por examen objetivo |
| 13 | Sin índices | Índices por las consultas principales |
| 14 | Repetir un reto daba gemas sin límite | Libro mayor con `UNIQUE` |
| 15 | Evaluar texto del alumno con SymPy sin advertir que ejecuta código | Analizador propio con lista cerrada |
| 16 | Diagnóstico, proyección, portal de apoderados, analítica y certificados se vendían sin estar planificados | Cada uno tiene paquete, tablas y rutas |
| 17 | Los prompts omitían importador, constructor, casos clínicos, pagos e insignias | 22 prompts que cubren todo |
| 18 | "Tutor IA ilimitado" y "cero alucinaciones" | Cuota definida y lenguaje realista |
| 19 | El nivel se confundía con el tipo de actividad | Nivel y módulo son llaves separadas |
| 20 | Metas opuestas para SymPy (50 y 100 ms) | p95 < 100 ms |
| 21 | Modo sin conexión con preguntas calificadas, contrario a ocultar la clave | Sin conexión solo flashcards y fichas |
| 22 | Nombres de plan distintos en documento y prototipo | Códigos únicos |
| 23 | Sin reglas para menores ni datos personales | `docs/07` y tabla `consents` |
| 24 | Sprints, fases y MVP | Una sola entrega |

## Decisiones de la v5
Todas se cambian en configuración o datos, sin rehacer el sistema.

| Decisión | Valor puesto | Por qué |
|---|---|---|
| Cuotas de IA por plan | Ver `docs/01` §3 | La v4 no daba números. Requieren medir el costo real |
| Niveles del plan Profesional y Business | Hasta N4 | La v4 solo decía que Enterprise llega a N5 |
| Enterprise | Desde 1,001 alumnos | La v4 dejaba sin plan a quien tiene entre 1,001 y 1,499 |
| WhatsApp | Bolsa aparte | Consumiría entre 22% y 36% del plan |
| Precio de la bolsa de WhatsApp | **Sin definir** | Depende de tu tarifa en ConexionPro360 |
| Tabla de gemas, topes y becas | Ver `docs/01` §4.12 y §4.21 | La v4 no la definía |
| Proveedor y modelo de IA | **Sin definir** | El código queda preparado para cambiarlo |
| Nube y región | **Sin definir** | Medir retardo desde Lima y revisar transferencia de datos |

## Pendientes de la v5
1. Reglas originales del proyecto, si contenía reglas propias. El incluido es nuevo.
2. `fixtures/NexoSkill-Examen.docx` y `fixtures/NexoSkill-Examen.xlsx`, citados en la v4. El kit trae ejemplos en CSV y XML.
3. Documentación o credenciales de prueba de Capacita360, ConexionPro360 y Aptio SCORM. Las interfaces quedan descritas, pero no conozco sus rutas.
4. Prospectos oficiales para cargar las fórmulas de puntaje.
