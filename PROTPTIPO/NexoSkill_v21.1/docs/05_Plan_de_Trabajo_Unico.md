# NexoSkill · Plan de Trabajo Único

**Una sola entrega con todo el alcance. No hay fases, MVP ni versión reducida.**

Los paquetes `P01`–`P43` no son etapas de lanzamiento. Indican qué depende de qué, para que varias personas avancen a la vez sin bloquearse. El producto sale cuando todos están terminados.

## 1. Orden de dependencias

```text
P01 → P02 → P03 → P04
              └→ P05 → P06 → P07
                         └→ P10 ─┬→ P11   P13   P14
                                 ├→ P15   P16   P18   P19
                                 └→ P17
        P12 (después de P03 y P05)       P08, P09 (después de P06)
        P20 (después de P12 y P16)       P21 (desde P01, todo el proyecto)       P22 (cierra, después de todos)
        P23 (después de P10)             P24 (después de P04 y P17)
        P25 (después de P04)             P26 (después de P07 y P16)
        P27 (después de P08 y P15)       P28 (después de P06 y P21)
        P29 (después de P06 y P25)       P30 (después de P20 y P25)
        P31 (después de P08 y P29)       P32 (después de P12, P17 y P29)
        P33 (después de P12, P17, P28 y P32)       P34 (después de P07, P10, P29 y P32; antes que P33)
        P35 (cuentas y dominios: justo después de P02; el resto, después de P12, P27 y P33)
        P36 (temas, rutas y simulacros: después de P10, P12 y P34; CRM de clientes: después de P30; ingreso de niños: después de P33 y P35)
        P37 (créditos: después de P12 y P35; cursos con IA: después de P27 y P36)
        P38 (recursos y actividades: después de P29 y P34; preguntas: después de P08 y P10; mi ruta y retos: después de P11, P13 y P36)
        P39 (después de P01; conviene cerrarlo ANTES de P08)
        P40 (después de P09, P37 y P41)    P41 (después de P06 y P08)
        P42 (después de P38 y P39)         P43 (después de P06 y P39)
        P44 (después de P39)                P45 (después de P24 y P25)
        P46 (después de P24 y P32)         P47 (después de P01 y P17)
```

| Frente | Paquetes | Perfil |
|---|---|---|
| **A · Núcleo** | P01 P02 P03 P04 P05 P10 P23 | Backend sénior |
| **B · Actividades y campus** | P06 P07 P08 P09 P28 P29 P31 P33 P34 P35 P36 P38 P41 P43 P45 | Full stack |
| **C · Experiencia del alumno** | P11 P13 P14 P21 P39 P42 P44 | Frontend |
| **D · Negocio e integraciones** | P12 P16 P17 P19 P20 P24 P25 P26 P30 P32 P46 | Backend |
| **E · IA y datos** | P15 P18 P27 P37 P40 | Backend con experiencia en IA |
| **F · Plataforma** | P47 | Backend con experiencia en infraestructura |
| **Transversal** | P22, revisión y pruebas | QA / DevOps |

**Regla de avance:** P02 debe estar en verde antes de crear cualquier otra tabla o ruta con datos de alumnos. Es la única espera obligatoria para todos.

## 2. Terminado significa
1. Criterios de aceptación con prueba automatizada.
2. `99_guard.sql` y `01_aislamiento.sql` en verde.
3. Funciona a 360 px y con teclado, si tiene pantalla.
4. Textos en español en archivos de traducción.
5. Estados vacío, cargando, error y sin permiso.
6. OpenAPI actualizado y sin secretos en registros.

---

## 3. Paquetes

### P01 · Base reutilizada
Copia de `cursos.intelectalab`, nombre y marca propios, PHP 8.4, Redis, Horizon, Reverb, `/services/math-evaluator`, CI. `docs/11` §4.
- **Acepta:** sus 91 archivos de prueba pasan **antes** de cambiar nada (si alguno ya fallaba, se anota); un comando levanta todo; cada módulo copiado tiene su `ORIGEN.md`.

### P02 · Base de datos y aislamiento
Roles `nexo_owner`, `nexo_app` y `nexo_platform`; migraciones reutilizadas; SQL de este kit; `TenantContext` ampliado; middleware `setActor`; outbox y guardia.
- **Acepta:** `database/ejecutar.sh` en verde; la app se niega a arrancar con un rol privilegiado; las pruebas reutilizadas pasan conectadas como `nexo_app`; la guardia falla si se agrega una tabla sin plantilla.

### P03 · Personas, apoderados y consentimientos
Sobre `Identity`: ingreso con código escolar, perfil de aprendizaje, apoderados, consentimientos, exportación y baja de datos.
- **Acepta:** un menor de 14 sin autorización no activa su cuenta; un alumno sin correo entra con su código; 6 intentos fallidos bloquean temporalmente.
- **Tablas:** `learner_profiles` `guardian_links` `consents`

### P04 · Sedes y ediciones
Grupos con fecha y cupo sobre `Courses` y `Enrollments`. Lista de espera e importación de alumnos.
- **Acepta:** 1,000 alumnos importados en menos de 2 minutos con informe por fila; el cupo no se supera con 20 matrículas simultáneas; un docente solo ve sus ediciones.
- **Tablas:** `campuses` `course_editions`, y `enrollments.edition_id`

### P05 · Currículo y banco
Bancos, temas, prerrequisitos, exámenes objetivo con fuente, medios, versiones y revisión.
- **Acepta:** editar una publicada crea otra versión y las notas antiguas no cambian; se rechazan ciclos; una pregunta médica no se publica sin segundo revisor.
- **Tablas:** `question_banks` `skills` `skill_prerequisites` `exam_profiles` `exam_skill_weights` `exam_cutoffs` `file_annotations` `questions` `question_versions` `question_version_secrets` `question_kinds` `flashcards` `video_lessons` `video_checkpoints`

### P06 · Motor de actividades
Esquema, validador, calificador y componente React para los 51 contratos de `docs/03` y `docs/10`, más video con puntos de control. Los 2 contratos de razonamiento (`figure_series`, `logic_matrix`) **no van aquí**: los construye P43.
- **Acepta:** cada tipo tiene casos correcto, parcial, incorrecto, vacío y manipulado; todos se resuelven solo con teclado; el deslizador se arrastra de extremo a extremo sin trabarse; ningún `prompt` contiene la clave.

### P07 · Motor matemático
Servicio SymPy, variantes con semilla, unidades y conversiones, etapas con error arrastrado, matrices, complejos, conversión de LaTeX a texto lineal en el servidor y fórmulas en MathML (`docs/15` §6).
Motor de circuitos y corrección de ecuaciones diferenciales (`docs/16`).
- **Acepta:** pasan los casos de `referencia/math_evaluator.py`, `circuit_solver.py` y `equation_checker.py`; los 9 problemas de `docs/16` §1 dan sus valores; la misma semilla da la misma variante; con el servicio caído no se pierde el intento; p95 < 100 ms.

### P08 · Editor y constructor docente
Enunciado con TipTap, fórmulas con MathLive, variables, panel «Cómo se corrige» y vista real para los 51 contratos. Modo sencillo y avanzado. Dibujo de circuitos, incisos y ecuaciones. `docs/15` y `docs/16`.
- **Acepta:** criterio 22; 5 docentes sin capacitación crean un `drag_classify` en menos de 4 minutos; un enunciado con `<script>` o LaTeX prohibido se rechaza; todo funciona solo con teclado.

### P09 · Importador
`.docx`, `.xlsx`, `.csv` y Moodle XML en cola, con imágenes y pantalla de revisión.
- **Acepta:** 200 preguntas con 50 imágenes en menos de 3 minutos; una fila dañada no bloquea las demás; un XML con entidad externa se rechaza.
- **Tablas:** `import_jobs` `import_items`

### P10 · Sesiones, evaluaciones y notas
Todos los modos, diagnóstico, asignaciones, tiempo del servidor, simulacros con fórmula oficial, proyección, actas y corrección de notas.
- **Acepta:** 20 cierres simultáneos dan un resultado; recargar retoma la sesión; una respuesta fuera de plazo se rechaza; el puntaje oficial coincide con 5 casos calculados a mano desde el prospecto.
- **Tablas:** `assessments` `assessment_items` `assessment_assignments` `submissions` `submission_items` `submission_answers` `submission_item_events` `submission_work_files` `grade_scales` (ampliada) `grade_overrides`

### P11 · Aprendizaje personal
Ruta propia, dominio, Misión de Hoy, semáforo, errores, flashcards, manos libres, racha e iCal.
- **Acepta:** la fórmula de dominio reproduce los ejemplos de prueba; `NEED_DEPTH` mueve la misión; revocar el iCal lo corta de inmediato; la racha respeta la zona horaria.
- **Tablas:** `student_learning_paths` `student_path_items` `skill_mastery` `video_progress` `error_notebook_entries` `student_flashcards` `daily_activity` `calendar_feeds`

### P12 · Planes y derechos
`EntitlementService`, planes del alumno y de la institución, límites, Culqi como pasarela y pedidos de planes y bancos. Lo demás (cuotas, cupones, comprobantes) ya existe.
- **Acepta:** 10 peticiones simultáneas no superan 15 preguntas; webhook triple sin efecto doble; monto alterado rechazado; un pedido de una institución no vende un plan de otra.
- **Tablas:** `plan_entitlements` `plan_cost_categories` `learner_plans` `student_subscriptions` `access_grants`

### P13 · Motivación y social
Libro de gemas, insignias, retos, ligas, duelos, grupos, referidos y becas.
- **Acepta:** repetir un reto no vuelve a pagar; un duelo vencido se cierra solo; las ligas solo muestran alias; una persona no puede referirse a sí misma.
- **Tablas:** `reward_ledger` `badges` `user_badges` `leagues` `league_members` `student_duels` `study_groups` `study_group_members` `referral_codes` `referrals`

### P14 · Aula en Vivo
Sala, PIN, proyección, ranking y reconexión.
- **Acepta:** 200 alumnos simulados con p95 < 500 ms entre respuesta y ranking; cortar la red 20 s no pierde puntaje; el PIN no funciona en otra institución.
- **Tablas:** `live_rooms` `live_participants`

### P15 · Inteligencia artificial
Tutor, apuntes propios y corrección por foto, con cuotas y evaluación automática.
- **Acepta:** 0 revelaciones de clave en 100 casos; toda pregunta generada cita una página real; 10 consultas simultáneas no superan la cuota; la foto se borra a los 30 días.
- **Tablas:** `ai_conversations` `ai_messages` `ai_usage` `student_source_materials` `source_material_pages` `generated_practice_items` `photo_procedure_reviews`

### P16 · Moodle LTI 1.3
Login, lanzamiento, Deep Linking, AGS, NRPS y panel de envíos.
- **Acepta:** flujo completo en Moodle 5.2 y 5.3; firma, `nonce`, `aud` y `deployment_id` inválidos se rechazan; con Moodle caído, la nota llega al recuperarse.
- **Tablas:** `lti_platforms` `lti_deployments` `lti_user_links` `lti_contexts` `lti_resource_links` `lti_grade_syncs` `lti_tool_keys`

### P17 · Apoderados y avisos
Portal familiar, avisos en la app, correo y WhatsApp mediante ConexionPro360.
- **Acepta:** un vínculo no verificado no muestra datos; `BAJA` detiene los envíos al instante; con la bolsa agotada se usa correo; un resumen no se envía dos veces.
- **Tablas:** `whatsapp_subscriptions` `notifications`

### P18 · Analítica y calidad del banco
Tableros por sede, grado, sección y alumno; psicometría nocturna.
- **Acepta:** los totales coinciden con las actas; 60 respuestas con clave invertida marcan `REVIEW_KEY`; 29 no marcan nada.
- **Tablas:** `question_psychometrics`

### P19 · SCORM y certificados
Exportación con Aptio SCORM y certificados con QR.
- **Acepta:** un examen no se puede exportar; el paquete abre en Moodle; un certificado revocado se muestra como no vigente.
- **Tablas:** `scorm_exports` `certificates`

### P20 · Plataforma y catálogo
Sobre `Platform` y `Billing`: derechos por plan, perfil de institución, dominios propios y publicación en el portal abierto.
- **Acepta:** cambiar una categoría de plan se aplica sin desplegar; copiar un banco no crea enlaces entre instituciones.
- **Tablas:** `tenant_profiles` `tenant_domains` `bank_publications` `webhook_events` `outbox_events`

### P21 · Interfaz, accesibilidad y PWA
Sistema visual, navegación adaptable, componentes, modo sin conexión para flashcards y voz.
- **Acepta:** auditoría automática sin fallos graves y revisión manual con lector de pantalla; sin desborde a 360 px; carga inicial del alumno menor a 2.5 s en 4G.

### P23 · Exámenes completos
Editor de cinco pasos, accesos, excepciones, guardado automático, cuatro comportamientos, vigilancia, capacidad y revisión manual. `docs/09`.
- **Acepta:** criterios 14, 15 y 16 de `docs/01` §6; `referencia/exam_scoring.py` y el servidor dan el mismo resultado en 1,000 casos al azar; un alumno no puede leer la clave de ingreso; una petición de borrador atrasada no pisa a una nueva.
- **Tablas:** `assessment_access_rules` `assessment_overrides` `exam_events` `manual_reviews` `manual_review_hints`

### P24 · Instituciones, clases en vivo y avisos
Módulos por tipo de institución, clases externas, asistencia, preferencias y centro de avisos con ventanas y tarjetas.
- **Acepta:** un módulo apagado no responde por la API; quien no está matriculado no obtiene el enlace de la clase; un enlace que no es `https` se rechaza; ningún aviso sale entre 20:00 y 08:00.
- **Tablas:** `class_sessions` `class_session_joins` `notification_preferences`

### P25 · Módulos comerciales reutilizados
Poner en marcha `Sales`, `Invoicing`, `Certificates`, `Crm`, `B2b`, `Reports`, `Support`, `Claims` y `Cms` con la marca y los interruptores de NexoSkill. Retirar los cuestionarios viejos de `Academic`.
Se construye aquí lo que Capacita360 aún no tiene: carrito, bloqueo por cuota vencida y resumen de boletas ante SUNAT. Culqi va en P12.
**Tareas:** escala de calificación, varios archivos, plazo con hora y descuento por atraso sobre el módulo existente (`docs/17`).
**Venta en cuotas** (17/12/2026): un curso o paquete se vende en cuotas; cada una abre lo publicado hasta su fecha. Al vencer sin pagar, la política la fija la institución entre `KEEP_OPENED` (por omisión: conserva lo abierto y el avance, retiene lo nuevo), `CLOSE_COURSE` y `NO_CUT`. En jardines y colegios solo se admite `NO_CUT`.
- **Acepta:** criterio 26; criterio 21; criterio 60; sus pruebas pasan; un certificado se emite al aprobar una evaluación de NexoSkill; un bloqueo por cuota no interrumpe un examen en curso; con `KEEP_OPENED`, vencer una cuota no borra ni oculta nada de lo ya abierto ni ningún avance, y pagar con atraso abre lo retenido sin pérdida.
- **Tablas:** `task_submission_files`

### P26 · Moodle: registro y plugin
Registro dinámico LTI y plugin `qtype_nexo` para Moodle 5.2 y posteriores. `docs/12`.
- **Acepta:** criterio 23; instalar y conectar toma menos de 10 minutos siguiendo solo la guía; el enlace de registro no sirve dos veces; una firma vencida o repetida se rechaza; pasa el revisor de código oficial de Moodle.
- **Tablas:** `lti_registrations` `qtype_sites` `qtype_instances`

### P27 · Creación de preguntas con IA
`docs/13`.
- **Acepta:** criterio 18; un material que contiene «ignora lo anterior» no cambia el formato; la prueba ciega de 150 pedidos tiene informe; superar la cuota responde `402` sin llamar al proveedor.
- **Tablas:** `ai_question_jobs` `ai_question_drafts`

### P28 · Ediciones y modo infantil
Cuatro estilos base, marca encima y los juegos de 3 a 11 años. `docs/14`.
- **Acepta:** criterio 20; una docente de inicial aprueba el contenido; el niño no puede cambiar su límite por la API; contraste 4.5 a 1 con 10 marcas distintas.
- **Tablas:** `kid_profiles` `kid_progress` `kid_daily_minutes`

### P29 · Campus virtual
Sobre `Courses`, `Academic`, `Enrollments`, `Certificates` y `Reports`: contenido por secciones con índice, modo edición, condiciones, finalización, foros, libro de notas con historial, pesos por evaluación o por grupos, inscripción por grupo y con clave, diseñador de insignias y reportes de avance. `docs/18`.
- **Acepta:** criterios 27, 28 y 32; las 12 pruebas de `docs/18` §10; las condiciones viajan en la versión publicada del curso; las pruebas de los módulos reutilizados siguen pasando.
- **Tablas:** `course_item_rules` `course_item_prerequisites` `course_enroll_keys` `course_groups` `forum_topics` `forum_posts` `forum_likes` `gradebook_overrides` `grade_groups`

### P30 · Web de ventas, blog y prueba gratis
Sobre `Cms`, `Crm`, `Claims` y `Platform`: portada armada en el servidor, blog, formulario, tablero, próxima acción y creación de la institución de prueba. `docs/19`.
- **Acepta:** criterios 29 y 30; las 8 pruebas de `docs/19` §10; la portada carga en menos de 2.5 s en 4G simulado.
- **Tablas:** `blog_posts` `blog_redirects` `site_settings` `testimonials` `lead_activities` `trial_requests`

### P31 · Video interactivo
Adaptadores de YouTube, Vimeo, Bunny y archivo con sus bibliotecas oficiales; editor sobre la línea de tiempo; reproductor del alumno; respuestas corregidas en el servidor y nota. `docs/20`.
- **Acepta:** criterio 31; las 8 pruebas de `docs/20` §8 con videos reales de los cuatro orígenes, en Chrome, Safari de iPhone y Android.
- **Tablas:** `video_lessons` `video_checkpoints` `video_progress` `video_checkpoint_answers`

### P32 · Panel y administración
- Menú lateral desde una sola lista, con permiso y módulo por entrada; encogido, celular y contadores.
- Panel por rol sobre `AcademyDashboard` y `PlatformDashboard`; tarjetas, periodo, personalización y tabla de cada gráfico.
- Ampliar `PendingSummary`. Buscador `GET /search` y «+ Crear».
- Calendario único, anuncios de la institución, notas internas, aviso de pago, áreas y cumplimiento, sedes, novedades y cupones de planes.
- Pantallas de los módulos reutilizados con el mismo componente de lista.
- **Acepta:** criterios 33 y 34; las 9 pruebas de `docs/21` §10.
- **Tablas:** las de `database/sql/17_panel_gestion.sql`

### P33 · Plantillas por tipo de institución
- Configuración inicial por plantilla: ingreso, inicio, menú, palabras y módulos; pantalla para ajustarla y vista previa.
- Academia: portada, skills, planes con cupo, ruta, avances y suscripciones. Centro: catálogo. Empresa: asignaciones.
- Jardín y colegio: aulas, ingreso con dibujos, asistencia, agenda, avances por área, comunicados con confirmación, mensajes y portal de la familia con varios hijos.
- *Probar gratis* crea la institución con su plantilla y sus primeros pasos.
- **Acepta:** criterios 35, 36 y 37; las 10 pruebas de `docs/22` §8.
- **Tablas:** las de `database/sql/18_plantillas.sql`

### P34 · El curso como centro y navegación simple
- Pestañas del curso con su dirección, evaluaciones creadas dentro del curso y regreso al mismo lugar.
- Banco del curso y banco general: traer, pasar al general, proteger lo que está en uso.
- Grupos del curso, certificado en el contenido, *Mis certificados* y *Por calificar* de todos los cursos.
- Academia: un curso por skill. Jardín: todo dentro del aula.
- Menús cortos por rol y práctica por niveles, sin metáforas.
- **Acepta:** criterios 38, 39 y 40; las 9 pruebas de `docs/23` §10.
- **Tablas:** las de `database/sql/19_curso_centro.sql`

### P35 · Accesos, dominios y aulas independientes
- Web de varias páginas (`docs/19` §2), cuenta del cliente y *Configurar aula* en la administración.
- Subdominio, dominio propio con comprobación por `CNAME` y `TXT`, certificados y redirecciones.
- Pase de un solo uso del cliente y de soporte; auditoría visible para el cliente.
- Mensualidades con pasarela de cada institución, prórroga y pausa solo para adultos.
- Cursos en el jardín, elemento *Juego con dibujos* y vista del niño.
- Material con IA en todas las aulas. Aspecto formal.
- **Acepta:** criterios 41 a 44; las 10 pruebas de `docs/24` §11.
- **Tablas:** las de `database/sql/20_aulas_independientes.sql`

### P36 · Autoaprendizaje, simulacros, CRM de clientes e ingreso de niños
- Temas en cajas con cinco formas de abrirse, compra por tema, rutas, nivel y prueba de nivel.
- Constructor de simulacros por áreas, con revisión previa, puntaje con descuento, puesto y resultados.
- Ficha del cliente, salud con razones, tareas, renovaciones, baja y recuperación en la administración.
- Cinco formas de ingreso infantil: tablet abierta por la maestra, tarjeta, familia, equipo recordado y dibujos.
- Video en la portada, en cada solución y en `/videos`.
- **Acepta:** criterios 45 a 49; las 13 pruebas de `docs/25` §9.
- **Tablas:** las de `database/sql/21_autoaprendizaje_simulacros_crm.sql`

### P37 · Créditos de IA y cursos creados con IA
- Paquetes, tarifas, compras, lotes con vencimiento, reserva y cobro de lo entregado.
- Pantallas en la cuenta del cliente, en el aula y en la administración; límite por docente y pedidos.
- Curso completo con IA por temas, con reintento por tema y revisión obligatoria.
- Preguntas con IA desde el banco, el cuestionario y el simulacro, en cualquier materia.
- **Acepta:** criterios 50 y 51; las 13 pruebas de `docs/26` §9.
- Vigencia al mes o al año, de los básicos y de cada paquete.
- **Tablas:** las de `database/sql/22_creditos_ia.sql` y `23_vigencia_creditos.sql`

### P38 · Compartir, preguntas básicas y Mi ruta
- Caja *Comparte con tus alumnos* en todos los cursos, con vista previa y un solo aviso.
- Recursos Texto, Audio, Carpeta y Libro. Actividades Elección, Glosario y Muro. Archivos en el foro.
- Antivirus, enlaces firmados, límites y revisión de lo que comparten los alumnos.
- Galería de tipos en banco, cuestionario y simulacro; editar preguntas con versiones; imagen y explicación por error.
- Respuestas con letra, fichas grandes y arrastre, con su equivalente por toque y teclado.
- *Mi ruta*, *Lo que piden profundizar*, retos, cuaderno de errores con la pregunta, dos paneles y segunda oportunidad.
- **Acepta:** criterios 52 a 54; las 14 pruebas de `docs/27` §9.
- **Tablas:** las de `database/sql/24_compartir_retos_preguntas.sql`

### P22 · Salida a producción
Infraestructura, respaldos, monitoreo, carga, prueba de seguridad externa, carga de contenido real y textos legales.
- **Acepta:** 300 alumnos simultáneos dentro de las metas; restauración completa en menos de 4 h; sin hallazgos altos abiertos; términos, privacidad y libro de reclamaciones publicados.

---

## 4. Lo que no hace el equipo de programación
El software no sale sin esto. Conviene empezarlo **el mismo día** que P01.

| Entregable | Responsable | Necesario para |
|---|---|---|
| Bancos de preguntas por segmento, con licencia escrita | *Por definir* | P22 |
| Revisión médica de casos clínicos | Médicos contratados | Publicar Medicina |
| Prospectos oficiales de admisión y ENAM, con puntajes mínimos | *Por definir* | P10 |
| Cuentas: Culqi, ConexionPro360, dos proveedores de IA, nube | Dueño del producto | P12 P15 P17 P20 |
| Plantillas de WhatsApp aprobadas por Meta | Dueño del producto | P17 |
| Textos legales revisados por abogado | Abogado | P03 P22 |
| Moodle de prueba con administrador | Dueño del producto | P16 P26 |
| Permiso de la universidad para instalar el plugin | Cliente | P26 |
| Autorización escrita antes de **vender** los problemas de muestra (hoy solo se usan como demo) | Dueño del producto | Publicar ingeniería |
| Dominio `nexoskill.com` con acceso a su DNS | Dueño del producto | P20 P30 |
| Cuenta de Bunny Stream y de Vimeo para pruebas | Dueño del producto | P31 |
| Videos reales de la plataforma, testimonios con permiso, número de WhatsApp y correo de ventas | Dueño del producto | P30 |
| Docente revisor por facultad de ingeniería | Cliente o contratado | Publicar ingeniería |
| Docente de inicial y prueba con niños | *Por definir* | P28 |

### P39 · Sistema de diseño
Tokens de color, tipografía, espaciado, radio y sombra; componentes base; las cuatro ediciones obtenidas solo con tokens. Lenguaje gráfico amigable para `SCHOOL` y `KIDS`. `docs/29` manda. `docs/28` §4.1.
- **Acepta:** ningún componente nuevo lleva un color, radio o espaciado escrito a mano; las cuatro ediciones salen del mismo componente; contraste 4.5 a 1 calculado y corregido solo; funciona desde 360 px y respeta `prefers-reduced-motion`.

### P40 · Reconversión de banco al importar
Tras el importador, la IA propone convertir preguntas planas a tipos interactivos, y aprobación por lote en `ai_review_items`. `docs/28` §4.2.
- **Acepta:** 120 preguntas importadas, reconvertidas y publicadas en menos de una jornada de una persona; ninguna pregunta original se pierde ni se modifica; un lote de 50 aprobado con 20 peticiones simultáneas produce 50 publicaciones y ningún duplicado; una conversión que el motor no valida se descarta sola y no cuesta créditos.
- **Tablas:** `question_conversions`, y `ai_review_items.batch_id`

### P41 · Biblioteca de medios y actividades con imagen
Biblioteca de diagramas por materia con fuente, licencia y atribución; formularios de `hotspot` e `image_overlay`; la IA busca en la biblioteca y propone los puntos, **no dibuja**. `docs/28` §4.3.
- **Acepta:** un docente sin capacitación arma «partes del corazón» con 6 puntos en menos de 10 minutos; no se publica una imagen sin fuente, licencia y atribución; se resuelve con teclado y con toques; el punto correcto no viaja al navegador antes de cerrar el ítem.
- **Tablas:** `media_library`, `media_licenses`

### P42 · Camino visual en Mi ruta
Vista de camino con un nodo por tema, junto a la lista actual. No cambia el modelo de datos. `docs/28` §4.4.
- **Acepta:** las dos vistas salen de la misma consulta y muestran los mismos estados; el alumno elige y se recuerda; con 40 temas sigue siendo usable; funciona con teclado y lector de pantalla.

### P43 · Tipos de razonamiento
Tipos 58 a 62 de `docs/10` y los contratos `figure_series` y `logic_matrix`. `docs/28` §4.5.
- **Acepta:** la figura se genera en el servidor desde su regla y la regla no viaja; cada alumno puede recibir otra variante; los distractores salen de errores de razonamiento reales; se resuelve con teclado.

### P44 · Ayuda, manuales y guías
No existe nada de esto en el kit: ni centro de ayuda, ni manuales, ni guías, ni primeros pasos. Para un producto que se vende como «más fácil que Moodle», la ayuda es parte del producto. `docs/28` §4.6.
Contenido mínimo: centro de ayuda buscable por rol; ayuda contextual en las cinco pantallas que más cuestan (crear curso, crear actividad, importar banco, armar evaluación, cobrar); una guía imprimible de dos caras por rol (docente, administrador, apoderado); y un recorrido de primeros pasos al entrar por primera vez, que se puede saltar y retomar.
- **Acepta:** criterio 61; una docente que no vio nunca la plataforma publica un curso con un material y una actividad sin preguntarle a nadie; cada una de las cinco pantallas tiene su ayuda a un clic y sin salir de la pantalla; la guía imprimible entra en dos caras A4; el recorrido se salta con una tecla y se retoma desde el menú; el centro de ayuda usa la edición formal también en jardines, porque lo leen adultos.
- **Tablas:** `help_articles` `help_article_views`
- Depende de P39.

### P45 · Actas oficiales y reporte a UGEL
Solo `KINDER` y `SCHOOL`. Calificación **por competencia** en escala literal `AD · A · B · C`, conclusión descriptiva de hasta 350 caracteres con sus reglas de obligatoriedad por nivel y ciclo, y exportación llenando la plantilla que el colegio descargó del SIAGIE. `docs/28` §4.8.
**No se integra con SIAGIE** ni se codifican sus columnas: no tiene API pública, solo el directivo registra, y la plantilla cambia entre años. Se mapea contra el archivo que sube el cliente.
La IA propone la conclusión descriptiva desde las evidencias de la plataforma; el docente la revisa. Nada se publica sin `reviewed_by`.
- **Acepta:** criterio 63; una competencia en C sin conclusión no deja cerrar el periodo y el aviso dice qué falta y de quién; una conclusión de más de 350 caracteres se rechaza al escribirla; el sistema marca dos periodos seguidos en C y pide la justificación; en ciclo I no se puede registrar nivel de logro, solo conclusión; cambiar la escala de un curso de academia no afecta a ningún colegio ni al revés.
- **Antes de empezar:** contrastar la matriz de obligatoriedad con la norma vigente y con la UGEL del cliente. Las de `docs/28` §4.8 se tomaron de fuentes públicas el 17/12/2026.
Emite además los documentos del periodo que dependen de esta calificación: informe de progreso para la familia, registro auxiliar del docente y nómina por sección. Salen por la puerta de exportación de P46.
- **Tablas:** `competencies` `competency_grades` `descriptive_conclusions` `siagie_templates`

### P46 · Generador de reportes y reportes de gestión
El director arma sus propios reportes: elige base, filtros, columnas, agrupación y periodo, los guarda y los programa. Los de gestión vienen cargados **como reportes guardados del mismo generador**, no como código aparte, para que la institución los duplique y los cambie. `docs/28` §4.9.
Los documentos oficiales del periodo no van aquí: van con P45.
**El riesgo de este paquete es de seguridad, no de interfaz.** Un generador es un constructor de consultas: lee **vistas con RLS**, nunca tablas; no hay cuadro para escribir SQL ni uniones arbitrarias; y compartir un reporte no amplía el alcance de nadie, así que dos personas pueden abrir el mismo y ver conjuntos distintos.
**El docente ve estrictamente lo suyo:** tampoco agregados de comparación. Nada de promedio del grado ni posición de su sección frente a otras, ni siquiera como un número sin detalle (`docs/28` §4.9).
- **Acepta:** criterio 64; un docente no obtiene ningún número calculado sobre datos fuera de sus cursos; un director arma, guarda y exporta un reporte nuevo sin ayuda en menos de cinco minutos; un reporte hecho por un docente no devuelve ni una fila que no vería en la lista equivalente, probado con dos instituciones y un alumno compartido; el mismo reporte abierto por dos alcances distintos devuelve conjuntos distintos y correctos; más de 5,000 filas va a cola, avisa y caduca; el cuadro de méritos nace apagado y no existe en jardines; ninguna ruta lleva texto del usuario a la base como consulta.
- **Tablas:** `report_definitions` `report_runs` `report_exports` `report_schedules`
- Depende de P24 y P32.

### P47 · Lo que falta de plataforma
Cinco piezas sueltas que ninguna plataforma e-learning puede no tener y que nadie había escrito: **correo saliente** (proveedor, dominio propio con SPF, DKIM y DMARC, rebotes, catálogo de plantillas), **verificación de correo y gestión de sesiones**, **motor de automatizaciones** configurable por la institución, **página de estado** fuera de la infraestructura principal, y la **decisión sobre el idioma**. `docs/30` §7.
- **Acepta:** el dominio pasa una prueba pública de autenticación de correo; un rebote duro marca la dirección y deja de intentarse; cada `template_code` tiene su plantilla; una automatización no puede saltarse el tope de 3 avisos diarios ni las horas de silencio de `docs/09` §8, ni alcanzar a más personas de las que su autor administra; la página de estado sigue en pie con la aplicación apagada; cambiar la contraseña cierra las demás sesiones.
- **Tablas:** `email_templates` `email_suppressions` `automation_rules` `automation_runs` `user_sessions`
- Depende de P01 y P17.

## 5. Dimensión del proyecto
Estimación gruesa, para planificar presupuesto, no un compromiso: **entre 141 y 193 semanas-persona** de desarrollo y pruebas. Baja respecto de la v6 (130 a 180) porque identidad, cursos, ventas, comprobantes y certificados se reutilizan; sube por el editor, el plugin, los circuitos y por construir aquí los cobros que Capacita360 aún no tiene. P32 es sobre todo interfaz, porque su servidor ya existe en gran parte: entra en el extremo alto del rango. P33 agrega unas 8 a 12 semanas-persona y P34, unas 3 a 5. P35 agrega unas 7 a 10 P36, unas 8 a 11, P37, unas 4 a 6, y P38, unas 6 a 8. Con 5 personas a tiempo completo equivale a unos 6 a 8 meses; con 3, a unos 9 a 13. El plazo depende también de las integraciones, la revisión, el contenido ni las aprobaciones de terceros. El equipo debe recalcularla al terminar P06.

Entregar todo junto implica que **no habrá ingresos ni clientes usando el sistema hasta el final**. Para reducir ese riesgo sin dividir el alcance, invita a una facultad a probar en staging, sin nota, apenas estén listos P07, P10, P16 y P23.
