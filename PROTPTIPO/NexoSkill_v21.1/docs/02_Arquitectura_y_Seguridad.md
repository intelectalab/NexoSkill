# NexoSkill · Arquitectura y Seguridad v21

## 1. Componentes

```text
Navegador (React 19, PWA)
   │ HTTPS                         │ WebSocket
   ▼                               ▼
Laravel 12 (API, monolito modular)   Reverb (Aula en Vivo, duelos)
   │        │            │
   │        │            └── Servicio matemático (Python + SymPy), solo red interna
   │        └── Redis: caché, colas, nonces LTI, estado en vivo
   ▼
PostgreSQL 17 con RLS          Almacenamiento privado S3/B2

Workers de Horizon → IA · Moodle AGS · Culqi y SUNAT · ConexionPro360 · Aptio SCORM
```

### Módulos (`app/Modules/<Modulo>`)
**Base:** `Tenancy` · `Identity` · `Audit` · `Files` · `Courses` · `Enrollments` · `Academic` (tareas, encuestas, SCORM) · `Schedules` · `Certificates` · `Sales` · `Promotions` · `Invoicing` · `Billing` · `Platform` · `B2b` · `Crm` · `Reports` · `Support` · `Claims` · `Cms`

**Propios del producto:** `QuestionEngine` · `Assessment` · `Practice` · `Rewards` · `LiveArena` · `AI` · `Moodle` · `LiveClasses` · `Kids` · `Notifications` · `Campus` (condiciones, foros, libro de notas) · `Website` (blog, portada, prueba gratis)

Todos se construyen desde cero. Qué paquete hace cada uno: `docs/11`.

Cada módulo contiene `Domain/`, `Application/`, `Infrastructure/`, `Http/` y `Tests/`. Un módulo usa a otro solo por sus interfaces de `Application/Contracts` o por eventos, nunca por sus modelos. Una prueba de arquitectura (Pest Arch) lo comprueba.

---

## 2. Aislamiento entre instituciones

### 2.1 Tres conexiones

| Conexión Laravel | Rol PostgreSQL | Uso |
|---|---|---|
| `pgsql` (por defecto) | `nexo_app` | Peticiones y jobs de una institución |
| `pgsql_owner` | `nexo_owner` | Solo `php artisan migrate` |
| `pgsql_platform` | `nexo_platform` | Superadmin, webhooks y jobs que recorren instituciones |

**PostgreSQL ignora RLS para superusuarios y para roles con `BYPASSRLS`.** El usuario por defecto de la imagen Docker es superusuario: si la app o las pruebas lo usan, todo parece funcionar y nada está protegido. La aplicación verifica su rol al arrancar y se detiene si es privilegiado.

### 2.2 Contexto de cada petición
`referencia/TenantContext.php` guarda tres valores en la sesión de PostgreSQL: institución, persona y rol.

1. `ResolveTenant` obtiene la institución del dominio: `setTenant()`.
2. Un middleware nuevo, después de autenticar: `setActor($userId, $role)`. **Nunca con datos que envíe el navegador.** Sin este paso, las tablas nuevas no muestran nada.
3. El calificador usa `elevate(fn)`, en el tramo mínimo, para leer la clave.
4. Los jobs usan `runForTenant($id, fn)` y dentro `elevate()`.
5. No hay modo sin restricción para `nexo_app`. La consola, el alta de instituciones y los webhooks usan la conexión `pgsql_platform`. La variable `app.bypass_rls` solo sirve a `nexo_owner`, para cargar datos en una migración: la base la ignora en los demás roles.
6. **No se llama a servicios externos con una transacción abierta.** Incluye IA, Moodle y pagos.

El contexto dura lo que dura la conexión. Se limpia al terminar cada petición y cada job. **No uses PgBouncer en modo transacción.** Con Octane, comprueba que el contexto no pase de una petición a otra.

### 2.3 Plantillas de política

| Procedimiento | Lee | Escribe | Ejemplo |
|---|---|---|---|
| `app.rls_tenant` | Miembros del tenant | Personal | Cursos, bancos |
| `app.rls_staff` | Personal | Personal | **Claves de respuesta**, importaciones |
| `app.rls_system` | Solo servidor | Solo servidor | Pagos, outbox |
| `app.rls_self` | El propio alumno | El propio alumno | Chats con IA, apuntes |
| `app.rls_student` | Alumno, personal, apoderado verificado | Alumno, personal | Ruta propia |
| `app.rls_result` | Alumno, personal, apoderado verificado | **Solo servidor** | Notas, gemas, dominio |

Dos casos llevan política propia: **foros** (`app.in_course`: solo matriculados activos y personal) y **web pública** (una visita sin cuenta lee solo lo publicado; prospectos y pruebas, solo Coordinación).

RLS separa instituciones y personas. El recorte fino (un docente solo ve **sus** secciones) va en las Policies de Laravel, porque depende de la matrícula. Ambas capas son obligatorias.

### 2.4 Claves foráneas
Toda relación entre tablas de institución es compuesta: `(tenant_id, x_id) → (tenant_id, id)`. PostgreSQL no aplica RLS al verificar claves foráneas, así que una clave simple permitiría enlazar datos ajenos. `99_guard.sql` lo exige en todas las tablas.

### 2.5 Estudiantes de una academia
Los estudiantes que le compran a una academia comparten su institución. La separación entre ellos depende de `user_id`, que ya está en las políticas. Las rutas públicas de la portada (`/portal/*`) corren con la institución fijada y **sin** persona ni rol: la base solo les deja ver marca, skills visibles y planes.

---

## 3. Identidad

> **v16:** las cuentas de cliente viven fuera de las aulas, en `nexoskill.com`, y pasan al aula con un pase de un solo uso. Cookies por dominio exacto. `docs/24` §1 a §4.

> El módulo `Identity` (P03) construye ingreso, segundo factor, recuperación, invitaciones, roles y permisos. Usa **tokens de Sanctum** con cierre por inactividad, no cookies. Contraseñas y códigos van en `user_credentials` y `auth_tokens`, que solo lee el servidor con `elevate()`. Estas son las reglas que debe cumplir.

- Ingreso por correo y contraseña, por institución + código de alumno, o desde Moodle.
- Contraseñas con Argon2id, mínimo 10 caracteres (códigos escolares: 8) y 5 intentos por minuto por cuenta e IP.
- MFA obligatorio para superadmin y coordinador; opcional para el resto.
- Una institución puede restablecer la contraseña de un alumno sin correo. Con correo, la restablece él.
- Código escolar: `app.find_student_by_code(institución, código)` devuelve la persona; la contraseña la comprueba `Identity`.
- Invitaciones y enlaces iCal: en la base solo se guarda el hash SHA-256 del token.
- El acceso de un superadmin a una institución pide un motivo y queda en `audit_events`.

---

## 4. Respuestas y calificación

1. `question_versions` guarda lo que puede viajar al navegador. `question_version_secrets` guarda clave, retroalimentación, pistas, capas reveladoras y explicación.
2. Un alumno no puede leer la segunda tabla: lo bloquea la base.
3. `GradingService` abre un tramo `SYSTEM`, carga la clave, califica y devuelve un `GradeResult` que declara qué se puede revelar según el modo.
4. Las versiones publicadas no se editan (hay un disparador). Corregir una clave equivocada crea otra versión; una acción explícita permite **recalificar** y deja auditoría.

### Idempotencia al responder
`PUT …/answer` exige `Idempotency-Key` (UUID). Se bloquea `submission_items` con `FOR UPDATE`:
- misma clave y mismo cuerpo → se devuelve la respuesta guardada;
- misma clave y otro cuerpo → `409 IDEMPOTENCY_CONFLICT`;
- clave nueva con intentos disponibles → nuevo intento;
- ítem cerrado → `409 ITEM_CLOSED`.

### Cierre de sesión
Una transacción: bloquea `submissions`, si ya está `FINISHED` devuelve el mismo resultado; si no, calcula, actualiza dominio y errores, inserta en `reward_ledger` con `ON CONFLICT DO NOTHING` y registra los efectos externos en `outbox_events`. Los saldos de `learner_profiles` solo se suman si la fila del libro mayor se insertó.

### Límite diario
`INSERT … ON CONFLICT … DO UPDATE SET questions_answered = questions_answered + 1 WHERE questions_answered < :limite RETURNING …`. Si no devuelve fila, se responde `402`. Leer primero y sumar después permitiría superar el límite con peticiones simultáneas.

---

## 5. Motor matemático

Servicio FastAPI sin acceso a internet, solo en la red interna, con token de servicio. Implementación de partida **probada** en `referencia/math_evaluator.py`.

- **Nunca usar `sympify()`, `parse_expr()` ni `eval()` con texto del alumno.** Esas funciones de SymPy ejecutan Python: una respuesta manipulada tomaría control del servidor.
- El analizador propio solo admite números, variables declaradas, `+ - * / ^`, paréntesis y una lista cerrada de funciones.
- Límites: 200 caracteres, profundidad 30, exponente numérico hasta 20, 2 segundos por petición y reinicio del proceso si se excede.
- Equivalencia: primero expansión exacta; si no decide, 12 puntos numéricos con 30 dígitos. Es una comprobación de muy alta confianza, no una demostración formal.
- Si el servicio falla, se responde `503 EVALUATOR_UNAVAILABLE`, **no se consume el intento** y el alumno reintenta. Nunca se marca como incorrecta por un fallo técnico.
- Las fórmulas de las paramétricas las escribe el docente y pasan por el mismo analizador. No se evalúan con `eval` en PHP ni en JavaScript.

---

## 6. Inteligencia artificial

- Interfaz `AiProvider` con proveedor y modelo por configuración. Cada llamada guarda tokens y costo en `ai_usage`.
- **Cuota:** se reserva antes de llamar (`RESERVED`) bajo un bloqueo por usuario y mes, se confirma al terminar (`CONSUMED`) o se libera si falla (`RELEASED`). Un job libera reservas con más de 10 minutos.
- **Datos que se envían:** enunciado, explicación, ficha, mensaje del alumno y edad aproximada por tramo. Nunca nombre, correo, código, institución ni notas.
- El proveedor debe garantizar por contrato que no entrena con esos datos.
- El texto del alumno y de sus archivos es **contenido, no instrucciones**. Va delimitado y el modelo no tiene herramientas ni acceso a la base.
- Antes de cerrar un ítem, un control en el servidor compara la salida del tutor con la clave; si la revela, se descarta y se regenera una vez.
- Archivos subidos: validación por contenido real, antivirus, proceso de extracción aislado y límite de páginas y tamaño descomprimido.
- Evaluación obligatoria antes de publicar cambios de modelo o instrucciones: 100 casos fijos (dentro de tema, fuera de tema, intentos de obtener la clave, dosis médicas). Debe haber 0 revelaciones de clave y al menos 95% de rechazos correctos fuera de tema.

---

## 7. Moodle (LTI 1.3 Advantage)

| Punto | URL en NexoSkill |
|---|---|
| Inicio de sesión OIDC | `/lti/v1p3/login` |
| Lanzamiento | `/lti/v1p3/launch` |
| Llaves públicas | `/lti/v1p3/jwks.json` |
| Elección de actividad | `/lti/v1p3/deep-link` |

1. `login`: ubica la plataforma con `app.resolve_lti(issuer, client_id)`, crea `state` y `nonce` de un solo uso en Redis (10 min) y redirige.
2. `launch`: valida firma con el JWKS de la plataforma, `iss`, `aud`, `exp`, `iat`, `nonce`, `state` y que el `deployment_id` esté registrado.
3. Identifica a la persona por `platform_id + sub`. **No enlaza cuentas existentes solo porque coincida el correo:** pide iniciar sesión una vez para confirmarlo.
4. Asigna rol y sección según los claims. El rol de administrador en Moodle no da rol de coordinador en NexoSkill.
5. Si el navegador bloquea las cookies dentro del iframe, abre la actividad en una pestaña nueva con un código de un solo uso.

**Notas (AGS):** job con token OAuth2 en caché, escala completa (`scoreGiven`/`scoreMaximum`) y reintentos a 1, 5, 30 min, 2 h y 12 h. Los errores 4xx no se reintentan, salvo 401 (renueva token una vez), 408 y 429. El docente ve el estado y puede reenviar.

**Alumnos (NRPS):** sincronización diaria y manual. Quien desaparece de la lista queda `REMOVED`; no se borra.

Las llaves de firma rotan cada 6 meses; la anterior sigue publicada 30 días.

**Registro dinámico, plugin `qtype_nexo` y lo que suele fallar:** `docs/12`.

---

## 8. Cobros

> Lo construyen P50 (`Sales`, `Promotions`) y P51 (`Invoicing`). Cada pasarela va detrás de la interfaz `OnlineGateway`; Culqi es la primera. `order_items` acepta un curso, un plan (`learner_plan_id`), un banco (`bank_id`), un tema (`section_id`) o un simulacro (`assessment_id`).

```text
1. POST /checkout/orders   → el servidor calcula precio, cupón y total
2. Formulario de Culqi     → la tarjeta nunca pasa por NexoSkill
3. POST …/pay              → cargo con clave de idempotencia
4. Webhook                 → se guarda en webhook_events y se CONSULTA el cargo a la pasarela
5. Transacción             → orden pagada + acceso + comprobante
6. Worker                  → el módulo Invoicing emite la boleta o factura
```

- El acceso se activa solo con un cargo confirmado por la pasarela: monto, moneda y orden deben coincidir. La pantalla de éxito del navegador no activa nada.
- **Tarjeta:** renovación automática. Fallo → `PAST_DUE`, 3 días de gracia y 2 reintentos.
- **Yape y PagoEfectivo:** pago de un periodo, con recordatorio 5 y 1 días antes. Si Culqi confirma que ofrece Yape recurrente en la cuenta, se habilita como `AUTOMATIC`.
- Subir de plan es inmediato y se cobra la diferencia prorrateada. Bajar aplica al siguiente periodo. Cancelar toma un clic y conserva el acceso hasta el final.
- Un menor de edad no paga: el sistema pide el correo de su apoderado y le envía el enlace.
- Reembolso → nota de crédito y retiro del acceso.
- IGV: base = total ÷ 1.18, redondeada a 2 decimales; IGV = total − base. La tasa es configurable.
- Conciliación diaria entre pagos de Culqi, órdenes y comprobantes, con alerta si algo no cuadra.

---

## 9. Efectos externos, colas y eventos

- Todo efecto externo nace en `outbox_events`, dentro de la transacción del negocio. Un despachador toma lotes con `FOR UPDATE SKIP LOCKED`.
- Colas: `critical` (pagos, notas), `default`, `ai`, `imports`, `notifications`, `nightly`. Una importación grande no retrasa un pago.
- Webhooks: firma o secreto, guardado en `webhook_events`, respuesta `200` en menos de 2 s y proceso en cola. Todos son repetibles sin efecto doble.
- Un job agotado pasa a fallidos y alerta; nada se pierde en silencio.

---

## 10. Aula en Vivo

- Estado en Redis con clave `live:{tenant_id}:{room_id}` y caducidad de 3 horas. El PIN apunta a la sala y solo se entrega a usuarios de ese tenant.
- 10 intentos de PIN por minuto y por usuario.
- Canal privado `tenant.{tenant}.room.{room}`, con autorización por participación.
- El servidor calcula el tiempo de respuesta y el puntaje. El cliente solo envía su elección.
- El ranking se publica como máximo 2 veces por segundo.
- Al terminar, un job guarda resultados y premios.

---

### 10.1 Exámenes simultáneos
- **Admisión:** contador en Redis por institución (`exam:active:{tenant}`) con un conjunto ordenado por latido; lo reconcilia cada minuto contra `submissions`. Si Redis se pierde, se reconstruye desde la base.
- **Guardado automático:** `PUT …/draft` escribe `submission_items.draft_json`. No pasa por el calificador ni por SymPy. Acepta solo el número de secuencia mayor, para que una petición atrasada no pise a una nueva.
- **Entrega masiva:** al cerrar, la sesión queda sellada en la misma petición y la calificación pesada (SymPy) va a la cola `critical`. El alumno ve «Entregado» aunque la nota tarde unos segundos.
- **Reloj:** `server_time` viaja en cada respuesta; el navegador solo muestra la diferencia.
- Detalle funcional en `docs/09`.

---

## 11. Seguridad general

- HTML de docentes saneado al guardar y al mostrar. Lista cerrada de etiquetas; sin `script`, `style`, `iframe` ni eventos.
- SVG subidos: se convierten a WebP. No se sirve SVG de usuarios.
- **Origen de las imágenes.** Toda imagen de la biblioteca de medios guarda su fuente, su licencia y su atribución, y la atribución se muestra donde la licencia lo exija. No se toman imágenes de una búsqueda de Google ni de un sitio sin licencia declarada. Una imagen sin esos tres datos no se publica. Ver `docs/28` §4.3.
- Archivos en bucket privado, con URL firmada de 10 minutos emitida después de autorizar.
- CSP sin `unsafe-inline`. Solo `/lti/*` y las actividades abiertas desde Moodle permiten iframe, y únicamente a los dominios registrados.
- Descargas hacia direcciones que da un tercero (registro LTI, JWKS, direcciones de Moodle): solo `https`, sin redirecciones, resolviendo el nombre y rechazando direcciones privadas.
- Los enlaces de clases externas se muestran con su dominio visible y se abren con `noopener noreferrer`.
- `manual_review_hints`, `assessment_access_rules` y `question_version_secrets` nunca aparecen en un Resource de alumno.
- Límites por minuto: 120 por usuario, 10 en ingreso, 20 en IA.
- Secretos en un gestor, nunca en el repositorio. `composer audit`, `npm audit` y búsqueda de secretos en cada cambio.
- Registros sin contraseñas, tokens, respuestas de alumnos ni textos enviados a la IA.

## 12. Operación

- Entornos: local, staging con datos ficticios y producción.
- CI: formato, análisis estático (Larastan nivel 8, TypeScript estricto), pruebas, `database/tests`, pruebas de navegador a 360 y 1280 px, y auditoría de dependencias.
- Migraciones compatibles con la versión anterior de la app: agregar, migrar, retirar después.
- Métricas con alerta: p95 por ruta, tasa de errores, atraso de colas, outbox sin despachar más de 10 min, pagos sin comprobante, notas sin enviar a Moodle, gasto diario en IA y WhatsApp.
- Cada registro lleva `request_id` y `tenant_id`.
