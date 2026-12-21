# NexoSkill · Estilos por Plan y Modo Infantil v21

## 1. Dos capas

> Aquí «edición» es la apariencia del producto. No la confundas con `course_editions`, que son los grupos de alumnos.

1. **Edición** (`tenant_profiles.edition`): la apariencia base que trae el plan.
2. **Marca** (`tenant_settings`, con la pantalla de apariencia que ya existe en `Tenancy`): logo y colores del cliente, encima.

| Edición | Para | Letra | Bordes | Carácter |
|---|---|---|---|---|
| `KIDS` Infantil | Jardín, 3 a 11 años | Baloo 2 | Muy redondos | Colores intensos, dibujos, voz |
| `SCHOOL` Escolar | Colegio, academia | Nunito | Redondos | Vivo, sin infantilizar |
| `HIGHER` **Formal** | Universidad, instituto, centro | Source Sans 3 | 5 a 9 px, líneas finas | Ejecutivo y sobrio; el contenido manda |
| `COMPANY` **Formal compacto** | Empresa | Archivo | Rectos | Directo, más datos por pantalla |

Cómo se ve cada uno, con sus valores por defecto: `docs/24` §8. **Los tokens, la paleta, la escala tipográfica y los componentes base están en `docs/29`, que manda sobre el aspecto de las cuatro ediciones.** Los estilos del formal están en `prototipo/fuente/head.html`, bloque «aspecto formal».

- La marca cambia botones, barra, acento, logo y letra. **No cambia** los colores de correcto e incorrecto, ni los cinco colores de los mundos infantiles.
- El sistema calcula si el texto se lee sobre cada color (contraste 4.5 a 1) y lo corrige u oscurece solo.
- Una institución puede tener grupos con distinta apariencia: inicial con `KIDS` y secundaria con `SCHOOL`. El grupo manda sobre la institución. Guarda la excepción en `module_overrides.group_editions`.
- El editor de marca del prototipo importa colores de un CSS pegado o del logo.

## 2. Modo infantil
Referencia: *Ver como niño* en el prototipo. Código en `prototipo/fuente/kids.js`.

**Cómo está pensado**
- **No hace falta leer.** Cada indicación se escucha y se puede repetir. Los botones llevan dibujos.
- Cinco mundos, cada uno con un color y un camino de 5 juegos: Números, Letras, Formas y colores, Animales, Pensar.
- Tres edades con contenido distinto: **3 a 5**, **6 a 8** y **9 a 11**. La de 9 a 11 usa el motor general con apariencia infantil.
- Partidas de 1 a 4 actividades. Siempre se termina ganando al menos una estrella.
- Equivocarse no resta: suena suave, dice «casi, prueba otra vez» y deja seguir.
- El premio es una **figurita por juego nuevo**, sin azar.

**Tipos de juego (8 mecánicas, 26 juegos para 3 a 8 años):** contar, tocar la cantidad, primera letra, figura, seguir el orden, el intruso, sumar, restar, reloj, letra que falta, armar la palabra, clasificar en canastas, sombras, parejas, ordenar por tamaño o número, trazar letras y números, reventar burbujas.

**Reglas de interfaz**
- Botones de 94 px como mínimo en celular.
- Todo se resuelve **tocando**; arrastrar es opcional. Trazar tiene el botón «Ayúdame».
- Una sola instrucción por pantalla, de menos de 12 palabras.
- Sin texto chico, sin menús ocultos, sin ventanas que tapen el juego.
- Respeta `prefers-reduced-motion`.

## 3. Protección de los niños
Aplica a menores de 14 años (ver `docs/07` §1).

| Regla | Cómo se cumple |
|---|---|
| Autorización antes de empezar | `consents` con `MINOR_PROCESSING`, de madre, padre o tutor, o recabada por la institución |
| Datos mínimos | Apodo y rango de edad. Sin foto, apellido, correo ni fecha exacta en las tablas infantiles |
| Sin presión | No hay compras, publicidad, ranking, rachas que se pierden, sorteos ni cuentas regresivas |
| Sin contacto | No hay chat, duelos, comentarios ni enlaces externos |
| Tiempo | Límite diario configurable, 20 minutos por defecto. Al llegar, el colibrí «tiene sueño» y termina sin castigo |
| Zona de adultos | Ajustes detrás de una puerta. En el prototipo es una multiplicación: **solo frena a los pequeños**. En producción pide el PIN del adulto |
| Voz | La lectura en voz alta ocurre en el equipo. No se graba al niño |
| Sin perfilado | No se usan sus datos para publicidad ni para entrenar modelos |

- La base impide que el niño cambie su límite, sus estrellas o sus figuritas. El apoderado verificado sí cambia el límite.
- **Formas de ingreso:** cinco, en `docs/25` §5, que manda sobre este punto.
- **Ingreso en el nido:** código QR del aula y el niño toca su dibujo. El QR caduca al terminar la jornada y solo funciona en equipos autorizados. Sin contraseñas.
- El tiempo lo cuenta el servidor con pulsos de 1 minuto; el navegador no decide.

## 4. Zona de familia y docentes

> El portal completo de familia, maestra y dirección está en `docs/22` §3.1. Aquí, solo lo que sale de los juegos.

Minutos de hoy, juegos terminados, estrellas por mundo y en qué necesitó más intentos, con una sugerencia para hacer juntos. Sin comparaciones con otros niños y sin lenguaje de diagnóstico: se dice «necesitó más intentos», nunca «tiene dificultades de aprendizaje».

## 5. Pendiente de validar
- Una docente de inicial debe revisar el contenido y la progresión por edad, y contrastarla con el Currículo Nacional.
- Probar con 5 niños por grupo de edad, con permiso de sus familias, antes de publicar.
- La voz depende del equipo. Para una voz pareja, graba las indicaciones con una persona.
