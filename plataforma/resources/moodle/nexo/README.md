# Pregunta NexoSkill (qtype_nexo)

Tipo de pregunta para Moodle 5.2 y 5.3. Muestra y califica preguntas de un banco de NexoSkill dentro del cuestionario de Moodle.

1. Administración del sitio → Extensiones → Instalar complementos, y sube el `.zip`.
2. Pega la dirección de la institución y la clave de conexión. Las da NexoSkill en Configuración → Conexión con Moodle.
3. Pulsa «Probar conexión».

- No se envía el nombre, el correo ni el número del alumno: solo una referencia al azar y su respuesta.
- Si NexoSkill no responde en 5 segundos, la pregunta queda en «requiere calificación» y se vuelve a intentar cada 5 minutos. Nunca se pone cero por eso.
- Funciona con «Retroalimentación diferida» e «inmediata». Con cualquier otro comportamiento se usa la diferida.
- No funciona en la aplicación móvil de Moodle.

Licencia: GNU GPL v3 o posterior.
