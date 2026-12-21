# NexoSkill · Sistema de Diseño v21.1

**Manda sobre el aspecto de todo el producto.** Donde `docs/14` §1 o `docs/24` §8 digan otra cosa, vale este documento; los dos siguen valiendo para cuándo se usa cada edición y qué módulos trae.

Lo construye **P39**. Conviene cerrarlo **antes de P08**, para que los 24 formularios que faltan nazcan con el sistema puesto y no haya que repintarlos.

Referencia viva: `prototipo-v211/`.

---

## 1. Por qué existe

Hasta la v21, toda la especificación visual eran doce filas de tabla: una tipografía, un radio y una palabra de carácter por edición. El prototipo tenía 33 variables CSS que nadie documentó.

Para un producto cuyo argumento de venta es «es amigable, no como Moodle», eso no alcanza. El cliente que se fue este año no se fue por el motor de cálculo.

---

## 2. Las dos capas, sin cambios

1. **Edición** (`tenant_profiles.edition`): el aspecto base que trae el plan. Cuatro: `KIDS`, `SCHOOL`, `HIGHER`, `COMPANY`.
2. **Marca** (`tenant_settings`): logo y color del cliente, encima.

**La marca cambia** el acento, la barra, los botones y el logo.
**La marca no cambia** los colores de estado de §3.1 ni los cinco colores de los mundos infantiles.

---

## 3. Tokens

Toda regla de color, tipografía, espaciado, radio y sombra sale de un token. **Prohibido escribir un valor a mano en un componente.** Las cuatro ediciones se obtienen cambiando tokens: nunca con `if edition == …` ni con un componente por edición.

### 3.1 Estado: iguales en las cuatro ediciones

Son los que dicen si algo está bien o mal. Si cambiaran por cliente, el alumno tendría que reaprender el significado del color en cada aula.

| Token | Valor | Para |
|---|---|---|
| `--ok` | `#117C55` | Correcto |
| `--ok-sup` | `#E3F7EE` | Fondo de correcto |
| `--bad` | `#C8362F` | Incorrecto |
| `--bad-sup` | `#FDEAE8` | Fondo de incorrecto |
| `--warn` | `#A05D0C` | Pendiente, por profundizar |
| `--warn-sup` | `#FDF2E2` | Fondo de pendiente |
| `--lock` | `#606E7F` | Bloqueado, sin permiso |

**Los cuatro cumplen 4.5 a 1 sobre su propio fondo y sobre `--bg`, `--sup` y `--sup2` de las cuatro ediciones**, comprobado el 17/12/2026. El peor caso es 4.50. La versión anterior de esta tabla afirmaba lo mismo y era falsa: `--ok` daba 3.9, `--warn` 3.8 y `--lock` 3.9. **No cambies estos valores sin recalcular los doce pares.** **El color nunca es la única señal:** cada estado lleva además un icono y una palabra.

### 3.2 Por edición

| Token | `KIDS` | `SCHOOL` | `HIGHER` | `COMPANY` |
|---|---|---|---|---|
| `--pri` acento | `#7A3FD4` | `#0E7882` | `#15497A` | `#243B53` |

> **El acento es texto además de fondo**, en los botones secundarios y en los chips. Los cuatro cumplen 4.5 a 1 como texto sobre `--sup`, `--bg` y `--sup2`, **y** con texto blanco encima. El de `SCHOOL` era `#0E7C86` y daba 4.33 sobre `--sup2`: se corrigió el 17/12/2026. Si cambias un acento, comprueba las cuatro combinaciones.
| `--ink` texto | `#26203A` | `#16222E` | `#152230` | `#11202C` |
| `--mut` texto secundario | `#6A6080` | `#5A6B7A` | `#5B6B7B` | `#5A6775` |
| `--bg` fondo | `#FFF8EC` | `#F6F9FB` | `#FBFCFD` | `#FFFFFF` |
| `--sup` tarjeta | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `--sup2` panel, barra, encabezado de tabla | `#FBEFD9` | `#E9F1F5` | `#EEF3F7` | `#F1F4F7` |
| `--line` | `#EADFC8` | `#DCE6EC` | `#E1E8ED` | `#D8DEE4` |
| `--fuente` | Baloo 2 | Nunito | Source Sans 3 | Archivo |
| `--r-card` radio de tarjeta | `28px` | `20px` | `8px` | `4px` |
| `--r-btn` radio de botón | `22px` | `16px` | `6px` | `4px` |
| `--toque` alto mínimo de control | `94px` | `56px` | `44px` | `40px` |
| `--peso` sombra inferior del botón | `6px` | `4px` | `0` | `0` |
| `--sombra-1` reposo | `0 1px 2px rgba(38,32,58,.07), 0 2px 8px rgba(38,32,58,.05)` | `0 1px 2px rgba(22,34,46,.07), 0 2px 8px rgba(22,34,46,.05)` | `0 1px 2px rgba(21,34,48,.06), 0 2px 6px rgba(21,34,48,.04)` | `0 1px 2px rgba(17,32,44,.06)` |
| `--sombra-2` elevado | `0 4px 8px rgba(38,32,58,.10), 0 12px 28px rgba(38,32,58,.10)` | `0 3px 6px rgba(22,34,46,.09), 0 10px 24px rgba(22,34,46,.09)` | `0 2px 4px rgba(21,34,48,.08), 0 8px 20px rgba(21,34,48,.07)` | `0 2px 4px rgba(17,32,44,.08)` |

Las tipografías se sirven desde el propio dominio, sin servicios externos (`docs/15` §7).

### 3.3 Espaciado y tipografía: una sola escala

**Espaciado**, base 4: `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64`. Ningún valor intermedio.

**Tipografía**, razón 1.25: `13 · 15 · 17 · 20 · 25 · 31 · 39 · 49`. El cuerpo de texto es 17 en `KIDS` y `SCHOOL`, 15 en `HIGHER` y `COMPANY`.

El escalón de **49** es el título de página. Existe porque sin él la edición formal se ve tímida: un `h1` de 25 px sobre una pantalla de 1,000 px de ancho no manda sobre nada, y todo el producto parece sin terminar. Se usa **una sola vez por pantalla** y nunca dentro de una tarjeta. En `COMPANY`, que prioriza datos por pantalla, el título de página es 39.

**Las tres cosas de arriba —`--sup2`, la escala de sombra y el escalón de 49— se agregaron el 17/12/2026**, cuando la demo del centro de salud se vio plana. La causa no era el encargo de ser sobrio: era que el sistema no tenía con qué construir jerarquía ni profundidad. Sobrio no es soso.

---

## 4. El lenguaje amigable

Aplica a `KIDS` y `SCHOOL`. Es lo que el cliente reconoce cuando dice «como Duolingo». **Se toma el lenguaje gráfico, no las mecánicas:** no se agrega ninguna forma de trabajo que el kit no tuviera ya.

| Regla | Cómo se cumple |
|---|---|
| **Una acción por pantalla** | Un solo botón primario a la vista. Si hay dos, el segundo es texto, no botón |
| **Aire** | Menos elementos por pantalla que Moodle, no más. 24 px entre bloques como mínimo |
| **Radios grandes y parejos** | Tarjetas, botones, campos e imágenes usan `--r-card` o `--r-btn`. Nunca un tercer radio |
| **Paleta corta** | El acento, los tres de estado y los grises. Nada más en una pantalla de alumno |
| **Botones con peso** | Sombra inferior sólida de `--peso`; al tocar baja esos píxeles y la sombra desaparece |
| **Retroalimentación que ocupa espacio** | Franja al pie, ancho completo, 72 px de alto como mínimo, con `--ok-sup` o `--bad-sup`, su icono, el veredicto y el botón de continuar |
| **Ilustración plana** | Vectorial, de la biblioteca de medios. Nunca fotografía de banco de imágenes |
| **Transiciones cortas** | 120 a 180 ms. Con `prefers-reduced-motion`, ninguna |

En `HIGHER` y `COMPANY` manda `docs/24` §8: sin dibujos de colores, sin signos de exclamación, sin premios a la vista.

---

## 5. Componentes base

Los que cualquier pantalla puede necesitar. Cada uno tiene sus cuatro estados obligatorios: vacío, cargando, error y sin permiso (`docs/05` §2).

| Componente | Notas |
|---|---|
| Botón primario, secundario y de texto | El primario lleva `--peso`. Alto mínimo `--toque` |
| Tarjeta | Radio `--r-card`, borde `--line`, sin sombra salvo al arrastrarse |
| Opción de respuesta | Alto mínimo `--toque`, letra o icono a la izquierda, estado por color **y** por icono |
| Franja de resultado | §4. Nunca un texto chico al costado |
| Nodo de camino | §6 |
| Insignia de estado | Color, icono y palabra |
| Campo de texto y de fórmula | El de fórmula abre el teclado de MathLive y ofrece «Escribir como texto» |
| Barra de avance | Sin porcentaje numérico en `KIDS` |
| Diálogo | Nunca tapa el contenido en `KIDS`: ahí se navega a pantalla completa |

---

## 6. Lo que dibuja el navegador

Las partes que nadie diseña llegan con los valores por defecto del navegador, que no pertenecen a ningún sistema. Se tematizan desde la paleta:

| Qué | Cómo |
|---|---|
| Selección de texto | Fondo `--pri` al 16%, texto `--ink` |
| Cursor de escritura | `caret-color: var(--pri)` |
| Anillo de foco | 2 px de `--pri` con 2 px de separación, visible con teclado, nunca suprimido |
| Barra de desplazamiento | Pulgar `--line`, pista transparente; en KIDS más gruesa |
| Subrayado de enlace | Separado del texto, grosor 1.5 px, color del texto |
| Cifras en tablas y notas | `font-variant-numeric: tabular-nums`, para que las columnas alineen |

Es lo más barato que distingue una pantalla construida de una ensamblada, y lo que más se olvida.

## 7. Camino visual · P42

Un nodo por tema, en el orden de la ruta del alumno. Es una **vista alterna de la lista**, no otra pantalla: salen de la misma consulta y muestran los mismos estados de `docs/27` §6.1.

| Estado del tema | Nodo |
|---|---|
| `QUEUED` En cola | Contorno `--line`, relleno `--sup` |
| `EXPLORING` En curso | Relleno `--pri`, anillo de avance |
| `NEED_DEPTH` Por profundizar | Relleno `--warn-sup`, borde `--warn`, icono de bandera |
| `PROFICIENT` | Relleno `--ok`, con marca |
| `MASTERED` Dominado | Relleno `--ok`, con marca y corona |

- El alumno elige vista y la elección se recuerda.
- El camino es navegable con teclado: tabulador entre nodos, Enter para entrar.
- Con lector de pantalla se anuncia como lista ordenada, con el estado en palabras.
- Con 40 temas sigue siendo usable: se agrupa por bloques y se desplaza en vertical.
- **No hay vidas, ni corazones, ni pérdida de avance por fallar.** No se agrega ninguna mecánica nueva.

---

## 8. Imágenes: cuándo se buscan y cuándo se generan

Decisión de la dirección del 17/12/2026. **El corte es por tipo de imagen, no por tipo de cliente.**

| Tipo | De dónde sale | Por qué |
|---|---|---|
| **Diagrama técnico** — anatomía, circuitos, mapas, estructuras, líneas de tiempo, gráficos de datos | **Biblioteca de medios.** Nunca generado | Enseña un hecho. Un corazón generado sale con cámaras de más y el docente no siempre lo nota |
| **Ilustración narrativa o decorativa** — la escena de un cuento, un animal, un personaje, un fondo | **Se puede generar con IA** | No hay nada que equivocar, y queda mejor que cualquier biblioteca |

- **En duda, biblioteca.** Si la imagen enseña un hecho, es diagrama.
- Una imagen generada lleva marca de origen en `media_library.origin` y pasa por la misma revisión que todo lo hecho con IA: nada se publica sin `reviewed_by`.
- La generación gasta créditos y el costo se muestra antes. La biblioteca no cuesta nada por uso.
- La IA **nunca dibuja un diagrama técnico**, ni siquiera a pedido del docente. Si se lo piden, ofrece buscarlo en la biblioteca o subir el suyo.
- Las reglas de licencia de `docs/28` §4.3 valen igual para las dos: fuente, licencia y atribución, o no se publica.

Lo construye P41.

## 9. Qué revisar antes de dar P39 por terminado

1. Existe un archivo de tokens y ningún componente nuevo lleva un color, un radio o un espaciado escrito a mano.
2. Las cuatro ediciones salen del mismo componente, solo cambiando tokens.
3. El contraste de texto sobre cada color de marca se calcula y se corrige solo, 4.5 a 1 como mínimo.
4. Ningún estado se comunica solo con color.
5. Una persona ajena al proyecto distingue sin ayuda una captura de `HIGHER` de una de `SCHOOL`.
6. Todo funciona desde 360 px, con teclado, y respeta `prefers-reduced-motion`.
7. Un intento de generar un diagrama técnico se rechaza y ofrece la biblioteca en su lugar.
