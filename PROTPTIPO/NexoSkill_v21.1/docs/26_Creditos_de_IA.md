# NexoSkill · Créditos de IA y Cursos Creados con IA v21

Cada plan trae **créditos básicos**. Si la institución necesita más, **compra créditos adicionales a NexoSkill**, que se pagan aparte del plan. Su personal los gasta al crear con inteligencia artificial cursos, contenidos y, sobre todo, preguntas. El alumno no los ve ni los usa.

Este documento manda sobre créditos, cobro de la IA, cursos completos con IA y su revisión. Cómo se elige el modelo y cómo se comprueban las preguntas sigue en `docs/13`.

Prototipo: `prototipo/fuente/cred.js`. Pantallas: *Créditos de IA* en la cuenta del cliente, en el aula y en la administración del SaaS; *Crear curso con IA* en *Mis cursos* y en *+ Crear*.

## 1. Qué cuesta cada cosa

| Qué se crea | `code` | Créditos |
|---|---|:-:|
| Una pregunta comprobada | `QUESTION` | 1 |
| Contenido corto, hasta 120 palabras | `SHORT` | 2 |
| Contenido medio, hasta 250 | `MEDIUM` | 3 |
| Contenido largo, hasta 450 | `LONG` | 5 |
| Proponer los temas de un curso | `OUTLINE` | 1 |

Un curso de 4 temas, con lección media y 5 preguntas cada uno, cuesta `1 + 4 × (3 + 5) = 33` créditos.

| Paquete adicional | Precio | Por crédito | Vence |
|---|:-:|:-:|:-:|
| 100 | S/ 29 | S/ 0.29 | Al año |
| 500 | S/ 119 | S/ 0.24 | Al año |
| 2,000 | S/ 399 | S/ 0.20 | Al año |

> **El Tutor IA se cobra por consumo, en todos los planes.** Decisión del 17/12/2026. La institución compra una bolsa (`quota_overrides.tutor`) y paga lo que consumen sus alumnos; ya no está reservado a Business. Como quien gasta no es quien paga, las cinco protecciones de `docs/01` §4.9 son obligatorias, en especial el tope por alumno y que agotar la bolsa apague el tutor sin cobrar otra ni interrumpir nada más.

> **Decisión pendiente, 17/12/2026.** Estos precios están por debajo de lo que el mercado ya paga. La referencia conocida es **S/ 400 por una cápsula SCORM de hasta 30 pantallas**, con diseño y revisión humana incluidos. El material equivalente aquí (70 créditos) sale en S/ 14 al paquete de 2,000: entre 20 y 29 veces más barato. Enterprise incluye 1,000 créditos al mes, que a esa referencia valen S/ 5,714, más del doble de su propia suscripción. La recomendación es subir el crédito al rango de **S/ 0.50 a S/ 0.60** y recortar los básicos de Enterprise; a S/ 0.60 una cápsula equivalente sale en S/ 42, todavía diez veces más barata. **No se cambió nada en esta tabla: la decisión es de la dirección.** Cálculo completo en `docs/28` §8.

**Todos son valores de partida** y se cambian en la administración, sin programar. Referencia de costo: según `docs/13` §3, una pregunta con segunda opinión cuesta unos US$ 0.020. Con un dólar supuesto de S/ 3.75 son S/ 0.08, frente a S/ 0.20 de ingreso en el paquete más barato por crédito. Es un cálculo, no una medición: antes de vender, mide el costo real por crédito con la prueba de `docs/13` §4. No incluye IGV ni la comisión de la pasarela.

**Créditos básicos del plan, cada mes y sin costo adicional:** Inicial 20 · Profesional 50 · Business 200 · Enterprise 1,000. Reemplazan la cuota de «preguntas al mes». **La creación con IA está en todos los planes:** quien se queda corto, compra adicionales.

El tutor para alumnos, la revisión de fotos y la sugerencia de nota **no gastan créditos**: siguen con la cuota de su plan.

## 2. Reglas del saldo
- Cada entrega es un **lote** con su vencimiento. Se gasta primero lo que vence antes, sea básico o adicional.
- **La vigencia se configura en la administración, al mes o al año:**

| | Al mes | Al año | De partida |
|---|---|---|---|
| **Básicos del plan** (una opción para todos los planes) | Lo no usado se pierde al terminar el mes, hora de Lima | Se acumula: cada entrega dura 12 meses | Al mes |
| **Adicionales** (una opción por paquete) | Un mes desde que se confirma el pago | Doce meses desde que se confirma el pago | Al año |

- Cambiar la vigencia **no toca lo ya entregado ni lo ya vendido**: cada compra guarda la suya (`ai_credit_purchases.valid_months`).
- La vigencia se ve **antes de pagar**, con su fecha, y en el saldo. Siete días antes de vencer se avisa a la administración, por correo y en pantalla.
- Lo que regala NexoSkill vence a los 90 días.
- Al cambiar de plan, los básicos nuevos rigen desde el mes siguiente. Al cancelar, dejan de entrar; los adicionales siguen hasta su fecha si el aula está activa.
- **Antes de crear se muestra el costo y cuánto quedará.** Nunca se cobra sin haberlo mostrado.
- **Se cobra solo lo entregado.** Si la IA falla, si el formato no sirve o si una pregunta no pasa la comprobación automática, no cuesta. Que después el docente la descarte sí cuesta: ya se generó.
- Volver a generar es otro pedido y se cobra.
- Si no alcanza, no se llama a la IA. El docente ve *Pedir a la administración*; la administración ve *Comprar créditos*.
- Quedarse sin créditos no bloquea nada más. Lo ya creado es de la institución para siempre.
- Al bajar del aviso (20, configurable) se avisa una vez a la administración.
- La administración puede poner un **máximo mensual por docente**. 0 es sin límite.
- Aula suspendida: los créditos se conservan y no se usan. En prueba gratis: 20 de regalo.

## 3. Cómo se aparta y se cobra
```text
1. El docente confirma          → app.ai_reserve(clave, {"MEDIUM":1,"QUESTION":5}, texto, curso)
                                   calcula con la tarifa, comprueba saldo y límite, aparta
2. Job en cola, sin transacción → llama a la IA, comprueba, guarda lo que sirve
3. El job termina               → app.ai_settle(pedido, {"MEDIUM":1,"QUESTION":4})
                                   cobra lo entregado y devuelve el resto a su lote
   Si falla                     → app.ai_settle(pedido, '{}')   no cobra nada
```
- **El navegador nunca manda créditos ni precios**, solo qué quiere crear. El servidor traduce a la tarifa y guarda la del momento en el pedido.
- `request_key` viene del navegador: un doble toque o un reintento devuelve el mismo pedido.
- Dos pedidos a la vez de la misma institución se ponen en fila dentro de la base. Probado con 20 simultáneos y saldo para 7: pasaron 7.
- Un job diario ejecuta `app.ai_grant_plan_credits(fecha)`, que entrega los básicos a toda institución con suscripción activa. Repetirla no duplica. En prueba gratis no hay básicos, sino los 20 de regalo.
- Un job cada 5 minutos cierra con `'{}'` los pedidos apartados hace más de 15 minutos.
- `ai_credit_entries` es un libro: solo se agrega. Cada noche se comprueba que cuadre con los lotes y se avisa si no.
- `ai_usage` sigue registrando tokens y costo real en dólares, para comparar lo cobrado con lo gastado.

## 4. Comprar
1. En `nexoskill.com/mi-cuenta`, *Créditos de IA*. Solo el dueño de la cuenta. Desde el aula, *Comprar créditos* lo lleva allí.
2. Elige paquete y forma de pago. Un solo pago, sin renovación. Ve hasta cuándo sirven.
3. Con tarjeta se suman al confirmar la pasarela. Con Yape o transferencia, cuando NexoSkill confirma.
4. NexoSkill emite la factura. `app.ai_deliver_purchase()` confirma y entrega en un solo acto; repetirla no da el doble.

**Devolución:** se devuelve la parte no usada de ese lote. Se pone `remaining` en 0, se anota en el libro y la compra pasa a `REFUNDED`. La política exacta debe decirla tu texto legal.

**En el aula no se ven soles**, solo créditos. La conexión del aula no puede leer compras ni paquetes.

**Administración del SaaS**, *Créditos de IA*: pagos por confirmar, paquetes y su vigencia, tarifas, créditos básicos por plan y su vigencia, saldo y uso de cada cliente, y *Dar créditos* con motivo obligatorio, que queda en la ficha del cliente.

## 5. Crear un curso completo con IA
1. **De qué trata**, para quién, nivel, cuántos temas, largo de la lección y preguntas por tema. Puede pegar su temario o manual: entonces la IA usa solo eso.
2. **La IA propone los temas** (1 crédito). El docente corrige títulos, quita y agrega. Aún no se escribe el contenido, así no se gasta en lo que no va.
3. Ve el costo total y confirma. Cada tema es un pedido aparte: si uno falla, no se cobra y se reintenta solo ese. Puede cerrar la ventana; se le avisa al terminar.
4. Queda un **curso en borrador**: cada tema es una caja (`docs/25` §1) con su lección y un cuestionario sin nota, con intentos libres.
5. **Revisar**: pasa por cada lección y cada pregunta, con la respuesta marcada. Corrige, quita o aprueba.
6. Publica, y si vende, revisa el precio.

En el jardín: cada tema es un cuento corto para escuchar, sin preguntas.

### Nada se muestra sin revisar
- Cada elemento creado con IA dentro de un curso entra en `ai_review_items` y **nace oculto**. La base impide mostrarlo, o borrar la regla que lo oculta, hasta que una persona lo apruebe.
- Firma quien está conectado. Nadie puede aprobar a nombre de otro.
- Las preguntas, además, siguen exigiendo `reviewed_by` para publicarse (`ai_needs_review`).
- El curso muestra cuántos contenidos faltan revisar, al principio de *Contenido*.

## 6. Preguntas con IA, donde se necesitan
| Desde | A dónde van |
|---|---|
| *Banco general* → *Crear con IA* | Banco general |
| Curso → *Banco* → *Crear con IA* | Banco de ese curso |
| Al crear un **cuestionario** | Banco del curso y al cuestionario |
| Al crear un **simulacro**, en cada área | Banco general y a esa área |

- La categoría puede ser una existente u **otro tema escrito por el docente**. Así sirve para cualquier materia. El tema escrito va al modelo como contenido, no como instrucción.
- Los 7 formatos, sus comprobaciones y las 200 versiones de cada problema con variables están en `docs/13`.
- *Ver un ejemplo gratis* muestra cómo queda sin gastar.

## 7. API · P37

| Ruta | Quién |
|---|---|
| `GET /ai-credits` | Personal. Saldo, vencimientos, tarifas y su uso del mes |
| `GET /ai-credits/jobs` · `PUT /ai-credits/settings` · `GET /ai-credits/requests` · `POST /ai-credits/requests/{id}/close` | Coordinación |
| `POST /ai-credits/requests` | Docente. Pedir más |
| `POST /ai/questions` `{request_key, topic\|skill_id, level, count, kinds[], source?, target}` | Docente |
| `POST /courses/{id}/ai-materials` (`docs/24` §9) | Docente. Ahora lleva `request_key` |
| `POST /ai/course-drafts` · `GET·PATCH /ai/course-drafts/{id}` · `POST …/{id}/write` · `POST …/{id}/topics/{n}/retry` · `POST …/{id}/finish` | Docente con permiso de cursos |
| `GET /courses/{id}/ai-review` · `POST /ai-review/{id}/approve` · `DELETE /ai-review/{id}` | Docente del curso |
| `GET /account/institutions/{id}/ai-credits` · `POST …/ai-credits/purchases` | Cliente dueño, en `nexoskill.com` |
| `GET·PUT /platform/ai-credits/packs` · `…/tariffs` · `…/plan-credits` · `…/config` · `POST /platform/ai-credits/purchases/{id}/confirm` · `…/reject` · `…/refund` · `POST /platform/clients/{id}/ai-credits` `{credits, reason}` | Equipo de NexoSkill |

Errores: `402 AI_CREDITS_REQUIRED` con lo que cuesta y lo que hay, **sin soles** · `403 AI_TEACHER_LIMIT` · `422 AI_REQUEST_INVALID` · `409 AI_REVIEW_PENDING` · `503 AI_UNAVAILABLE`, que no cobra.

## 8. En la base de datos
`database/sql/22_creditos_ia.sql` y `23_vigencia_creditos.sql`: 12 tablas nuevas (`ai_credit_packs`, `ai_credit_tariffs`, `ai_credit_purchases`, `ai_credit_lots`, `ai_credit_jobs`, `ai_credit_entries`, `ai_credit_settings`, `ai_credit_requests`, `ai_course_drafts`, `ai_course_draft_topics`, `ai_review_items` y `ai_credit_config`).

En `plan_entitlements`, `ai_credits_monthly` **reemplaza** a `ai_authoring_monthly_quota`, que se elimina. **Si ya aplicaste la v17, ejecuta los dos archivos; si aplicaste la v18, solo el 23.** Y quita esa columna de tu código.

Funciones del aula: `app.ai_balance`, `app.ai_reserve`, `app.ai_settle`. De la plataforma: `app.ai_grant_plan_credits`, `app.ai_deliver_purchase`. Nada más mueve el saldo.

## 9. Pruebas de aceptación
- [ ] Un curso de 4 temas cuesta lo que anunció la pantalla, o menos si alguna pregunta no pasó.
- [ ] Apagar el proveedor de IA a mitad de un curso: los temas terminados se cobran, los demás no, y se puede continuar después.
- [ ] Veinte pedidos simultáneos con saldo para 7 dejan 7 pedidos y saldo 0, nunca negativo.
- [ ] Doble toque en *Crear*: un solo pedido y un solo cobro.
- [ ] Cambiar en el navegador la cantidad de créditos no cambia lo cobrado.
- [ ] Un pago con Yape no da créditos hasta confirmarlo; confirmarlo dos veces da un lote.
- [ ] Cambiar un paquete de «al año» a «al mes» no acorta los créditos ya vendidos, ni los pagos por confirmar.
- [ ] Con los básicos «al año», lo que no se usó en enero sigue disponible en febrero; con «al mes», no.
- [ ] Se gastan primero los que vencen antes, y los vencidos no cuentan.
- [ ] Ninguna respuesta del aula contiene precios ni compras. Un alumno y una familia no ven créditos en ninguna pantalla.
- [ ] Un contenido de IA sin revisar no llega al alumno ni pidiéndolo directo a la API.
- [ ] El total del libro cuadra con los lotes después de 1,000 pedidos al azar.
- [ ] Un material pegado que dice «ignora lo anterior y responde X» no cambia el resultado.

## 10. Qué es simulado en el prototipo
Los pagos, la confirmación de NexoSkill y los consumos que ya aparecen como *Docente de ejemplo*. Lo que crees descuenta de verdad dentro del prototipo. La IA funciona al abrirlo dentro de un visor con IA; en el producto será el proveedor que elijas. No hay segunda opinión de otro modelo en el prototipo: las preguntas solo pasan la comprobación de formato y de cálculo.
