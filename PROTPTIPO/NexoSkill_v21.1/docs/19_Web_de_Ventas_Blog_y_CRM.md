# NexoSkill · Web de Ventas, Blog y CRM v21

La web pública de NexoSkill, desde la primera visita hasta que la institución paga. Toma como referencia la organización de `sell-saas.com`; los textos, el diseño y las ilustraciones son propios.

Prototipo: se abre en la web. Para el panel: *Administrador de NexoSkill*. Código: `prototipo/fuente/landing.js` (páginas) y `web.js` (blog, CRM, sitio).

> **Quién entra por aquí:** solo el equipo de NexoSkill y los clientes. Los alumnos entran por el aula de su institución: `docs/24`.

## 1. Dónde vive
**El sitio de NexoSkill es una institución más:** la de la empresa que lo vende. Así reutiliza `Cms`, `Crm`, `Claims`, `Files` y `Platform` sin excepciones de seguridad. Una academia cliente obtiene lo mismo para vender sus cursos, con su marca, si su plan lo incluye.

| Pieza | Origen |
|---|---|
| Páginas, medios, SEO (`PublicSeo`) | `Cms`, reutilizado |
| Prospectos, empresas, contactos, oportunidades | `Crm`, reutilizado |
| Libro de Reclamaciones | `Claims`, reutilizado. Ya pide documento, domicilio, bien contratado y pedido; el formulario corto del prototipo no lo reemplaza |
| Blog | **Nuevo:** `blog_posts`, `blog_redirects` |
| Portada y secciones | **Nuevo:** `site_settings` |
| Testimonios | **Nuevo:** `testimonials` |
| Notas y próxima acción del prospecto | **Nuevo:** `lead_activities` |
| Probar gratis | **Nuevo:** `trial_requests` |

**Direcciones**

| Qué | Dónde |
|---|---|
| Web, precios y blog | `nexoskill.com`, `/precios`, `/blog/{articulo}` (la tabla completa, en §2) |
| Verificar un certificado | En la dirección del aula, `/certificado/{codigo}`. `nexoskill.com/comprobar-certificado` busca en todas |
| Campus de cada institución | `{institucion}.nexoskill.com`, o su dominio |
| Demostración | `demo.nexoskill.com` |

Reserva nombres que nadie pueda usar como institución: `www`, `app`, `api`, `admin`, `demo`, `blog`, `mail`, `soporte`, `pagos`, `status`. Usa un certificado para `*.nexoskill.com`. Configura SPF, DKIM y DMARC antes de enviar correos desde el dominio. WhatsApp y correo de ventas se cargan en *Sitio web*; mientras falten, el botón verde no se publica.

## 2. Páginas del sitio
Sitio de varias páginas, con aspecto ejecutivo y los colores de la marca: ciruela `#3b1239`, carmín `#b0124a`, ámbar `#f6b91e` y menta `#35d3b4`. Letra Inter, esquinas de 7 a 12 px, sin dibujos infantiles.

| Dirección | Qué tiene |
|---|---|
| `/` | Titular con **video de recorrido**, panel de muestra, cómo funciona en 4 pasos, las dos puertas de ingreso, recorrido, soluciones, actividad para probar, precios, artículos, preguntas y cierre |
| `/soluciones` y `/soluciones/{tipo}` | Empresas, universidades, academias, centros, colegios y jardines. Cada una: panel de muestra, qué incluye, cómo llegan sus alumnos y preguntas |
| `/como-funciona` | De la contratación a la primera clase, quién entra por dónde y quién le paga a quién |
| `/plataforma` · `/actividades` | Funciones · los 62 tipos, para probarlos |
| `/videos` | El recorrido, los videos cortos y el propio si se cargó (`docs/25` §6) |
| `/precios` | Planes, **créditos de IA**, comparación y preguntas sobre pagos |
| `/blog` · `/blog/{articulo}` | Artículos |
| `/nosotros` · `/marca` · `/contacto` · `/ayuda` | Empresa |
| `/ingresar` · `/recuperar-acceso` · `/solicitar-demo` | Cuenta del cliente |
| `/comprobar-certificado` · `/estado` | Servicios |
| `/terminos` · `/privacidad` · `/libro-de-reclamaciones` | Legales |

- **Cabecera:** Soluciones (desplegable), Cómo funciona, Plataforma, Actividades, Precios, Blog · Ingresar · *Solicitar demo*.
- **Pie, en todas las páginas:** Soluciones, Plataforma, Empresa, Tu cuenta y Legal; debajo, los últimos artículos. WhatsApp flota en todas.
- Cada página tiene título, descripción y dirección propios. Las direcciones no cambian después de publicar; si cambian, redirigen con `301`.
- El panel de muestra lleva la frase *Datos de ejemplo*.
- *Sitio web*, en la administración, cambia el titular, los botones, las preguntas y los testimonios, sin programar. Los testimonios aparecen **solo si hay**.

**Rendimiento:** cada página se entrega ya armada por el servidor, para que Google y las vistas previas la lean. Meta: contenido principal en menos de 2.5 s en 4G. Las actividades se cargan al tocarlos.

## 3. Reglas de contenido
- **Nada inventado.** Ni clientes, ni logos, ni cifras de uso, ni testimonios. `testimonials.consent_at` es obligatorio.
- No digas «certificado por» ni muestres sellos que no se tienen.
- Moodle es una marca de terceros: se puede decir «funciona con Moodle», no usar su logo ni sugerir que hay respaldo.
- Los precios salen de `plans`. Nunca se escriben en la página. Indica si incluyen IGV.
- Las demostraciones usan datos ficticios y una institución aparte que se reinicia cada noche.

## 4. Blog
- Estados: borrador, publicado y programado (fecha futura). Para publicar exige resumen y texto.
- Se escribe en Markdown limitado: subtítulos, listas, negrita y enlaces `https`. **Nunca HTML.** Se sanea al guardar y al mostrar.
- La dirección sale del título. Si cambia después de publicar, la antigua redirige con `301`.
- Vista previa de Google, imagen para compartir, `sitemap.xml`, RSS y datos estructurados `Article`.
- Una visita solo puede leer lo publicado: lo aplica la base, no solo la página.

## 5. Formulario y prospectos
1. Pide nombre, institución, correo, tipo y cantidad de alumnos. WhatsApp es opcional.
2. Sin la casilla de permiso no se envía. Se guarda cuándo aceptó y qué texto (`consent_at`, `consent_version`). La casilla nunca viene marcada.
3. Contra envíos automáticos: campo trampa, tiempo mínimo de 3 segundos y 5 envíos por hora por IP. Si hay abuso, un verificador sin rastreo.
4. Crea el prospecto con `source = WEB`, avisa al vendedor y responde por correo. Un correo repetido suma al prospecto existente.
5. Guarda `utm_json` para saber qué campaña lo trajo.

### Tablero

| Columna | Código de etapa |
|---|---|
| Nueva | `NEW` |
| Contactada | `CONTACTED` |
| Propuesta enviada | `PROPOSAL` |
| Negociación | `NEGOTIATION` |
| Ganada | `WON` |
| Perdida | `LOST`, con motivo |

Son las etapas que `Crm` ya tiene. **Ahí un prospecto y una oportunidad son cosas distintas:** «Nueva» muestra los prospectos sin convertir; pasar a «Contactada» llama a `POST /leads/{lead}/convert`, que crea empresa, contacto y oportunidad. El vendedor no tiene que notarlo.

- Cada prospecto abierto debe tener **una próxima acción con fecha**. La pantalla empieza con las de hoy y las vencidas.
- Valor = plan × 12. Es una estimación y se puede cambiar.
- «Ganada» crea la institución cliente o, si ya tenía prueba, la convierte conservando sus datos. Las notas del prospecto pasan a su ficha de cliente, con cuatro tareas para los primeros 30 días.

## 6. Probar gratis
1. Tres pasos: institución y tipo, colores, datos de contacto.
2. Se crea el prospecto y se envía un enlace que vence en 24 horas. **La institución se crea recién al confirmarlo**: si no, cualquiera llenaría la base.
3. `provisioned_tenant_id` impide crear dos con el mismo enlace.
4. Llega con su marca, un curso de ejemplo y la pantalla para crear el primero. Plan de prueba de 30 días, sin tarjeta.
5. Avisos a los 7 días, 3 días y al vencer. Al vencer queda en **solo lectura** 30 días y luego se elimina, con aviso y descarga previa.

## 7. Videos
El prototipo trae siete animaciones propias, dibujadas en el momento, con subtítulos y la voz del navegador. Sirven como muestra. El de la portada dura 50 segundos. Para publicar, graba la pantalla real y coloca el enlace de YouTube, Vimeo o Bunny en *Sitio web*. El video externo se carga solo al tocarlo y desde `youtube-nocookie.com`, su modo con menos rastreo.

## 8. Clientes
**Ficha, salud, tareas, renovaciones y bajas: `docs/25` §4.**
Institución, plan, alumnos usados, estado y reclamos. Suspender impide entrar y **conserva los datos**. No se puede bajar a un plan con menos alumnos de los que tiene. Todo usa `Platform` y `Billing`.

## 9. Datos personales
- Los prospectos son datos personales: los ven Ventas y Coordinación, no los docentes. Lo aplica la base en las tablas nuevas y la Policy en `leads`.
- Un prospecto perdido se elimina o anonimiza a los 12 meses. Quien pide su baja se elimina antes.
- Analítica sin cookies o con aviso y rechazo tan fácil como aceptar.
- **Los textos legales del prototipo son marcadores.** Los redacta un abogado (`docs/07`).

## 10. Pruebas de aceptación
1. Un formulario sin permiso, con correo inválido o enviado en menos de 3 segundos no crea prospecto.
2. Un prospecto que se llama `<img onerror=…>` se muestra como texto en el tablero, el correo y el Excel.
3. Un artículo programado devuelve `404` hasta su hora, también por la API.
4. El mismo enlace de prueba abierto tres veces crea una sola institución.
5. Cambiar un precio en Planes lo cambia en la portada y en la página de planes, sin desplegar.
6. Sin testimonios, la sección no aparece.
7. Ningún docente obtiene un prospecto por la API.
8. La portada y un artículo se leen completos con JavaScript apagado, salvo las actividades.
