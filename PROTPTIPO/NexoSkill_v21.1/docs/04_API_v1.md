# NexoSkill · API v1

> Las rutas de identidad, cursos, matrículas, ventas, comprobantes y certificados las define cada paquete (P03, P48 a P54) en OpenAPI **antes** de programarlas, con el mismo formato de respuesta de este documento. Las §2, §3 y §9 dicen lo que deben permitir.

Base: `https://{institucion}.nexoskill.com/api/v1`. El tenant sale del **dominio**, no de una cabecera. El documento OpenAPI se genera desde el código y se valida en CI contra esta tabla.

## 1. Convenciones

- JSON en `snake_case`, fechas ISO 8601 en UTC, montos en soles como texto (`"39.00"`), identificadores UUID.
- Listas con cursor: `?cursor=&limit=` (25 por defecto, 100 máx.) → `{ "data": [], "next_cursor": null }`.
- `Idempotency-Key: <uuid>` es obligatoria en las rutas marcadas con 🔑.
- Un recurso de otra institución devuelve `404`, nunca `403`: no se confirma que existe.

```json
{ "error": { "code": "LEVEL_REQUIRES_UPGRADE", "message": "Este tema es de nivel N4.", "details": {}, "request_id": "…" } }
```

| HTTP | Códigos |
|:-:|---|
| 401 | `UNAUTHENTICATED` |
| 402 | `AI_CREDITS_REQUIRED` · `LEVEL_REQUIRES_UPGRADE` · `TOPIC_REQUIRES_PAYMENT` · `DAILY_LIMIT_REACHED` · `PATH_TOPICS_LIMIT` · `QUOTA_EXHAUSTED` |
| 403 | `FORBIDDEN` · `AI_TEACHER_LIMIT` · `PREVIOUS_TOPIC_REQUIRED` · `MOCK_NOT_OPEN` · `DEVICE_NOT_OPEN` · `NOT_IN_INSTITUTION_PLAN` · `CATEGORY_NOT_IN_PLAN` · `MODULE_DISABLED` · `EXAM_ACCESS_DENIED` · `CONSENT_REQUIRED` · `TENANT_SUSPENDED` |
| 404 | `NOT_FOUND` |
| 409 | `IDEMPOTENCY_CONFLICT` · `AI_REVIEW_PENDING` · `MOCK_HAS_ATTEMPTS` · `ITEM_CLOSED` · `SESSION_CLOSED` · `STAGE_INCOMPLETE` · `ATTEMPTS_EXHAUSTED` · `VERSION_FROZEN` · `NAVIGATION_LOCKED` · `SESSION_IN_GRACE` · `STALE_DRAFT` |
| 422 | `VALIDATION_FAILED` · `EXPRESSION_SYNTAX` |
| 429 | `RATE_LIMITED` |
| 503 | `EVALUATOR_UNAVAILABLE` · `AI_UNAVAILABLE` |

---

## 2. Identidad y acceso · P03

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /auth/register` | Público, si la institución vende o abrió el registro | Registro en esa institución. Pide fecha de nacimiento y consentimientos |
| `POST /auth/login` · `POST /auth/login/student-code` | Público | Correo, o institución + código |
| `POST /auth/logout` · `/auth/password/forgot` · `/auth/password/reset` · `/auth/email/verify` | — | Ciclo de cuenta |
| `POST /auth/mfa/enable` · `/auth/mfa/verify` | Usuario | Segundo factor |
| `GET /me` · `PATCH /me` | Usuario | Perfil, roles, plan efectivo y cuotas restantes |
| `GET /me/profile` · `PATCH /me/profile` | Usuario | Alias, avatar y meta diaria |
| `GET /me/consents` · `POST /me/consents` · `DELETE /me/consents/{id}` | Usuario | Otorgar y revocar |
| `POST /guardian-consents/request` · `POST /guardian-consents/confirm` | Público | Autorización de padre, madre o tutor |
| `POST /me/data-export` · `POST /me/deletion` | Usuario | Derechos de acceso y cancelación |
| `POST /invitations` · `POST /invitations/accept` | Coordinador / invitado | Alta por invitación |

## 3. Organización académica · P04

| Ruta | Quién |
|---|---|
| `GET·POST /campuses` · `PATCH /campuses/{id}` | Coordinador |
| `GET·POST /courses` · `PATCH /courses/{id}` | Coordinador; docente lee los suyos |
| `GET·POST /editions` · `PATCH /editions/{id}` | Coordinador; docente lee las suyas. Grupos con fecha y cupo |
| `GET·POST /editions/{id}/enrollments` · `DELETE /editions/{id}/enrollments/{userId}` | Coordinador |
| `POST /users/import` · `GET /users/import/{id}` | Coordinador. CSV con vista previa |
| `GET·POST /guardian-links` · `DELETE /guardian-links/{id}` | Coordinador |

## 4. Contenido · P05, P08, P09

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /catalog/banks` · `GET /catalog/banks/{id}` | Alumno | Bancos y temas, con su bloqueo por nivel |
| `GET /skills/{id}` · `GET /skills/{id}/videos` | Alumno | Ficha teórica, prerrequisitos y video |
| `PUT /videos/{id}/progress` | Alumno | Avance validado por el servidor |
| `GET·POST /banks` · `GET·PATCH /banks/{id}` | Docente | |
| `POST /banks/{id}/skills` · `PATCH /skills/{id}` · `PUT /skills/{id}/prerequisites` | Docente | Rechaza ciclos |
| `GET·POST /exam-profiles` · `PUT /exam-profiles/{id}/weights` · `PUT /exam-profiles/{id}/cutoffs` | Coordinador | Exige fuente |
| `GET·POST /questions` · `GET·PATCH /questions/{id}` | Docente | Editar una publicada crea otra versión |
| `POST /questions/{id}/preview` | Docente | Califica sin guardar |
| `POST /questions/{id}/submit-review` · `POST /questions/{id}/publish` · `POST /questions/{id}/archive` | Docente | |
| `POST /questions/{id}/regrade` | Coordinador | Recalifica tras corregir una clave |
| `POST /media` | Docente | Subida; devuelve `asset_id` |
| `POST /imports` · `GET /imports/{id}` · `PATCH /imports/{id}/items/{itemId}` · `POST /imports/{id}/publish` | Docente | Importador con revisión |

## 5. Sesiones y evaluaciones · P10

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET·POST /assessments` · `GET·PATCH /assessments/{id}` · `POST /assessments/{id}/publish` | Docente | |
| `POST /assessments/{id}/assignments` | Docente | Asigna a sección con fechas |
| `GET /me/assignments` | Alumno | Pendientes |
| `POST /sessions` 🔑 | Alumno | Inicia o retoma |
| `GET /sessions/{id}` | Alumno | Estado para reanudar |
| `PUT /sessions/{id}/items/{itemId}/answer` 🔑 | Alumno | Responde |
| `POST /sessions/{id}/items/{itemId}/events` | Alumno | Pide examen clínico, capa o pista |
| `POST /sessions/{id}/items/{itemId}/variant` | Alumno | Otra variante (solo autoaprendizaje) |
| `POST /sessions/{id}/finish` | Alumno | Cierra y califica |
| `GET /sessions/{id}/result` | Alumno | Según `review_json` |
| `GET /me/exam-profiles/{id}/projection` | Alumno | Rango estimado frente al corte |
| `GET /editions/{id}/gradebook` · `GET /editions/{id}/gradebook/export` | Docente | Acta en pantalla, `.xlsx` o PDF |
| `POST /submissions/{id}/grade-override` | Docente | Exige motivo |

### Iniciar
```http
POST /api/v1/sessions
Idempotency-Key: 3f0c…
{ "mode": "SELF_SIMULATION", "skill_id": "…", "question_count": 10 }
```
`mode` admite `SELF_SIMULATION`, `LESSON`, `PRACTICE`, `QUIZ`, `DIAGNOSTIC`, `EXAM`, `MOCK_EXAM`, `REWARD_QUIZ` y `ERROR_DRILL`. Los evaluados envían `assessment_id` y, si corresponde, `assignment_id`. `ERROR_DRILL` envía `question_count` 10, 20 o 50. Los duelos y el Aula en Vivo crean su sesión desde sus rutas.
```json
{ "id":"…", "mode":"SELF_SIMULATION", "server_time":"…", "expires_at":null,
  "items":[ { "id":"…", "position":1, "kind":"drag_classify", "level":2, "max_points":"1.00",
              "prompt":{ "stem_html":"…" }, "variables":null, "status":"OPEN", "attempts_left":2 } ] }
```
La respuesta **no contiene** `answer_key`, `distractor_feedback`, `hints`, `reveal_layers`, `explanation`, `formula` ni la semilla. Sí puede incluir `hints_available: 2`.

### Responder
```http
PUT /api/v1/sessions/{id}/items/{itemId}/answer
Idempotency-Key: 91ab…
{ "response": { "map": { "i1":"b1" } } }
```
```json
// Autoaprendizaje, primer fallo: aún no revela la correcta
{ "status":"OPEN", "attempts_left":1, "is_correct":false, "points_obtained":"0.50",
  "feedback":[{"ref":"i3","text":"…"}], "hint":"…" }
// Ítem cerrado
{ "status":"CLOSED", "is_correct":true, "points_obtained":"1.00", "correct":{…}, "explanation_html":"…", "xp_earned":10 }
// Modo evaluado
{ "status":"CLOSED", "saved":true }
```

### Finalizar
```json
{ "status":"FINISHED", "grade_20":"16.00", "official_score":null,
  "correct":8, "total":10, "rewards":{"xp":80,"gems":10,"badges":[]}, "skills":[{"skill_id":"…","before":52,"after":64}],
  "lti_sync":"PENDING" }
```
Repetir la llamada devuelve el mismo cuerpo. `finish` no requiere clave: la propia sesión es única.

## 6. Aprendizaje · P11

| Ruta | Qué hace |
|---|---|
| `GET·POST /my-paths` · `PATCH·DELETE /my-paths/{id}` | Rutas propias |
| `POST /my-paths/{id}/items` · `PATCH·DELETE /my-paths/{id}/items/{itemId}` | Agregar tema, nota, orden, `NEED_DEPTH` |
| `GET /me/today-mission` · `GET /me/mastery` · `GET /me/activity` | Misión, semáforo, racha |
| `GET /me/errors` | Cuaderno de errores |
| `GET /me/flashcards/due` · `POST /me/flashcards/{id}/review` | Repaso espaciado |
| `POST /me/calendar-feed` · `DELETE /me/calendar-feed` | Crea o revoca el enlace |
| `GET /calendar/{token}.ics` | Público con token |

## 7. Motivación y social · P13, P14

| Ruta | Qué hace |
|---|---|
| `GET /me/rewards` · `GET /me/badges` · `POST /me/rewards/spend` | Saldo, insignias, canje |
| `GET /me/league` | Posición semanal con alias |
| `GET·POST /duels` · `POST /duels/{code}/accept` · `POST /duels/{id}/start` · `GET /duels/{id}` | Duelos |
| `GET·POST /study-groups` · `POST /study-groups/join` · `DELETE /study-groups/{id}/members/me` | Grupos |
| `GET /me/referrals` | Código, invitados y premio |
| `POST /live/rooms` · `POST /live/rooms/{id}/start` · `POST /live/rooms/{id}/next` · `POST /live/rooms/{id}/finish` | Docente |
| `POST /live/join` · `GET /live/rooms/{id}` · `POST /live/rooms/{id}/answer` 🔑 | Alumno (respaldo HTTP del WebSocket) |

## 8. Inteligencia artificial · P15

| Ruta | Qué hace |
|---|---|
| `POST /tutor/conversations` · `POST /tutor/conversations/{id}/messages` | Respuesta en streaming (SSE) |
| `POST /tutor/messages/{id}/report` | Reportar error |
| `GET·POST /my-materials` · `GET·DELETE /my-materials/{id}` | Apuntes propios |
| `POST /my-materials/{id}/generate` 🔑 | Flashcards y práctica con cita |
| `POST /my-materials/{id}/practice/{itemId}/answer` | Práctica privada |
| `POST /sessions/{id}/items/{itemId}/photo-reviews` 🔑 · `GET /photo-reviews/{id}` · `POST /photo-reviews/{id}/confirm` | Foto → lectura → diagnóstico |

## 9. Planes y cobros · P12

| Ruta | Qué hace |
|---|---|
| `GET /plans` | Público |
| `POST /checkout/quote` | Precio con cupón y prorrateo |
| `POST /checkout/orders` 🔑 · `GET /checkout/orders/{id}` | Orden |
| `POST /checkout/orders/{id}/pay` 🔑 | Token de Culqi |
| `POST /checkout/orders/{id}/send-to-guardian` | Paga el apoderado |
| `GET /me/subscription` · `POST /me/subscription/change` · `POST /me/subscription/cancel` | |
| `GET /me/invoices` | Comprobantes |

## 10. Apoderados, avisos y analítica · P17, P18

| Ruta | Quién |
|---|---|
| `GET /guardian/students` · `GET /guardian/students/{id}/summary` | Apoderado |
| `GET /me/notifications` · `PATCH /me/notifications/{id}` | Usuario |
| `POST /me/whatsapp` · `POST /me/whatsapp/verify` · `PATCH·DELETE /me/whatsapp` | Alumno de 14+ o apoderado |
| `GET /analytics/overview` · `GET /analytics/editions/{id}` · `GET /analytics/students/{id}` | Coordinador / docente |
| `GET /analytics/banks/{id}/psychometrics` | Coordinador / docente |

## 11. Integraciones · P16, P19, P20

| Ruta | Quién |
|---|---|
| `GET·POST /lti/platforms` · `PATCH /lti/platforms/{id}` · `POST /lti/platforms/{id}/test` | Coordinador |
| `POST /lti/platforms/{id}/sync-roster` · `GET /lti/grade-syncs` · `POST /lti/grade-syncs/{id}/retry` | Coordinador / docente |
| `GET·POST /lti/v1p3/login` · `POST /lti/v1p3/launch` · `POST /lti/v1p3/deep-link` · `GET /lti/v1p3/jwks.json` | Moodle (fuera de `/api/v1`) |
| `POST /scorm-exports` · `GET /scorm-exports/{id}` | Docente |
| `GET /me/certificates` · `GET /certificates/{code}` | Alumno / público |
| `POST /webhooks/culqi` · `/webhooks/whatsapp` | Proveedores (fuera de `/api/v1`) |

## 12. Exámenes, clases, IA, infantil y Moodle

### Exámenes · P23
| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /assessments/templates` · `POST /assessments/{id}/check` | Docente | Plantillas; errores que bloquean y avisos |
| `PUT /assessments/{id}/access-rules` | Docente | Clave, redes y SEB. La clave no se vuelve a mostrar |
| `GET·POST /assignments/{id}/overrides` · `DELETE /assignments/{id}/overrides/{userId}` | Docente | Excepciones |
| `GET /assignments/{id}/capacity` | Docente | Choques de horario y cupo |
| `POST /assignments/{id}/enter` | Alumno | Valida clave, red y SEB. Devuelve sesión o posición en la cola |
| `PUT /sessions/{id}/items/{itemId}/draft` | Alumno | Guardado automático: `{response, seq}`. `204` |
| `POST /sessions/{id}/items/{itemId}/work` · `DELETE …/work/{page}` | Alumno | Foto del desarrollo, una por hoja. Solo con el intento abierto o en los 10 minutos siguientes. JPG o PNG, máximo 8 MB; se quitan los datos de ubicación |
| `GET·POST /grade-scales` · `POST /grade-scales/{id}/archive` | Docente | Puntos o letras, con decimales y archivo. Una escala usada no se edita (`docs/17`) |
| `POST /tasks/{activityId}/submission` | Alumno | `multipart`: `files[]`, `body`. Reemplaza la entrega mientras no tenga nota. `409 SUBMISSION_LATE` o `SUBMISSION_GRADED` |
| `POST /task-submissions/{id}/grade` · `…/return` | Docente | `{grade:"17.5"}` o `{grade:"A"}`, en la escala de la Tarea; `return` exige comentario |
| `PATCH /sessions/{id}/items/{itemId}` | Alumno | `{flagged, certainty}` |
| `POST /sessions/{id}/signals` | Alumno | Salida de ventana, corte, regreso |
| `GET /assignments/{id}/monitor` | Docente | Estado por alumno (y canal `tenant.{t}.exam.{id}`) |
| `POST /assignments/{id}/extend` · `/announce` · `POST /submissions/{id}/force-submit` | Docente | Tiempo, aviso, cierre con motivo |
| `GET /reviews` · `PUT /reviews/{itemId}` · `POST /reviews/{itemId}/release` · `POST /reviews/{itemId}/suggest` | Docente | Respuestas abiertas |

### Campus · P29
Cursos, secciones, recursos, SCORM, matrículas, certificados y roles ya tienen rutas. Estas son las nuevas.

| Ruta | Quién | Qué hace |
|---|---|---|
| `PUT /courses/{id}/item-rules` | Docente | Reglas y condiciones de todo el curso, en borrador. `422 PREREQUISITE_CYCLE` |
| `GET /me/courses/{id}/outline` | Alumno | Contenido con estado y, si está cerrado, el motivo y la condición que falta |
| `POST /me/courses/{id}/items/{itemId}/complete` | Alumno | Solo `VIEW` y `MANUAL`. Lo demás lo decide el servidor. `403 ITEM_LOCKED` |
| `POST /courses/{id}/self-enroll` | Alumno | `{key}` si la pide. `403 WRONG_KEY` |
| `GET·POST /forums/{activityId}/topics` · `POST /forum-topics/{id}/posts` · `PUT·DELETE /forum-topics/{id}/like` | Matriculado | |
| `PATCH /forum-topics/{id}` · `PATCH /forum-posts/{id}` | Autor o docente | Fijar, cerrar y ocultar: solo docente |
| `GET /courses/{id}/gradebook` · `POST /courses/{id}/gradebook/overrides` | Docente | Motivo obligatorio |
| `GET /courses/{id}/reports/progress` · `…/at-risk` | Docente | |
| `GET·PATCH /institution/grading` | Coordinador | Regla del sustitutorio y si el docente puede cambiarla. Queda en la auditoría |
| `GET·PUT /courses/{id}/grading` | Docente | Modo, grupos, pesos, pendiente, redondeo y regla del sustitutorio (`403` si la fija la institución). Con `?preview=1` devuelve a cuántos alumnos les cambia la nota, sin guardar |
| `GET /me/courses/{id}/grades` | Alumno | Notas, cuánto vale cada una, promedio y lo que necesita para aprobar |
| `POST /videos/resolve` | Docente | `{url}` o código para insertar → origen e identificador. `422 VIDEO_NOT_SUPPORTED` |
| `GET·PUT /activities/{id}/video` | Docente | Origen, reglas y pausas |
| `GET /me/activities/{id}/video` | Alumno | Pausas **sin clave**, avance guardado |
| `POST /me/activities/{id}/video/checkpoints/{cid}/answer` 🔑 | Alumno | Corrige en el servidor. `409 CHECKPOINT_LOCKED` si falta una anterior |
| `PUT /me/activities/{id}/video/progress` | Alumno | `{second}` cada 10 segundos |
| `GET·POST /badges` · `PATCH /badges/{id}` · `GET /me/badges` | Coordinador / alumno | |

### Web, blog y ventas · P30
`/public/*` responde sin cuenta, con límite por IP y caché de 60 segundos.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /public/site` · `/public/plans` · `/public/posts` · `/public/posts/{slug}` | Público | Solo lo publicado. Dirección antigua: `301` |
| `POST /public/leads` | Público | `{…, consent: true, consent_version}`. `422 CONSENT_REQUIRED` |
| `POST /public/trials` 🔑 · `POST /public/trials/confirm` | Público | Crea la institución al confirmar el correo |
| `GET /public/certificates/{code}` | Público | Verifica un certificado. Uno anulado se encuentra y dice que está anulado. P52 |
| `GET·PUT /site-settings` · CRUD `/testimonials` · CRUD `/posts` · `POST /posts/{id}/publish` | Coordinador | |
| `GET·POST /leads/{id}/activities` · `POST /lead-activities/{id}/done` | Ventas | Las demás rutas de `/leads` y `/opportunities` son de P53 |

### Clases y módulos · P24
| Ruta | Quién |
|---|---|
| `GET·POST /live-classes` · `PATCH·DELETE /live-classes/{id}` · `GET /live-classes/{id}/attendance` | Docente |
| `GET /me/live-classes` · `GET /live-classes/{id}/join` | Alumno. Registra y redirige |
| `GET·PATCH /institution/modules` | Coordinador |
| `GET·PUT /me/notification-preferences` · `POST /me/notifications/read-all` | Usuario |

### Creación con IA · P27
| Ruta | Quién |
|---|---|
| `POST /ai/question-jobs` 🔑 · `GET /ai/question-jobs/{id}` | Docente |
| `PATCH /ai/question-drafts/{id}` · `POST /ai/question-drafts/{id}/accept` · `/discard` | Docente. `accept` registra al revisor |

### Infantil · P28
| Ruta | Quién |
|---|---|
| `POST /kids/classroom-codes` · `POST /kids/enter` | Docente / QR del aula |
| `GET /kids/me` · `POST /kids/activities/{code}/start` · `POST /kids/activities/{code}/answer` · `POST /kids/heartbeat` | Niño |
| `GET /kids/{userId}/summary` · `PATCH /kids/{userId}/settings` | Apoderado o docente |

### Conexiones · P25, P26
| Ruta | Quién |
|---|---|
| `POST /lti/registrations` | Coordinador. Devuelve el enlace de un solo uso |
| `GET /lti/register` | Moodle, fuera de `/api/v1` |
| `POST /qtype/v1/instances` · `GET /qtype/v1/instances/{id}/view` · `POST /qtype/v1/instances/{id}/grade` | Complemento de Moodle, firmado |
| `GET·POST /qtype/sites` · `DELETE /qtype/sites/{id}` | Coordinador. Crea la clave del plugin; se muestra una vez |

### Panel y administración · P32
Las rutas de ventas, comprobantes, cupones, soporte, reclamos, horarios, asistencia, alumnos, docentes, correos y auditoría las crean P03 y P48 a P54. Las propias del panel son:

| Ruta | Quién |
|---|---|
| `GET·PUT /me/panel` | Cada persona. Tarjetas, orden, periodo y menú |
| `GET /search?q=` | Todos. Solo lo que puede abrir |
| `GET /calendar?from=&to=` · `POST·PATCH·DELETE /calendar/events/{id}` | Todos; crear para otros, solo el personal |
| `GET·POST /announcements` · `PATCH·DELETE /announcements/{id}` | Leer: su público. Escribir: coordinador |
| `GET·POST /students/{id}/notes` · `DELETE /students/{id}/notes/{note}` | Personal |
| `POST /me/orders/{id}/payment-report` 🔑 | Alumno |
| `GET /payment-reports` · `POST /payment-reports/{id}/accept` 🔑 · `/reject` | `payments.confirm` |
| `GET·POST /areas` · `PATCH·DELETE /areas/{id}` · `PUT /areas/{id}/members` · `PUT /areas/{id}/requirements` · `GET /areas/compliance` | Coordinador |
| `GET·POST /campuses` · `PATCH /campuses/{id}` | Coordinador |
| `GET·POST /guardians` · `POST /guardians/{id}/verify` · `DELETE /guardians/{id}` | Coordinador |
| `GET /platform-news` · `POST /platform-news/{id}/read` | Personal |
| `GET·POST /platform/news` · `PATCH /platform/news/{id}` · `GET·POST /platform/plan-coupons` · `PATCH /platform/plan-coupons/{id}` · `GET·POST /platform/admins` · `DELETE /platform/admins/{id}` | Dueño |

`GET /dashboard/{section}` y `GET /alerts/summary` se conservan; la segunda gana las claves de `docs/21` §4.

### Plantillas, academia, jardín y familias · P33
La tabla completa está en `docs/22` §7.

### El curso como centro, bancos y certificados · P34
La tabla completa está en `docs/23` §8.

### Cuenta del cliente, dominios, mensualidades y material con IA · P35
La tabla completa está en `docs/24` §9.

### Autoaprendizaje, simulacros, CRM de clientes e ingreso de niños · P36
La tabla completa está en `docs/25` §7.

### Créditos de IA y cursos creados con IA · P37
La tabla completa está en `docs/26` §7.

### Compartir, actividades nuevas, Mi ruta y retos · P38
La tabla completa está en `docs/27` §7.

## 13. Plataforma · P20
Dominio aparte (`admin.`), conexión `pgsql_platform` y MFA.

`GET·POST /platform/tenants` · `PATCH /platform/tenants/{id}` · `POST /platform/tenants/{id}/activate` · `POST /platform/tenants/{id}/suspend` · `POST /platform/tenants/{id}/enter` (exige motivo) · `GET·PATCH /platform/plans` · `GET·PUT /platform/plans/{id}/categories` · `GET·PATCH /platform/question-kinds` · `GET·POST /platform/bank-publications` · `POST /platform/bank-publications/{id}/approve` · `GET /platform/usage` · `GET /platform/health`
