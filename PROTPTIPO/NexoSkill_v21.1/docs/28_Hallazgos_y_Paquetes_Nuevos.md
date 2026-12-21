# NexoSkill · Hallazgos y Paquetes Nuevos v21.1

Addendum al kit v21. Recoge lo revisado el 17/12/2026 sobre los documentos `01` a `27`, el SQL, el prototipo y el código de `referencia/`, más las decisiones que tomó la dirección ese mismo día.

**No reemplaza ningún documento.** Donde este addendum y otro documento digan cosas distintas, manda el otro, salvo en los cinco paquetes nuevos de §4, que no existen en ninguna parte del kit.

---

## 1. Qué se verificó

Se ejecutaron las seis suites de `referencia/` y **las seis pasan**:

| Suite | Resultado |
|---|---|
| `exam_scoring.py` | Comportamientos, nota y política de intentos |
| `math_evaluator.py` | 11 equivalentes, 6 distintas, 12 rechazadas. p95: 26 ms |
| `equation_checker.py` | 13 respuestas a ecuaciones diferenciales |
| `circuit_solver.py` | 5 problemas de examen y 3 circuitos imposibles rechazados |
| `CourseGrade.php` | 13 casos de nota final |
| `GradingScale.php` | Base 10, base 20 y letras; 7 entradas inválidas rechazadas |

El prototipo son **43 archivos de JavaScript escritos a mano** que `build.py` concatena. No se generó con IA. La IA se invoca en dos funciones de `inst.js` (`aig` para crear preguntas, `sug` para sugerir nota) y solo funcionan al abrir el archivo dentro de un visor con IA.

---

## 2. Decisiones de la dirección, 17/12/2026

| Tema | Decisión |
|---|---|
| **Versión de Moodle** | La plataforma de la UNI la provee GRUPO DE SOLUCIONES CREATIVAS y está en **5.2**. El mínimo de `docs/12` se mantiene. No hay que dar soporte a 4.x |
| **Química con estructuras moleculares** | **Fuera de alcance.** Se retira de la lista de `docs/15` §8 |
| **Alcance del caso UNI** | Solo exámenes matemáticos. No necesita hotspot, biblioteca de imágenes, camino visual, CRM ni editor tipo H5P |
| **Planes de universidades** | Se cobran **por ciclo**, no por mes |
| **Qué se toma de Duolingo** | **Solo el lenguaje visual.** El modelo de trabajo se queda como está planteado en el kit. No se agregan mecánicas nuevas |
| **Imágenes para actividades** | **Biblioteca curada**, no generación con IA. Motivo en §4.3 |
| **Posicionamiento frente a Aptio SCORM** | Son productos distintos: Aptio entrega una cápsula portable a cualquier LMS; NexoSkill entrega material vivo dentro de la plataforma. No compiten |

---

## 3. Lo que ya existe y no se debe volver a construir

Antes de abrir cualquier paquete de §4, confirmar que no se está duplicando esto:

| Necesidad que se planteó | Ya está en |
|---|---|
| Reemplazo de Wiris sin costo de licencia | `docs/15`: TipTap + MathLive + MathML + SymPy. Licencias: cero |
| Que los exámenes de Moodle corran en el servidor del SaaS | `docs/12` §3, plugin `qtype_nexo` |
| Autoformación con temas, niveles y retroalimentación | `docs/27` §6 y `docs/25` §1 y §2 |
| CRM de clientes, pago por tema, simulacros | `docs/25` §1, §3 y §4 |
| Material educativo sin el costo del SCORM | `docs/24` §7: lección, cuento, ficha, guía, caso y sesión |
| Padres que entran a ver el avance | `docs/01` §4.15, portal de apoderados |
| Diseño distinto según la edad | `docs/14` §1, cuatro ediciones |
| Clientes que no quieren gastar en IA | El motor y los formularios funcionan sin ella |
| Racha, insignias, ligas, misión de hoy, flashcards, duelos | `docs/01` §4.12 y §4.13 |
| Importar 120 preguntas rápido | `docs/05` P09: 200 preguntas con 50 imágenes en menos de 3 minutos |

---

## 4. Paquetes nuevos

Cinco. Ninguno existe hoy en el kit. Se numeran a continuación de los 38 de `docs/05`.

### 4.1 · P39 Sistema de diseño

**El hueco.** Toda la especificación visual de NexoSkill son unas doce filas de tabla entre `docs/14` §1 y `docs/24` §8: una tipografía, un radio de borde y una palabra de carácter por edición. El prototipo tiene 33 variables CSS que alguien definió sobre la marcha y que no están documentadas en ningún documento. Para un producto cuyo argumento de venta es «es amigable, no como Moodle», el aspecto visual está menos especificado que el cálculo de circuitos.

**Qué se construye.** Un sistema de diseño documentado, con tokens, y aplicado parejo a las cuatro ediciones. La referencia visual para `SCHOOL` y `KIDS` es el lenguaje gráfico de Duolingo, **no sus mecánicas**:

- Una sola acción por pantalla, grande e imposible de no ver
- Aire generoso: menos elementos por pantalla que Moodle, no más
- Radios grandes y parejos en tarjetas, botones, campos e imágenes
- Paleta corta y saturada, con un color fijo por estado: correcto, error, pendiente, bloqueado
- Botones con peso: sombra inferior sólida que se hunde al tocar
- Retroalimentación que ocupa espacio: una franja de color abajo con el resultado, no un texto chico al costado
- Ilustración plana y simple, nunca fotografía de banco de imágenes
- Transiciones cortas que confirmen cada acción

La primera franja de la práctica en dos paneles del prototipo ya hace parte de esto. Lo que falta es convertirlo en sistema.

**No cambia** los colores de correcto e incorrecto ni los cinco colores de los mundos infantiles, que `docs/14` §1 protege de la marca del cliente.

**Acepta.**
1. Existe un archivo de tokens y ningún componente nuevo usa un color, un radio o un espaciado escrito a mano.
2. Las cuatro ediciones se obtienen cambiando tokens, no componentes.
3. El contraste de texto sobre cada color de marca es 4.5 a 1 como mínimo, calculado y corregido solo, como ya exige `docs/14` §1.
4. Una persona ajena al proyecto distingue sin ayuda la edición `HIGHER` de la `SCHOOL` en una captura.
5. Funciona desde 360 px y respeta `prefers-reduced-motion`.

**Depende de** P01. Conviene cerrarlo antes de P08, para que los 24 formularios nazcan con el sistema puesto.

---

### 4.2 · P40 Reconversión al importar

**El hueco.** Hoy hay dos cosas separadas y falta el puente entre ellas. El importador de `docs/03` trae nueve tipos de Moodle XML (`multichoice`, `truefalse`, `matching`, `numerical`, `shortanswer`, `essay`, `cloze`, `ddwtos`, `gapselect`) y los trae **tal cual**: una opción múltiple entra como opción múltiple, igual de seca que en Moodle. La IA de `docs/13`, por su parte, crea preguntas **desde cero** sobre un tema. Nadie propone convertir lo importado en algo más interactivo.

**Qué se construye.** Un paso posterior al importador: la IA revisa las preguntas importadas y propone, para las que corresponda, convertirlas a uno de los 62 tipos. No genera código ni HTML; elige un tipo existente y lo llena con los datos de la pregunta original.

Ejemplo del caso real que lo motivó: 14 preguntas de opción múltiple sobre las partes del corazón se proponen como `hotspot` sobre un diagrama de la biblioteca de P41.

**Reglas.**
- La pregunta original **nunca se pierde**. La conversión es una versión nueva; la original queda disponible.
- Nada se publica sin `reviewed_by`, como ya exige la base para todo lo creado con IA.
- Gasta créditos. Se muestra el costo antes y se cobra solo lo entregado (`docs/26` §3).
- Una conversión que el motor no puede validar se descarta sola y no cuesta.

**Aprobación por lotes.** Con 120 preguntas la revisión una por una es viable. Con un banco de miles no lo es, y hay clientes con bancos así. `ai_review_items` se aprueba hoy de a una: este paquete agrega aprobar por lote, con el detalle a la vista y la posibilidad de sacar fichas del lote antes de aprobar.

**Antes de comprometer esto con un cliente**, pedirle su archivo XML y revisar dos cosas: si sus imágenes van en base64 dentro del XML, por el peso; y si usa tipos `calculated*`, que **no se convierten** y aparecen en el informe como no convertidos.

**Acepta.**
1. Un banco de 120 preguntas importado y reconvertido queda revisado y publicado en menos de una jornada de trabajo de una persona.
2. Ninguna pregunta original se pierde ni se modifica.
3. Un lote aprobado de 50 fichas produce 50 publicaciones y ningún duplicado, con 20 peticiones simultáneas.
4. Un XML con entidad externa se rechaza, como ya exige P09.

**Depende de** P09, P37 y P41.

---

### 4.3 · P41 Biblioteca de medios y actividades con imagen

**El hueco.** Dos partes.

Primero, **los tipos con imagen no tienen formulario**. `hotspot` aparece como «Tocar el dibujo» (tipo 21) y «Encuentra en la imagen» (tipo 36); `image_overlay` es un contrato heredado sin tarjeta propia. Los tres funcionan en el prototipo y los tres están marcados «Por construir» en `docs/10`: el motor sabe calificar dónde tocó el alumno, pero el docente no tiene pantalla para crear el suyo.

Segundo, **no hay biblioteca de medios en ninguna parte del kit**, ni regla sobre el origen de las imágenes. Lo único que dice `docs/02` §13 es que los SVG subidos se convierten a WebP.

**Biblioteca y generación, repartidas por tipo de imagen.** Decisión del 17/12/2026, detallada en `docs/29` §7.

- **Diagrama técnico** (anatomía, circuitos, mapas, estructuras): **biblioteca, nunca generado.** Un corazón generado sale con frecuencia con cámaras de más, y el docente no siempre lo nota. En material de estudio eso es inaceptable.
- **Ilustración narrativa o decorativa** (la escena de un cuento, un animal, un personaje): **se genera con IA.** No hay nada que equivocar, y resuelve lo que un nido o un colegio pide y una biblioteca no puede cubrir.

En duda, biblioteca: si la imagen enseña un hecho, es diagrama. La generación gasta créditos y añade un proveedor de imágenes al contrato; la biblioteca cuesta una vez.

**Qué se construye.**
- Una biblioteca de diagramas por materia, con imágenes de licencia libre y su atribución registrada.
- El formulario de `hotspot` e `image_overlay`: subir o elegir una imagen, marcar los puntos, nombrarlos, definir tolerancia.
- La IA busca en la biblioteca y propone los puntos. **No dibuja diagramas técnicos.**
- Generación de ilustración narrativa, con `media_library.origin` marcando el origen y revisión obligatoria.

**Licencias.** No se toman imágenes de una búsqueda de Google. Cada imagen de la biblioteca guarda su fuente, su licencia y su atribución, y esa atribución se muestra donde la licencia lo exija. Una academia que imprime un examen con una imagen sin licencia tiene un problema, y el responsable sería NexoSkill.

**Acepta.**
1. Un docente sin capacitación arma una actividad de «partes del corazón» con 6 puntos en menos de 10 minutos.
2. Toda imagen de la biblioteca tiene fuente, licencia y atribución registradas; no se puede publicar una sin ellas.
2b. Pedir que la IA dibuje un diagrama técnico se rechaza y ofrece la biblioteca; generar una ilustración narrativa sí funciona y queda marcada como generada.
3. La actividad se resuelve con teclado y con toques, no solo con mouse.
4. El punto correcto no viaja al navegador antes de cerrar el ítem.

**Depende de** P06 y P08.

---

### 4.4 · P42 Camino visual en Mi ruta

**El hueco.** `docs/27` §6.1 describe *Mi ruta* como «una fila por tema». Es una lista. El camino con nodos, que es lo que las academias reconocen cuando piden «una vista como Duolingo», existe solo en el modo infantil, donde `docs/14` §2 describe cinco mundos con su camino de cinco juegos.

**Qué se construye.** Una vista de camino para *Mi ruta* en academias y centros, con un nodo por tema y su estado. **No cambia el modelo de datos ni las reglas**: los estados (`QUEUED`, `EXPLORING`, `PROFICIENT`, `NEED_DEPTH`, `MASTERED`), los cinco niveles y `student_path_items` ya existen y se usan tal cual.

Es el paquete más barato de los cinco y de los que más se notan al vender.

**Acepta.**
1. La lista sigue disponible: el alumno elige vista y su elección se recuerda.
2. Los dos modos muestran exactamente los mismos temas y estados, de la misma consulta.
3. Funciona desde 360 px, con teclado y con lector de pantalla.
4. Con 40 temas en la ruta el camino sigue siendo usable.

**Depende de** P39 y P38.

---

### 4.5 · P43 Tipos de razonamiento

**El hueco.** Se buscó en los 57 tipos y en los 51 contratos: **cero menciones** a series numéricas, series de figuras, matrices lógicas, analogías, razonamiento abstracto y pruebas de atención o percepción. El catálogo está construido para ingeniería, medicina e infantil.

Esa familia la necesitan dos clientes a la vez: las academias preuniversitarias, por razonamiento matemático, y las academias de oposiciones y psicotécnicos.

**Qué se construye.** Parte se arma con lo que ya hay: `order` para series, `single` para analogías, `time_attack` para atención. Lo que necesita contrato propio es el contenido geométrico:

| Tipo | Por qué no sirve lo existente |
|---|---|
| Serie de figuras | La figura se genera a partir de reglas (rotación, relleno, cantidad), no es una imagen fija |
| Matriz lógica | Rejilla con una celda faltante y distractores construidos desde la misma regla |

**Acepta.**
1. Una figura de la serie se genera en el servidor desde su regla; el navegador no recibe la regla.
2. Cada alumno puede recibir otra variante de la misma serie, como ya ocurre con las paramétricas.
3. Los distractores salen de errores de razonamiento reales, no al azar.
4. Se resuelve con teclado.

**Depende de** P06 y P39.

---

### 4.6 · P44 Ayuda, manuales y guías

**El hueco.** Se buscó en los 29 documentos: **no hay centro de ayuda, ni manuales, ni guías, ni videos, ni primeros pasos para el docente.** Lo único que aparece con la palabra «soporte» es el permiso del personal de NexoSkill para entrar a la cuenta de un cliente, que es otra cosa.

Lo que sí hay son criterios del tipo «un docente sin capacitación crea un `drag_classify` en menos de 4 minutos». El kit apuesta a que la interfaz sea tan clara que no haga falta manual. Buena intención, pero no sustituye a la documentación, y menos en un colegio donde la profesora de primaria recibe la plataforma un lunes y da clase el martes.

**Qué se construye.** Centro de ayuda buscable por rol; ayuda contextual en crear curso, crear actividad, importar banco, armar evaluación y cobrar; una guía imprimible de dos caras por rol; y un recorrido de primeros pasos que se puede saltar y retomar.

**Acepta.** Criterio 61 de `docs/01`, y los cuatro de P44 en `docs/05`.

**Depende de** P39.

---

### 4.7 · Venta en cuotas (dentro de P25)

**El hueco.** Las piezas estaban todas y el flujo no las ofrecía. Existen `fee_plans`, `fee_subscriptions` y `fee_charges`; P25 ya construye el bloqueo por cuota vencida con la regla de que no interrumpe un examen en curso; y la venta asistida de `docs/21` §5 ya acepta cuotas. Pero `docs/22` §3.3 solo ofrecía al alumno plan mensual, curso de pago único o tema suelto.

**Qué se agrega.** Un curso o un paquete vendido en cuotas, donde cada cuota abre lo publicado hasta su fecha. La política al vencer la fija **cada institución**:

| Política | Qué pasa al vencer sin pagar |
|---|---|
| `KEEP_OPENED` *(por omisión)* | Conserva lo que ya tenía abierto y **todo su avance**. Solo lo publicado después queda en espera |
| `CLOSE_COURSE` | Se cierra el curso entero. El avance se conserva y vuelve al regularizar |
| `NO_CUT` | No se corta nada. Único valor admitido en jardines y colegios (`docs/07` §3) |

Pagar con atraso abre lo retenido sin pérdida, y un bloqueo nunca interrumpe un examen en curso.

**Acepta.** Criterio 60 de `docs/01`.

---

## 5. Reprioridad: P08 es lo primero para academias

`docs/10` marca **24 de los 57 tipos como «Por construir»**: funcionan en el prototipo, pero el docente no tiene formulario para crear los suyos. Entre ellos están los más vistosos: tocar el dibujo, mover una curva, caso clínico, escena con pausas, superficie 3D, dibujar el diagrama y decisiones con consecuencias.

P08 es a la vez la respuesta a las dos cosas que pide el cliente:

- **«Fácil de usar, sin saber HTML ni SCORM»**: el formulario es exactamente eso.
- **«Que cueste menos que una cápsula»**: una actividad hecha en un formulario cuesta **cero créditos**, y se edita para siempre. En SCORM, corregir una palabra obliga a regenerar y volver a subir la cápsula.

El motor matemático, SymPy y el plugin de Moodle son necesarios para la UNI, pero **no tocan ese dolor**.

---

## 6. Los dos frentes casi no se pisan

| | UNI y similares | Academias, centros y colegios |
|---|:-:|:-:|
| Motor matemático y SymPy | Sí | No |
| Editor tipo Wiris | Sí | No |
| Plugin `qtype_nexo` | Sí | No |
| P39 sistema de diseño | No | **Sí** |
| P08 formularios de los 24 tipos | No | **Sí, lo primero** |
| P41 biblioteca de imágenes y hotspot | No | Sí |
| P42 camino visual | No | Sí |
| P43 tipos de razonamiento | No | Sí |
| CRM, ventas, pago por tema | No | Sí |

Comparten el núcleo y poco más. Dos equipos pueden avanzar en paralelo sin bloquearse.

---

## 7. El plugin es también herramienta de retención

Durante 2026 se perdieron clientes porque Moodle les resulta «seco», y la alternativa que pedían, SCORM, les resultaba cara.

Esos clientes **no necesitan migrar**. Con `qtype_nexo` instalado en el Moodle que la empresa ya les administra, sus cuestionarios de siempre pasan a tener preguntas interactivas sin cambiar de plataforma, sin reentrenar profesores y sin mover notas históricas.

Conviene tratarlo así en la hoja de ruta comercial: el plugin no es solo el reemplazo de Wiris para la UNI.

---

## 8. Costo del material frente a Aptio SCORM

Referencia de Aptio: **S/ 400 por cápsula de hasta 30 pantallas**, o sea S/ 13.33 por pantalla, con trabajo humano de diseño y revisión incluido.

Con la tabla de `docs/26` §1:

| Material equivalente | Créditos | Pack 100 | Pack 500 | Pack 2,000 |
|---|:-:|:-:|:-:|:-:|
| 30 pantallas: 20 lecciones medias + 10 preguntas | 70 | S/ 20.30 | S/ 16.80 | S/ 14.00 |
| 30 pantallas, todo contenido largo | 150 | S/ 43.50 | S/ 36.00 | S/ 30.00 |
| Curso de 4 temas (ejemplo del kit) | 33 | S/ 9.57 | S/ 7.92 | S/ 6.60 |

En el caso típico, Aptio sale entre 20 y 29 veces más caro; en el peor caso, entre 9 y 13 veces.

**La comparación no es exacta:** los S/ 400 incluyen trabajo humano; los S/ 14 son solo la llamada a la IA, y en NexoSkill hay que sumar el tiempo del docente revisando los borradores, que la base exige. Aun así la ventaja es grande, y el camino sin IA cuesta cero.

**Lo que esto implica para el precio.** Los créditos básicos incluidos en cada plan, traducidos a precio Aptio:

| Plan | Créditos/mes | Equivale a | Valor a precio Aptio |
|---|:-:|:-:|---:|
| Inicial | 20 | 0.3 cápsulas | S/ 114 |
| Profesional | 50 | 0.7 | S/ 286 |
| Business | 200 | 2.9 | S/ 1,143 |
| Enterprise | 1,000 | 14.3 | S/ 5,714 |

Enterprise cuesta desde S/ 2,400 al mes e incluye créditos que, al precio al que hoy se vende ese material, valen más del doble de la suscripción.

**Recomendación:** subir el crédito al rango de S/ 0.50 a S/ 0.60 y recortar los créditos básicos de Enterprise. A S/ 0.60, una cápsula equivalente sale en S/ 42: todavía diez veces más barata que Aptio, y el cliente percibe la ganga porque su referencia son los S/ 400. `docs/08` §1 ya marca el precio del crédito como decisión por confirmar; este es el momento.

---

## 9. Decisiones pendientes

| Decisión | Quién | Por qué importa |
|---|---|---|
| **Precio del crédito** y créditos básicos de Enterprise | Dirección | §8. Hoy están bajos |
| **Geometría con regla y compás** | Docentes de la UNI | Es el hueco de Wiris que queda tras retirar química (`docs/15` §8). Confirmar antes de empezar P08 |
| **Piloto para universidades** | Dirección | `B2B_PILOT` dura 30 días y una tramitación universitaria rara vez cierra en ese plazo |
| **Facturación por ciclo** | Desarrollo | Los planes de `docs/01` §3.2 son mensuales. `Billing` ya maneja periodos: es configuración, no desarrollo |
| **Materias de la biblioteca de medios** | Dirección | Define el tamaño de P41 |
| **Validación del contenido infantil** | Dirección | `docs/14` §5 pide una docente de inicial y prueba con cinco niños por grupo de edad. Pesa más que cualquier función al vender a un nido |

---

## 10. Dos avisos para el área de desarrollo

**Repositorio público.** `docs/08` §3 dice que `intelectalab/cursos.intelectalab` estaba público en GitHub al revisarlo. Ponerlo privado **antes** de copiarlo.

**Requisitos del stack, antes de repartir paquetes.** El kit exige PHP 8.4, Laravel 12, PostgreSQL 17 con RLS, Redis con Horizon y Reverb, React 19 con TypeScript estricto, y un servicio aparte en Python con FastAPI y SymPy. Si los desarrollos a medida de la casa están en MySQL o en un Laravel anterior, la reutilización se limita a lógica de negocio, no a código. Confirmarlo antes de asignar.

---

### 4.8 · P45 Actas oficiales y reporte a UGEL

**El pedido.** Exportar calificaciones en el formato que la institución necesita para SIAGIE y las actas que revisa la UGEL.

**El hueco, que es estructural y no de formato.** El kit califica **por curso, con un número**; la Educación Básica peruana califica **por competencia, con una letra**. No es que falte un botón de exportar: falta la unidad que se califica.

Lo que ya existe y sirve:
- `grade_scales` admite letras, y el código de referencia ya prueba la escala `AD · A · B · C` (`referencia/GradingScale.php`).
- Las actas salen en pantalla, `.xlsx` y PDF (`GET /editions/{id}/gradebook/export`).

Lo que falta:
- La nota se guarda por **tarea o evaluación de un curso**, en porcentaje. SIAGIE la pide por **competencia del área curricular**.
- No existe la entidad *competencia* en ninguna tabla.
- No existe la **conclusión descriptiva**, que es obligatoria en varios casos.
- `docs/18` dice hoy, textualmente, que la *calificación por resultados (competencias)* **no se incluye** y que si un cliente la exige se cotiza aparte. Este pedido contradice esa exclusión, y por eso hay que decidirlo, no simplemente programarlo.

**Marco normativo.** RVM N.° 094-2020-MINEDU, modificada por la RVM N.° 048-2024-MINEDU, establece la escala literal en toda la Educación Básica. La RM N.° 010-2026-MINEDU define el SIAGIE como el registro administrativo de la trayectoria educativa.

| Nivel | Significado | Conclusión descriptiva |
|:--:|---|---|
| **AD** | Logro destacado | Opcional en los tres niveles |
| **A** | Logro esperado | Obligatoria en Inicial; opcional en Primaria y Secundaria |
| **B** | En proceso | Obligatoria en Inicial y Primaria; opcional en Secundaria |
| **C** | En inicio | **Obligatoria en los tres niveles** |

Además:
- Ciclo I de Inicial y PRITE: **solo** conclusiones descriptivas, sin nivel de logro.
- Ciclo II de Inicial: nivel de logro y conclusión cuando sea C; las demás, a criterio del docente.
- Desde el ciclo III se registra el nivel de logro por competencia.
- SIAGIE acepta **hasta 350 caracteres** por conclusión descriptiva.
- Si un estudiante queda en **C dos o más periodos seguidos**, el docente debe justificar en la conclusión por qué no hubo avance.
- El registro se hace al cerrar cada periodo: bimestral, trimestral o semestral.

> **Confirmar con la UGEL de cada cliente antes de construir.** Estas reglas se tomaron de fuentes públicas el 17/12/2026; las normas cambian y las precisiones por nivel varían entre resoluciones. El equipo debe contrastarlas con la norma vigente y con lo que pida la UGEL correspondiente.

**Exportar, no integrar.** SIAGIE no tiene API pública, y según la RM N.° 432-2020-MINEDU **solo el directivo registra** la matrícula y la evaluación. NexoSkill no puede ni debe escribir en SIAGIE.

El camino que sí funciona es el que el propio SIAGIE ofrece: *Registro de notas finales desde Excel*. El colegio descarga del SIAGIE la plantilla de su grado y sección, y la sube llena.

Por eso el diseño es:
1. El colegio **sube una vez la plantilla que descargó del SIAGIE**.
2. NexoSkill la reconoce, mapea sus columnas y la devuelve llena con los niveles de logro y las conclusiones.
3. El directivo la sube al SIAGIE.

**No se codifican las columnas del SIAGIE en el programa.** Cambian entre años y entre niveles; si se fijan en el código, el producto se rompe cada marzo. Se mapean contra el archivo que el cliente sube.

**Dónde encaja la IA.** Redactar la conclusión descriptiva es trabajo repetitivo y obligatorio: una por competencia, por estudiante y por periodo, de hasta 350 caracteres. La IA la propone a partir de las evidencias que ya están en la plataforma, y el docente la revisa y la firma. Nada se publica sin `reviewed_by`, como todo lo hecho con IA. Es de las cosas que más tiempo le ahorran a un colegio, y gasta créditos.

**Alcance.** Solo Educación Básica: plantillas `KINDER` y `SCHOOL`. Academias, universidades, centros de capacitación y empresas siguen con la escala numérica de `docs/17`, sin tocar nada.

**Acepta.**
1. Un acta de una sección sale en el formato de la plantilla que el colegio subió, y el SIAGIE la acepta sin corregirla a mano.
2. Una competencia en C sin conclusión descriptiva **no deja cerrar el periodo**, y el aviso dice qué falta y de quién.
3. Una conclusión de más de 350 caracteres se rechaza al escribirla, no al exportar.
4. El sistema marca al estudiante que lleva dos periodos seguidos en C y le pide al docente la justificación.
5. En ciclo I no se puede registrar nivel de logro, solo conclusión.
6. Cambiar la escala de un curso de academia no afecta a ningún colegio, y al revés.
7. Una conclusión propuesta por IA no se exporta sin revisor registrado.

**También emite los documentos del periodo**, que dependen de esta calificación: el **informe de progreso del aprendizaje** que recibe la familia, el **registro auxiliar de evaluación** del docente y la **nómina por sección** de trabajo. Salen por la puerta de exportación de P46.

**Tablas:** `competencies`, `competency_grades`, `descriptive_conclusions`, `siagie_templates`

**Depende de** P24 y P25.

---

### 4.9 · P46 Generador de reportes y reportes de gestión

**El hueco.** El kit tiene tableros con tarjetas (`docs/21`), listas con filtros y la ficha del alumno. La única exportación académica del producto es `GET /editions/{id}/gradebook/export`, el acta de un curso. **No hay módulo de reportes, y no hay forma de que la institución arme uno.**

Los documentos oficiales del periodo (informe de progreso, registro auxiliar, nómina) **no van aquí**: van con P45, porque dependen de la calificación por competencia.

---

#### El generador

El director arma su propio reporte sin pedirle nada a nadie: elige una **base**, sus **filtros**, las **columnas**, cómo **agrupar** y el **periodo**. Lo guarda con nombre y lo vuelve a correr cuando quiera.

| Base | Qué trae |
|---|---|
| Estudiantes | Datos de matrícula, sección, grado, sede, estado |
| Notas | Evaluaciones, tareas, promedio, situación |
| Asistencia | Presente, tarde, falta, justificada |
| Actividad | Ingresos, minutos, preguntas resueltas, dominio por tema |
| Cursos | Avance, material publicado, entregas pendientes |
| Ventas | Matrículas, cuotas, deuda, devoluciones · solo donde el módulo está encendido |

**Lo que el generador nunca hace:**
- **No hay un cuadro para escribir SQL.** Expone campos, no consultas. Nada de lo que el usuario escribe llega a la base como código.
- **No lee tablas: lee vistas con RLS puesto**, las mismas que alimentan las listas. Un reporte no puede sacar una fila que su autor no vería en la pantalla correspondiente.
- **No admite uniones arbitrarias.** Las relaciones entre bases están definidas de antemano; el usuario elige entre ellas.
- Los cálculos permitidos son contar, sumar, promediar, mínimo, máximo y porcentaje. No hay fórmulas libres en la primera versión.

**Guardar y compartir.** Un reporte guardado se comparte **por rol, no por fila**. Compartirlo nunca amplía quién ve qué: cada persona que lo abre ve su propio alcance. Dos docentes abren el mismo reporte y ven cursos distintos, y eso es lo correcto, no un error. La pantalla lo dice en una línea para que nadie se confunda al comparar cifras.

**Peso.** Todo reporte exige un periodo. Más de 5,000 filas va a cola, avisa al terminar y el archivo caduca a los 7 días. Un reporte guardado puede programarse para llegar por correo cada semana o cada mes.

---

#### Los de gestión, que vienen cargados

**No son código aparte: son reportes guardados, hechos con el mismo generador.** Por eso la institución puede duplicarlos y cambiarlos, y por eso no hay dos caminos que mantener.

| Reporte | Base | Para qué |
|---|---|---|
| Rendimiento por área, grado y sección | Notas | Dónde está cayendo el aprendizaje, con comparación entre periodos |
| Asistencia consolidada | Asistencia | Quiénes pasan el límite de faltas |
| Estudiantes en riesgo | Varias | Dominio bajo, inasistencia o tareas sin entregar, juntos |
| Uso por docente y por curso | Actividad | Lo primero que pregunta un director |
| Avance de publicación | Cursos | Qué docente no ha publicado material este periodo |
| Cobranza | Ventas | Cuotas por vencer y deuda, donde el módulo esté encendido |
| Cuadro de méritos | Notas | **Apagado al crear la institución.** Publica posición relativa: lo enciende quien dirige, nunca lo ve otra familia, y no existe en jardines |

---

#### Reglas que valen para todos

1. **Una sola puerta.** Pantalla, `.xlsx` y PDF, con los mismos filtros y las mismas cifras en los tres. Lo comercial que ya existe en `Sales` y `Crm` sale por aquí también.
2. **Las cifras coinciden con la lista de la que salen**, como ya exige `docs/21` para las tarjetas del panel. Que no cuadren es un fallo, no un criterio distinto.
3. **Toda exportación con datos personales queda en auditoría:** quién, qué reporte, con qué filtros, cuándo y cuántas filas (`docs/07`).
4. **No se exporta durante un acceso de soporte** (`docs/24` §3).
5. **Cada quien ve lo suyo:** el apoderado solo a sus hijos, el docente solo sus cursos, el director su sede.
6. **El docente no ve comparaciones con lo que no es suyo.** Decisión del 17/12/2026. Se evaluó permitirle un agregado del grado como punto de comparación —un promedio, sin detalle ni filas— y **se descartó**. No hay promedio del grado, ni de la sede, ni posición relativa de su sección frente a otras. Si más adelante alguien lo pide, es una decisión de dirección y se anota aquí; no se agrega por considerarlo inofensivo, porque comparar secciones entre docentes es conflictivo en muchos colegios.

**Acepta.**
1. Un director arma, guarda y exporta un reporte nuevo sin ayuda, en menos de cinco minutos.
2. Un reporte construido por un docente no devuelve ni una fila que él no vería en la lista equivalente, probado con dos instituciones y un alumno compartido.
3. El mismo reporte guardado, abierto por dos personas de alcance distinto, devuelve conjuntos distintos y correctos.
4. Las cifras coinciden entre pantalla, `.xlsx` y PDF.
5. Un reporte de más de 5,000 filas va a cola, avisa al terminar y su archivo caduca.
6. Exportar deja en auditoría quién, qué, cuándo, filtros y filas.
7. El cuadro de méritos nace apagado y no existe en jardines.
8. No existe ninguna ruta por la que el texto del usuario llegue a la base como consulta.
9. Un docente no obtiene ningún número —ni total, ni promedio, ni porcentaje, ni posición— calculado sobre datos fuera de sus cursos.

**Tablas:** `report_definitions`, `report_runs`, `report_exports`, `report_schedules`

**Depende de** P24 y P32.
