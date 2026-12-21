# NexoSkill · Conexión con Moodle v21

Pensado primero para facultades de ingeniería. Sirve igual para cualquier otro cliente.

**Versión mínima: Moodle 5.2** (publicada el 20 de abril de 2026). Exige PHP 8.3 o superior. Se prueba en 5.2 y en 5.3, que es la versión de soporte largo.

## 1. Dos maneras, ambas incluidas

| | **A · Examen completo en NexoSkill** | **B · Plugin `qtype_nexo`** |
|---|---|---|
| Cómo | LTI 1.3, «Herramienta externa» | Plugin instalado en Moodle |
| El alumno | Entra desde su curso; el examen se abre en NexoSkill | Responde dentro del cuestionario de siempre |
| El docente | Configura el examen en NexoSkill | Usa el cuestionario de Moodle y agrega «Pregunta NexoSkill» |
| Instalar algo | No | Sí, una vez |
| Vigilar, avisos, capacidad | Sí | No: manda Moodle |
| Si NexoSkill no responde | El examen no abre | La pregunta queda por calificar y se reintenta |
| Se parece a Wiris | No | **Sí: es su equivalente** |

## 2. Manera A, para el administrador
1. En NexoSkill: *Institución → Moodle → Copiar*. El enlace sirve una vez y vence en 24 horas.
2. En Moodle: *Administración del sitio → Extensiones → Herramienta externa → Gestionar herramientas*.
3. Pega el enlace en **URL de la herramienta** y pulsa **Agregar LTI Advantage**.
4. Revisa los permisos y pulsa **Activar**.
5. En el curso: *Agregar actividad → NexoSkill → Seleccionar contenido*.

Los nombres pueden variar según el idioma. Confírmalos en el Moodle del cliente antes de enviar la guía.

**Para programar** (`lti_registrations`):
- Moodle abre `GET /lti/register?token=…&openid_configuration=…&registration_token=…`.
- Se valida el token por su hash con `app.resolve_lti_registration`, se descarga `openid_configuration` (solo `https`, sin redirecciones a redes internas) y se comprueba el `issuer`.
- Se registra la herramienta en `registration_endpoint`, se guarda `client_id`, se marca el token como usado y la página avisa con `postMessage({subject:'org.imsglobal.lti.close'}, origen)`.
- Permisos: `lineitem`, `score` y `contextmembership.readonly`. Nada más.
- Los navegadores bloquean las cookies en un marco: abre en **ventana nueva** y continúa con un código de un solo uso.
- La nota se envía con `scoreMaximum = 20`. Mientras falte revisar una respuesta abierta: `gradingProgress = PendingManual`.

## 3. Manera B: el plugin

### 3.1 Qué hace y qué no
Es un tipo de pregunta de Moodle que **muestra y pregunta**. Las claves, fórmulas y el motor se quedan en NexoSkill. Moodle ya tiene un precedente de esta idea, el tipo `opaque`, que delega la pregunta en un motor remoto.

### 3.2 Instalación
1. En NexoSkill: *Institución → Moodle → Crear clave*. Se muestra una sola vez.
2. En Moodle: *Administración del sitio → Extensiones → Instalar complementos*, y sube el `.zip`.
3. Pega la dirección y la clave. El botón **Probar conexión** confirma versión e institución.

### 3.3 Archivos

| Archivo | Contenido |
|---|---|
| `version.php` | `component = qtype_nexo`; `requires` con el número de la 5.2.0, tomado de su `version.php` oficial |
| `settings.php` | Dirección, clave y prueba de conexión |
| `edit_nexo_form.php` | Botón «Elegir o crear pregunta» que abre NexoSkill |
| `questiontype.php` | Guarda `question_ref` y la versión |
| `question.php` | Pide la instancia, guarda semilla y respuesta, pide la calificación |
| `renderer.php` | El marco con la pregunta |
| `classes/client.php` | Única salida a internet: firma, tiempo de espera y reintento |
| `classes/task/regrade_pending.php` | Reintenta lo que quedó por calificar |
| `classes/privacy/provider.php` | Declara qué se envía: una referencia opaca |
| `backup/moodle2/*` | Copia y restauración: guarda la referencia, no el contenido |
| `amd/src/frame.js` | Recibe la respuesta del marco y ajusta su altura |
| `lang/es`, `lang/en` | Textos |
| `tests/*` | Pruebas del ciclo completo con un servidor falso |

### 3.4 Conversación con NexoSkill

| Momento | Petición | Detalle |
|---|---|---|
| Iniciar intento | `POST /qtype/v1/instances` | Envía `question_ref` y `attempt_ref`. Repetirla devuelve la misma pregunta |
| Mostrar | `GET /qtype/v1/instances/{id}/view?t=…` | Token de 5 minutos, solo para esa pregunta |
| Responder | El marco envía la respuesta a Moodle con `postMessage` | Moodle la guarda como siempre: **el guardado automático de Moodle sigue funcionando** |
| Entregar | `POST /qtype/v1/instances/{id}/grade` | De servidor a servidor. Devuelve fracción de 0 a 1 y comentario |
| Revisar | `view` con `mode=review` | NexoSkill muestra la solución solo si Moodle lo permite |

- **Firma:** `HMAC-SHA256` de método, ruta, marca de tiempo, `nonce` y cuerpo. Se rechaza con más de 5 minutos o `nonce` repetido. Tablas `qtype_sites` y `qtype_instances`.
- `postMessage` comprueba el origen en ambos sentidos. El marco usa `sandbox="allow-scripts allow-forms allow-same-origin"` y NexoSkill permite incrustar solo desde la dirección registrada.
- **No viaja nombre, correo ni código del alumno.**
- **NexoSkill no responde en 5 segundos:** la pregunta pasa a «requiere calificación» y se reintenta cada 5 minutos. **Nunca se guarda cero por una caída.**
- Descuentos, certeza y reintentos los aplica Moodle.
- Cambiar una pregunta publicada crea otra versión: los intentos hechos no cambian. Recalificar en Moodle usa la versión original.

### 3.5 Licencia y distribución
Un plugin de Moodle se distribuye con licencia GPL: quien lo recibe puede ver y copiar su código. Por eso contiene solo el cliente, y lo que vendes es el servicio. Confírmalo con tu abogado.

Empieza entregando el `.zip` a cada cliente. Publicarlo en el directorio de Moodle da confianza, pero pasa por revisión.

## 4. Preguntas que ya están en Moodle
Opcional. Se importan desde «Formato Moodle XML» las opciones única y múltiple, verdadero o falso, numérica, respuesta corta, emparejamiento, ensayo y espacios. Todo queda en revisión.

**Los exámenes de Wiris no se importan: se construyen aquí.** Ver `docs/15`.

## 5. Capacidad
Dato del cliente: **200 alumnos a la vez como máximo**.

| | |
|---|---|
| Guardado automático | 200 alumnos, uno cada 5 segundos ≈ 40 escrituras por segundo |
| Entrega masiva | 200 entregas en 2 minutos, con 10 preguntas cada una ≈ 17 calificaciones por segundo |
| Meta de la prueba de carga | **300 a la vez** (1.5 veces) con p95 menor a 400 ms |
| Servidor de partida | 4 núcleos y 8 GB para la aplicación; 2 núcleos y 4 GB para la base; 2 procesos de SymPy |

El servidor es una estimación para empezar: lo confirma la prueba de carga, no esta tabla. **200 a la vez no es un volumen alto**; el cuidado está en que guardar nunca falle.

## 6. Antes del primer examen con nota
1. Instalar en un Moodle de prueba con la misma versión y tema gráfico que el cliente.
2. Prueba de carga con 300 alumnos simulados.
3. Ensayo con un curso real, sin nota.
4. Plan alterno impreso y una persona de soporte conectada.

## 7. Lo que falta saber

**Resuelto el 17/12/2026:** la plataforma Moodle de la UNI la provee GRUPO DE SOLUCIONES CREATIVAS y está en **5.2**. La versión mínima de este documento se mantiene y no hay que dar soporte a Moodle 4.x. La autorización para instalar el plugin también queda resuelta, porque la administración del servidor es propia.

Queda por saber:
- Si usan la aplicación móvil de Moodle: un tipo de pregunta necesita soporte adicional para funcionar ahí.
- En cada cliente nuevo que **no** tenga su Moodle administrado por la empresa, vuelve a preguntarse la versión y quién autoriza el plugin.

> **El plugin es también herramienta de retención.** Un cliente que hoy tiene su Moodle con la empresa y lo encuentra «seco» no necesita migrar: con `qtype_nexo` instalado, sus cuestionarios de siempre pasan a tener preguntas interactivas sin cambiar de plataforma ni mover notas históricas. Ver `docs/28` §7.

## Fuentes
- Notas de Moodle 5.2: https://moodledev.io/general/releases/5.2
- Novedades de Moodle 5.3: https://docs.moodle.org/en/New_features
- Cómo crear un tipo de pregunta: https://docs.moodle.org/dev/Developing_a_Question_Type
