# NexoSkill · Video Interactivo v21

El docente pega el enlace de un video y coloca preguntas en el momento que quiere, como en H5P, pero con el motor propio. El video sigue en su sitio: NexoSkill no lo aloja ni lo copia.

Prototipo: *Ver como docente → un curso → Modo edición → Añadir → Video → Agregar preguntas al video*. Código: `prototipo/fuente/ivid.js`.

## 1. De dónde puede venir

| Origen | Qué pega el docente | Cómo se controla |
|---|---|---|
| YouTube | Enlace normal, corto, Shorts o código para insertar | API oficial de iframe de YouTube |
| Vimeo | Enlace normal o «no listado» (guarda su clave) | `@vimeo/player` |
| Bunny Stream | Enlace o código para insertar (`…/embed/{biblioteca}/{video}`) | Biblioteca `player.js` |
| Archivo | Dirección `https` de un `.mp4`, `.webm` o `.m3u8` | Elemento `<video>`; para `.m3u8`, `hls.js` |

**Otros sitios:** para poner una pregunta en el segundo 35 hay que saber en qué segundo va el video. Un sitio que no lo informa (Drive, por ejemplo) no sirve; se ofrece como enlace normal. Para agregar uno nuevo se escribe otro adaptador, sin tocar lo demás. Muchos reproductores usan el mismo protocolo `player.js`.

```ts
interface VideoPlayer {
  play(): void; pause(): void; seek(sec: number): void;
  on(e: 'ready'|'time'|'play'|'pause'|'ended'|'error', f: (v?: number) => void): void;
  destroy(): void;
}
```

El prototipo habla con los reproductores por mensajes, sin cargar sus bibliotecas. **En el producto usa las oficiales**: los mensajes de YouTube no están documentados y pueden cambiar.

## 2. Reglas de cada sitio
- **YouTube prohíbe poner algo encima de su reproductor.** Por eso la pregunta aparece **debajo** y el video queda en pausa y visible. En los demás aparece sobre el video. Fuente: [requisitos de YouTube](https://developers.google.com/youtube/terms/required-minimum-functionality).
- YouTube exige recibir el dominio de la página. Envía `Referrer-Policy: strict-origin-when-cross-origin` en todo el sitio y en el marco; sin eso muestra el error 153. No se puede probar abriendo un archivo local.
- No quites ni tapes los controles, la marca ni los anuncios de YouTube. Si necesitas un reproductor limpio, usa Bunny o Vimeo.
- En Bunny y Vimeo se puede limitar el video a `nexoskill.com` y sus subdominios. Si un cliente usa dominio propio, hay que agregarlo allí.
- Nada se reproduce solo. El reproductor se carga al tocarlo.
- Un video «oculto» de YouTube lo ve cualquiera con el enlace. Para contenido pagado, usa Bunny con enlace firmado: el servidor lo firma y vence.

## 3. Qué se puede colocar

| Pausa | `kind` | Detalle |
|---|---|---|
| Opción única, verdadero o falso, varias respuestas, completar, respuesta corta | `QUESTION` | En el prototipo. Completar y respuesta corta aceptan varias formas, sin importar tildes ni mayúsculas |
| Cualquiera de los 62 tipos | `QUESTION` | En el producto, desde el banco: un circuito, una fórmula, tocar una imagen |
| Decisión | `BRANCH` | Cada opción lleva a otro minuto |
| Texto | `NOTE` | Aclaración en pantalla |
| Enlace | `LINK` | Solo `https`. Se abre en otra pestaña |

Por pregunta: **obligatoria u opcional**, explicación y **«si falla, volver al minuto…»**. Esta última hace que vuelva a ver la parte y responda otra vez.

Por video: no permitir adelantar, aciertos mínimos para completarlo y si **tiene nota**. Si la tiene, entra en Calificaciones del curso con su peso (`docs/18` §5).

## 4. El editor
1. Reproducir, pausar en la idea importante y tocar **Agregar en 0:35**.
2. Elegir el tipo y escribir.
3. Mover la marca arrastrándola o escribiendo el minuto. Las marcas se ven sobre la línea de tiempo.
4. **Probar como alumno** y guardar. No deja guardar una pausa incompleta y dice cuál es.

La duración la informa el reproductor; nunca se le pide al docente. Si el docente cambia el video por otro más corto, las pausas que sobran se marcan para revisar: no se borran solas.

## 5. Calificación y seguridad
- **Se cuenta el primer intento.** Los siguientes son para aprender. Nota = aciertos al primer intento ÷ preguntas con respuesta.
- Las preguntas que un camino dejó atrás **no cuentan en contra**.
- El navegador recibe la pregunta sin la clave. Cada respuesta se envía y el servidor la corrige, igual que en un cuestionario. En un video con nota, la respuesta correcta se muestra después de responder.
- El servidor acepta una respuesta solo si las pausas obligatorias anteriores están resueltas.
- **«No adelantar» es una ayuda, no un control.** El avance lo informa el navegador: alguien con conocimientos puede alterarlo. Lo que sí prueba algo es responder bien. Para un examen importante usa un cuestionario.
- Guarda el avance cada 10 segundos y al pausar. Al volver, continúa donde quedó.

## 6. Accesibilidad
- Al aparecer la pregunta, el foco pasa a ella; al seguir, vuelve al video. Todo funciona con teclado.
- Pide subtítulos: si el video no los tiene, se le avisa al docente.
- En pantallas angostas, la pregunta va debajo del video en todos los orígenes.

## 7. Datos
`video_lessons` (origen y reglas), `video_checkpoints` (pausas), `video_progress` (hasta dónde llegó) y `video_checkpoint_answers` (primer intento). La actividad es `course_activities.type = 'VIDEO'`. El recurso `VIDEO` que ya existe queda para videos sin preguntas.

Al publicar el curso, las pausas entran en `course_versions.snapshot`. Las claves, nunca.

## 8. Pruebas de aceptación
1. Los 4 orígenes cargan, informan la duración, pausan en el segundo indicado (±0.5 s) y continúan. **Probar con videos reales y en Safari de iPhone.**
2. Con YouTube, ningún elemento queda sobre el reproductor.
3. Darle reproducir desde el propio reproductor con una pregunta abierta vuelve a pausarlo.
4. Un enlace de canal, uno sin `https` y un sitio no admitido se rechazan con su motivo.
5. Fallar con «volver al minuto» regresa y pregunta otra vez; la nota conserva el primer intento.
6. Saltar por una decisión no baja la nota.
7. La respuesta de la API no contiene la clave antes de responder.
8. Un video borrado o privado muestra un aviso y no bloquea el resto del curso.
