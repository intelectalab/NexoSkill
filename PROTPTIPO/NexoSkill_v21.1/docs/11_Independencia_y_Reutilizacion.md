# NexoSkill · Independencia y Reutilización de Módulos v21

## 1. Decisión
**NexoSkill es un producto independiente.** Tiene su propio repositorio, base de datos, dominio, marca, clientes y cobros. No llama a Capacita360 ni lo necesita encendido.

**Se reutiliza el código, no el servicio.** El repositorio nuevo nace como copia de `cursos.intelectalab` y se le cambia el motor de preguntas.

| | Cómo queda |
|---|---|
| Si Capacita360 se cae o cambia | NexoSkill sigue igual |
| Si se corrige un error en un módulo común | Se aplica en los dos repositorios a mano (ver §6) |
| Un cliente que usa ambos | Tiene dos cuentas. Si algún día hace falta un ingreso único, se agrega entonces |

## 2. Qué se revisó
Rama principal de `intelectalab/cursos.intelectalab`, confirmación `85dabd4` del 5 de noviembre de 2026: 21 módulos, 91 archivos de prueba.

**Se ejecutaron sus migraciones reales** en PostgreSQL 16: crean 101 tablas sin errores. Encima se aplicó el SQL de este kit y pasaron sus 175 comprobaciones de aislamiento. No se corrieron sus pruebas automáticas.

## 3. Módulo por módulo

| Módulo | Tamaño | Decisión | Qué cambia |
|---|:-:|---|---|
| `Tenancy` | 64 archivos | Reutilizar | `TenantContext` se reemplaza por `referencia/TenantContext.php`: además de la institución, guarda la persona y su rol |
| `Identity` | 40 | Reutilizar | El correo deja de ser obligatorio (niños y escolares entran con código). Permisos nuevos |
| `Audit`, `Files` | 5 y 5 | Reutilizar | Nada |
| `Courses` | 26 | Reutilizar | Pestañas del curso (`docs/23`), escala del curso y reglas por elemento (`docs/18`) |
| `Enrollments` | 20 | Reutilizar | `edition_id`: a qué grupo pertenece |
| `Academic` | 44 | **Partir** | Se quedan tareas, encuestas y SCORM. **Salen** bancos, preguntas y cuestionarios: los reemplaza el motor nuevo |
| `Schedules` | 15 | Reutilizar | La asistencia oficial sigue aquí; las clases externas la alimentan |
| `Certificates` | 18 | Reutilizar | También se emiten al aprobar una evaluación |
| `Sales`, `Promotions` | 55 y 10 | Reutilizar | Un pedido puede llevar un curso, un **plan de autoformación** o un **banco** |
| `Invoicing` | 18 | Reutilizar | Nada |
| `Billing`, `Platform` | 24 y 17 | Reutilizar | Los planes ganan derechos: categorías de preguntas, capacidad e IA |
| `B2b`, `Crm` | 19 y 14 | Reutilizar | Apagados en colegios y nidos. `Crm` también vende NexoSkill (`docs/19`) |
| `Reports` | 12 | Reutilizar | Sus tableros y pendientes son la base del panel (`docs/21`). Se agregan exámenes, avance y riesgo |
| `Support`, `Claims`, `Cms` | 10, 9 y 14 | Reutilizar | Textos y marca. `Cms` gana blog y portada (`docs/19`) |
| `Assistant` | 9 | Opcional | Es el buscador de cursos. Copiarlo solo si se vende con catálogo |

**Módulos nuevos:** `QuestionEngine`, `Assessment`, `Practice`, `AI`, `Moodle`, `LiveClasses`, `Kids`, `Notifications`, `Campus`, `Website`, `Panel`, `Portal`, `Classrooms`.

**Interfaz:** se reutilizan la base de React, el menú por módulos, `shared/ui` y el editor de texto, que ya es TipTap. Ver `docs/15`.

### Lo que Capacita360 todavía no tiene
Según su propia documentación, faltan Culqi con Yape y PagoEfectivo, el carrito, el bloqueo por cuota vencida y el resumen de boletas ante SUNAT. 

**Decisión del 16/12/2026: se copia ahora**, desde la confirmación `85dabd4`. Para no construir lo mismo dos veces:
- Lo que falta se construye **una vez, en el producto que lo necesite primero**, detrás de las interfaces que ya existen (`OnlineGateway` para Culqi), sin nada propio de NexoSkill. Así se lleva al otro copiando la carpeta.
- Antes de empezar cada pieza, pregunta al otro equipo si ya la tiene.
- Anota en `ORIGEN.md` de cada módulo qué se llevó, de dónde y cuándo.
- Vuelve a comparar los dos repositorios al terminar la Entrega 1 de Capacita360.

## 4. Orden de montaje
1. Copiar el repositorio completo, sin su historial, y cambiar nombre y marca (unos 33 archivos mencionan IntelectaLab).
2. Crear los roles de base de datos y conectar las migraciones como `nexo_owner`.
3. Ejecutar sus migraciones: `php artisan migrate`.
4. Ejecutar `database/ejecutar.sh`: agrega lo nuevo, retira los cuestionarios viejos y corre las pruebas.
5. Quitar del código de `Academic` lo que usaba esas tablas. Son 22 archivos de ese módulo, más `PermissionCatalog`, `RoleCatalog` y `CleanE2eDataCommand`.
6. La aplicación se conecta como `nexo_app`, nunca como dueña.

**Versión de PHP:** `composer.json` dice `^8.2`, pero el `composer.lock` trae paquetes que exigen **8.4.1**. Usa PHP 8.4. Laravel se queda en **12** para reutilizar sin reescribir; subir a 13 es una tarea aparte, en los dos repositorios.

## 5. Dos niveles de seguridad que conviven

| | Tablas reutilizadas | Tablas nuevas |
|---|---|---|
| Separa instituciones | Sí, en la base | Sí, en la base |
| Separa personas dentro de una institución | Solo en el código | **También en la base** |
| Claves foráneas entre instituciones | Simples | Compuestas con `tenant_id` |
| Modo sin restricción | `app.bypass_rls` | No existe para la aplicación |

- Las claves de respuesta, notas, chats con la IA y datos infantiles están **todos** en tablas nuevas.
- **Deuda conocida:** en las tablas reutilizadas, un error de programación podría mostrar a un alumno datos de otro de su misma institución. Cada ruta que las lea debe tener una prueba de permiso.
- El contexto se guarda por conexión, no por transacción. **No uses PgBouncer en modo transacción.**
- En NexoSkill, `setSystem()` solo se usa en consola y aprovisionamiento. Para tareas por institución: `runForTenant()` y `elevate()`.

## 6. Cómo mantener dos copias sin perderse
- Un archivo `ORIGEN.md` en cada módulo copiado: repositorio, confirmación y fecha.
- No modifiques un módulo reutilizado si puedes extenderlo con un evento o una interfaz.
- Errores de seguridad o de cobros: se corrigen en ambos el mismo día.
- Cada trimestre, comparar. Si un módulo cambia mucho en los dos lados, recién ahí conviene un paquete compartido.

## 7. Ediciones
«Edición» es un grupo con fecha y cupo: Sección A, Ciclo verano. NexoSkill agrega la tabla `course_editions`. Capacita360 también la necesita y no la tiene: este diseño le sirve de vuelta. **No la confundas con `course_sections`**, que allí son las unidades de contenido.

## 8. Módulos según la institución

> `docs/22` manda sobre esta sección: define las seis plantillas.

| | Academia | Empresa | Infantil y colegio |
|---|---|---|---|
| Palabra para la persona | Alumno | Trabajador | Niño o alumno |
| Inicio | Cuotas por vencer, cupos, ventas | Cumplimiento por área | Minutos, logros, familias |
| Apagado por defecto | — | Catálogo, cobros, CRM | Todo lo comercial, ranking, duelos |

`tenant_profiles.segment` define los interruptores iniciales y `module_overrides` los cambia. Un módulo apagado no aparece en el menú, responde `403 MODULE_DISABLED` y no borra datos.

## 9. Clases en vivo
La videollamada ocurre en **Zoom, Meet o Teams**. NexoSkill no transmite video.

- El docente programa título, grupo, fecha, duración y enlace. Solo `https://`.
- El enlace lo ven el personal y los matriculados en ese grupo. `GET /live-classes/{id}/join` registra quién entró y redirige. El botón se activa 10 minutos antes.
- Lo registrado es «abrió la sala desde aquí». No prueba que se quedó. El docente confirma la asistencia oficial.
- Al terminar, el docente pega el enlace de la grabación.
- Crear la reunión automáticamente exige que cada institución conecte su cuenta. Queda la interfaz `MeetingProvider`; la primera implementación es `ManualLink`.
