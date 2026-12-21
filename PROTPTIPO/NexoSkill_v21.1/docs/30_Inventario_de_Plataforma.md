# NexoSkill · Inventario de plataforma v21.1

**Para qué sirve.** Responde una pregunta: *¿esta plataforma hace lo que hace cualquier plataforma e-learning?* Es la lista completa, con el paquete que construye cada cosa. Desde el 21/12/2026 nada se hereda de otro producto (`docs/11`).

Cuatro estados:

| Estado | Qué significa |
|---|---|
| **Especificado** | Está escrito en este kit, con su paquete y sus criterios |
| **Por construir** | Es estándar y lo hace el paquete indicado. Tiene alcance y criterios en `docs/05` |
| **No está** | Nadie lo escribió. Si hace falta, es trabajo nuevo |
| **Fuera** | Se decidió no hacerlo. No es un olvido |

---

## 1. Cuentas y acceso

| Rasgo | Estado | Dónde |
|---|---|---|
| Ingreso por correo, por código de alumno y desde Moodle | Especificado | `docs/02` §3 |
| Contraseñas Argon2id, mínimo 10, 5 intentos por minuto | Especificado | `docs/02` §3 |
| Segundo factor, obligatorio para superadmin y coordinador | Por construir · P03 | `docs/02` §3 |
| **Recuperación de contraseña** | Por construir · P03 | `docs/02` §3 |
| Verificación de correo | **No está** | — |
| Invitaciones | Por construir · P03 | `docs/02` §3 |
| Roles y permisos | Por construir · P03 | `PermissionCatalog` |
| Cierre por inactividad | Especificado | `docs/02` §3 |
| Ver y cerrar mis sesiones abiertas | **No está** | — |
| Apoderados, consentimientos, menores de 14 | Especificado | `docs/01` §4.15, P03 |
| Exportar mis datos y darme de baja | Especificado | P03 |

> **Recuperación de contraseña, en P03.** Enlace de un solo uso con vencimiento corto (`auth_tokens`); límite de intentos en esa ruta; **la misma respuesta exista o no el correo**, para que nadie averigüe qué correos están registrados; y cierre de las demás sesiones al cambiar la contraseña.

## 2. Avisos y mensajes

| Rasgo | Estado | Dónde |
|---|---|---|
| Ventana de confirmación | Especificado | `docs/09` §8 |
| Tarjeta en la esquina | Especificado | `docs/09` §8 |
| Campana con historial | Especificado | `docs/09` §8 |
| Preferencias por canal y horas de silencio | Especificado | `notification_preferences` |
| Tope de 3 avisos por día y agrupación | Especificado | `docs/09` §8 |
| WhatsApp, como bolsa aparte | Especificado | `docs/01` §4.16, P17 |
| **Proveedor de correo saliente** | **No está** | — |
| **Dominio remitente, SPF, DKIM, DMARC** | **No está** | — |
| **Manejo de rebotes y quejas** | **No está** | — |
| **Catálogo de plantillas de correo** | **No está** | `template_code` existe; las plantillas no |
| Mensajería privada entre personas | **Fuera** | `docs/18` §2 |
| Foros del curso | Especificado | `docs/18`, módulo `Campus` |

> **El correo saliente es el hueco más caro de esta lista.** La plataforma manda recordatorios de examen y notas a las familias. Si caen en spam, el cliente no dice que falta configurar DKIM: dice que la plataforma no avisa. No aparece en ninguna prueba y se descubre con el primer colegio en producción. Ver §7, P47.

## 3. Enseñar y evaluar

| Rasgo | Estado |
|---|---|
| Cursos, secciones, recursos y archivos | Por construir · P48 |
| Tareas con entrega y plazo | Por construir · P49 |
| Encuestas | Por construir · P49 |
| Consumir paquetes SCORM | Por construir · P49 |
| 62 tipos de actividad propios | Especificado · P06, P08, P43 |
| Banco de preguntas por materia | Especificado · P05 |
| Importar desde Moodle XML, docx, xlsx, csv | Especificado · P09 |
| Evaluaciones con reloj, intentos y vigilancia | Especificado · `docs/09` |
| Libro de calificaciones y escalas | Especificado · `docs/17`, `docs/18` |
| Calificación por competencia y actas oficiales | Especificado · P45 |
| Certificados | Por construir · P52 |
| Insignias y logros | Especificado · `docs/01` §4.13 |
| Asistencia | Por construir · P52 |
| Clases en vivo | Especificado · P19, `LiveClasses` |
| Antiplagio | **No está** |
| Wiki, taller entre pares, base de datos | **Fuera** · `docs/18` §2 |

## 4. Vender y cobrar

| Rasgo | Estado |
|---|---|
| Catálogo, carrito y cupones | Por construir · P50 |
| Pasarela, tarjeta, Yape, Plin, transferencia, efectivo | Especificado · `docs/02` §8 |
| Venta en cuotas y bloqueo por cuota vencida | Especificado · P25 |
| Facturación electrónica SUNAT | Por construir · P51 |
| Planes, derechos y consumos | Por construir · P12 y P54 |
| CRM de ventas de NexoSkill | Por construir · P53, `docs/19` §5 |
| CRM de clientes de la institución | Especificado · `docs/25` |
| **Automatizaciones configurables** | **No está** |

> **Dos CRM distintos, y conviene no confundirlos.** El de `docs/19` §5 es **tuyo**: los prospectos que quieren comprar NexoSkill, con su embudo de seis etapas. El de `docs/25` es **de tu cliente**: la academia siguiendo a sus propios alumnos. En colegios y jardines los dos están apagados.

> **Automatizaciones: lo que hay y lo que no.** Hay avisos programados fijos —24 h y 1 h antes de una evaluación, 10 minutos antes de una clase, 5 y 1 días antes de una cuota, resumen diario al docente— y la regla de que todo prospecto abierto lleva una próxima acción con fecha. Lo que **no** hay es un motor que la institución configure: nada de «si el alumno no entra en 7 días, mándale esto», ni secuencias de correos, ni reparto automático de prospectos, ni recuperación de carrito. Ver §7, P47.

## 5. Operar la plataforma

| Rasgo | Estado |
|---|---|
| Panel con tableros y listas | Por construir · P54 y P32, `docs/21` |
| Generador de reportes | Especificado · P46 |
| Auditoría de acciones | Especificado · `audit_events` |
| Respaldo: pérdida máxima 15 min, recuperación en 4 h | Especificado · `docs/01` §5 |
| Soporte y reclamos | Por construir · P53 |
| Textos y marca del sitio | Por construir · P53 |
| **Página de estado del servicio** | **No está** |
| Ayuda, manuales y guías | Especificado · P44 |

## 6. Cómo se usa

| Rasgo | Estado |
|---|---|
| Instalable como PWA | Especificado · P21 |
| Accesibilidad: teclado, lector de pantalla, contraste | Especificado · P21, `docs/29` |
| Funciona desde 360 px | Especificado · `docs/29` |
| Guardado automático y reconexión en examen | Especificado · `docs/09` |
| Aplicaciones nativas | **Fuera** · `docs/01` §1.2 |
| **Más de un idioma** | **No está** · solo español de Perú |

---

## 7. P47 · Lo que falta de plataforma

Reúne lo que esta revisión encontró sin dueño. No es un módulo: son cinco piezas sueltas que ninguna plataforma puede no tener.

**a) Correo saliente.** Proveedor, dominio remitente propio con SPF, DKIM y DMARC, manejo de rebotes y quejas, y el catálogo de plantillas que hoy solo existe como `template_code`. Una dirección de respuesta real, no `no-responder@`.
- **Acepta:** el dominio pasa una prueba pública de autenticación de correo; un rebote duro marca la dirección y deja de intentarse; cada `template_code` tiene su plantilla en los dos canales; ninguna plantilla lleva un enlace externo que no sea del propio dominio.

**b) Verificación de correo y sesiones.** Verificar la dirección al registrarse, y una pantalla donde la persona ve sus sesiones abiertas y las cierra.
- **Acepta:** una cuenta sin verificar no recibe avisos por correo ni aparece en los informes de entregabilidad; cambiar la contraseña cierra las demás sesiones.

**c) Automatizaciones.** Un motor de reglas que configure la institución: condición, acción, canal y tope. Las primeras cinco reglas vienen cargadas (alumno inactivo, cuota por vencer, tarea sin entregar, prospecto frío, racha en riesgo).
- **Acepta:** una regla no puede saltarse el tope de 3 avisos diarios ni las horas de silencio de `docs/09` §8; una regla mal hecha no puede mandar a más personas de las que su autor administra; se puede ver qué mandó cada regla y a quién.

**d) Página de estado del servicio.** Fuera de la infraestructura principal, con el historial de incidentes. Cuando el examen de una universidad no carga, el cliente necesita mirar algo que no sea la plataforma caída.
- **Acepta:** sigue en pie con la aplicación apagada.

**e) Decidir sobre el idioma.** Hoy es español de Perú con textos en archivos de traducción, que es la mitad del trabajo. **Decisión de dirección:** si se vende fuera del Perú —y ya hay un cliente en España— hace falta resolver variantes del español, formatos de fecha y moneda. Si no, se deja escrito que es un producto para el Perú y se deja de pagar el costo de mantener los archivos.

**Depende de** P03 para las cuentas y de P17 para los canales.

---

## 8. Lo primero que hay que hacer con este documento

Antes de repartir paquetes, recorre las filas «Por construir» y confirma que su paquete tenga responsable. Son lo que cualquier cliente da por hecho, así que nadie las pide y se notan solo cuando faltan.
