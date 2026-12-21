# NexoSkill · Construcción desde Cero

> Decisión del 21/12/2026. Reemplaza a «Independencia y Reutilización de Módulos». El nombre del archivo se conserva para no romper las referencias de los demás documentos.

## 1. Decisión
**NexoSkill es un producto aparte y se construye desde cero.** Tiene su propio repositorio, base de datos, dominio, marca, clientes y cobros. No copia código de otro producto, no lo consulta y no lo llama.

| | Cómo queda |
|---|---|
| Un cliente que usa otro producto de la casa | Tiene dos cuentas. Si algún día hace falta un ingreso único, se agrega entonces |
| Lo que ya está resuelto en este kit | `database/sql/`, `referencia/` y el comportamiento del prototipo |
| Lo que hay que programar | Todo lo demás, incluido lo estándar |

## 2. Módulos y quién los construye

| Módulo | Qué hace | Paquete | Tablas |
|---|---|:-:|---|
| `Tenancy` | Institución, marca, contexto | P02 | En `01` y `02` |
| `Identity`, `Audit` | Ingreso, segundo factor, roles, auditoría | P03 | En `01` y `03` |
| `Files`, `Courses`, `Enrollments` | Archivos, cursos y matrículas | P48 | Base en `01`; faltan versiones, avance y anuncios |
| `Academic` | Tareas, encuestas y SCORM | P49 | Tareas en `01` y `06`; faltan encuestas y SCORM |
| `Sales`, `Promotions` | Pedidos, pagos, cupones y cuotas | P50 | Pedidos en `01`; falta lo demás |
| `Invoicing` | Comprobantes ante SUNAT | P51 | **Por diseñar** |
| `Certificates`, `Schedules` | Certificados, horarios y asistencia | P52 | **Por diseñar** |
| `Crm`, `B2b`, `Support`, `Claims`, `Cms` | Prospectos, soporte, reclamos y páginas | P53 | Prospectos en `01` y `16`; falta lo demás |
| `Reports`, `Billing`, `Platform` | Tableros, planes y administración | P54 | Planes en `01` y `02` |

**Propios del producto:** `QuestionEngine`, `Assessment`, `Practice`, `AI`, `Moodle`, `LiveClasses`, `Kids`, `Notifications`, `Campus`, `Website`, `Panel`, `Portal`, `Classrooms`. Sus tablas ya están en `database/sql/`.

**Regla para «por diseñar»:** el paquete escribe primero su archivo de SQL con sus pruebas de aislamiento, lo muestra y, con el visto bueno, programa.

## 3. Orden de montaje
1. Repositorio vacío y **privado**, con este kit dentro.
2. P01: proyecto, servicios y CI.
3. P02: `database/ejecutar.sh` en verde sobre una base vacía, y las mismas tablas como migraciones.
4. P03 y P48. Desde ahí, según `docs/05`.

La aplicación se conecta como `nexo_app`, nunca como dueña. **No uses PgBouncer en modo transacción:** el contexto se guarda por conexión.

## 4. Un solo nivel de seguridad
Todas las tablas siguen las mismas reglas, sin excepciones heredadas:

- La base separa instituciones **y también personas**. Un error de programación no muestra a un alumno los datos de otro.
- Toda clave foránea entre tablas de institución incluye `tenant_id`. Lo exige `99_guard.sql`.
- `nexo_app` no tiene un modo sin restricción. Lo que cruza instituciones va por `nexo_platform`.
- Contraseñas y códigos de un solo uso están en tablas que solo lee el servidor.
- El alumno no puede matricularse, ponerse nota ni crear un pedido escribiendo en la base.

Las Policies de Laravel siguen siendo obligatorias: la base no sabe qué docente dicta qué curso.

## 5. Ediciones
«Edición» es un grupo con fecha y cupo: Sección A, Ciclo verano. Es la tabla `course_editions`. **No la confundas con `course_sections`**, que son las unidades de contenido.

## 6. Módulos según la institución

> `docs/22` manda sobre esta sección: define las seis plantillas.

| | Academia | Empresa | Infantil y colegio |
|---|---|---|---|
| Palabra para la persona | Alumno | Trabajador | Niño o alumno |
| Inicio | Cuotas por vencer, cupos, ventas | Cumplimiento por área | Minutos, logros, familias |
| Apagado por defecto | — | Catálogo, cobros, CRM | Todo lo comercial, ranking, duelos |

`tenant_profiles.segment` define los interruptores iniciales y `module_overrides` los cambia. Un módulo apagado no aparece en el menú, responde `403 MODULE_DISABLED` y no borra datos.

## 7. Clases en vivo
La videollamada ocurre en **Zoom, Meet o Teams**. NexoSkill no transmite video.

- El docente programa título, grupo, fecha, duración y enlace. Solo `https://`.
- El enlace lo ven el personal y los matriculados en ese grupo. `GET /live-classes/{id}/join` registra quién entró y redirige. El botón se activa 10 minutos antes.
- Lo registrado es «abrió la sala desde aquí». No prueba que se quedó. El docente confirma la asistencia oficial.
- Al terminar, el docente pega el enlace de la grabación.
- Crear la reunión automáticamente exige que cada institución conecte su cuenta. Queda la interfaz `MeetingProvider`; la primera implementación es `ManualLink`.
