# Producción

Todo corre en un solo servidor Linux con Docker. Medido con 300 alumnos a la vez: bastan **4 núcleos, 8 GB de memoria y 80 GB de disco**.

Desde Internet solo se llega a los puertos 80 y 443. La base, Redis y el corrector de matemática no tienen salida ni entrada a Internet.

## Qué hace falta antes

- El servidor, con Docker, y un usuario que entre solo con llave SSH.
- El dominio, con dos registros DNS hacia el servidor: `dominio` y `*.dominio`.
- Una cuenta de correo saliente, con los registros SPF, DKIM y DMARC que pida el proveedor. Sin ellos los correos llegan a no deseados.
- Un almacenamiento **fuera del servidor** para los respaldos, compatible con S3 o por SFTP.

## Instalar

```sh
git clone <repositorio> nexoskill && cd nexoskill/plataforma
sh docker/prod/claves.sh midominio.com     # crea .env.produccion con claves al azar
nano .env.produccion                       # correo saliente, a quién avisar, destino de los respaldos
alias nexo='docker compose -f compose.prod.yaml --env-file .env.produccion'
nexo up -d --build --wait
nexo exec app php artisan equipo:guardar tu-correo@midominio.com --nombre="Nombre Apellido"
```

**Guarda una copia de `.env.produccion` fuera del servidor**, en un gestor de contraseñas. Sin `RESPALDO_CLAVE` nadie puede abrir los respaldos, tampoco nosotros.

Se entra por `https://admin.midominio.com`. Cada institución que se crea ahí recibe su certificado HTTPS la primera vez que alguien la abre.

## En un servidor con otras aplicaciones

Cuando ya hay un nginx en los puertos 80 y 443. NexoSkill escucha solo dentro del servidor, ocupa unos 1,5 GB y tiene un tope de memoria por servicio. No es para 300 alumnos a la vez. Hacen falta los mismos dos registros DNS: `dominio` y `*.dominio`.

En tu equipo, para no cargar el servidor (con un `.env.produccion` que solo hace falta para construir):

```sh
alias nexo='docker compose -f compose.prod.yaml -f docker/prod/compose.compartido.yaml --env-file .env.produccion'
nexo build
docker save nexoskill-prod-web nexoskill-prod-app nexoskill-prod-math nexoskill-prod-respaldo | gzip | ssh servidor docker load
git -c core.autocrlf=false -c core.eol=lf archive HEAD | ssh servidor 'tar -x -C /var/www/nexoskill'
```

En el servidor, en `/var/www/nexoskill`, con el mismo `alias` y `FPM_HIJOS=16`:

```sh
nexo up -d --no-build --wait
certbot certonly -n --webroot -w /var/www/letsencrypt -d midominio.com   # con el bloque del puerto 80 ya activo
sed 's/DOMINIO/midominio.com/g; s/PUERTO/8480/g' docker/prod/nginx-compartido.conf > /etc/nginx/sites-available/nexoskill.conf
```

`docker/prod/certificados.sh midominio.com` pide el HTTPS de cada institución nueva; lo corre `nexoskill-certificados.timer` cada 2 minutos. Un certificado admite 100 direcciones.

**Sin correo saliente todavía** (`MAIL_HOST=correo`, `MAIL_PORT=1025`) los correos no se envían: quedan en una bandeja que solo se ve con `ssh -L 8481:127.0.0.1:8481 servidor`, en http://localhost:8481.

**Entrar con Google** es opcional: en console.cloud.google.com crea un cliente web con la dirección de regreso `https://midominio.com/api/v1/google/callback`, escribe `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env.produccion` y repite `up`. Después cada institución lo enciende en Configuración › Institución.

**Entrar con Microsoft 365** también es opcional: en entra.microsoft.com › Registros de aplicaciones crea una para «cuentas en cualquier directorio organizativo», de tipo web, con la dirección de regreso `https://midominio.com/api/v1/microsoft/callback`, y un secreto de cliente. Escribe `MICROSOFT_CLIENT_ID` y `MICROSOFT_CLIENT_SECRET` en `.env.produccion` y repite `up`. Después cada institución lo enciende en Configuración › Institución y escribe el dominio de su Microsoft 365; la primera vez, quien administra ese Microsoft 365 tiene que aceptar la aplicación. El secreto vence: anota la fecha para renovarlo.

## Paquetes SCORM

Un paquete SCORM es un programa hecho por otros. Se abre en un dominio aparte, para que no alcance las cookies ni la sesión de nadie: por ejemplo `contenido-midominio.com`. Un subdominio de `midominio.com` no sirve igual, porque puede compartir cookies.

1. Apunta el DNS del dominio nuevo a este servidor.
2. Escribe `CONTENT_DOMAIN=contenido-midominio.com` en `.env.produccion` y repite `up`. Su HTTPS se pide solo la primera vez que alguien abre un paquete.
3. Detrás de otro nginx hace falta, además, su certificado y su archivo:

```sh
certbot certonly -n --webroot -w /var/www/letsencrypt -d contenido-midominio.com
sed 's/DOMINIO/contenido-midominio.com/g; s/PUERTO/8480/g' docker/prod/nginx-compartido.conf > /etc/nginx/sites-available/nexoskill-contenido.conf
```

Mientras `CONTENT_DOMAIN` está vacío, nadie ve «Paquete SCORM» al armar un curso. Se admiten archivos de hasta 200 MB; suben en partes de 8 MB, así que los límites de 35 MB de Caddy, PHP y nginx no cambian. En ese dominio solo responde `/contenido/`.

## Archivos más grandes

Cuánto guarda en total lo dice su plan. Por encima hay un techo del servidor para cada institución, `INSTITUCION_GB` en `.env.produccion` (50 GB si no se escribe): tiene que superar al plan más grande que se venda aquí. Si una institución lo alcanza, llega un correo a quien administra la plataforma.

Cada institución decide cuánto puede pesar un video, un audio, un documento o una imagen en Configuración › Institución, hasta lo que recibe el servidor: 32 MB. Subir ese tope cuesta disco y ancho de banda. Son dos valores, en este orden:

1. **nginx** (y Caddy, si tiene su propio tope): `client_max_body_size` en `docker/prod/nginx-compartido.conf`, y `nginx -s reload`. Tiene que quedar unos MB por encima del de PHP.
2. **PHP:** `upload_max_filesize` en `docker/php/nexo.ini`, y `post_max_size` 2 MB por encima; después, construir la imagen y repetir `up`.

Al revés, un archivo grande se cortaría a mitad de la subida y sin explicación. La pantalla lee el valor de PHP: el tope nuevo aparece solo.

## Subdominios o rutas

`midominio.com` abre la portada, con la lista de instituciones para entrar. El equipo la edita en `midominio.com/admin`, en *Portada*. El estado de los servicios está en `midominio.com/estado`.

Cada institución abre en `colegio.midominio.com` y también en `midominio.com/colegio`; el equipo, en `admin.midominio.com` y en `midominio.com/admin`. Las dos funcionan siempre.

`DIRECCIONES` en `.env.produccion` elige cuál llevan los correos, los certificados y el panel: `rutas` no pide nada más; `subdominios` necesita el DNS `*.midominio.com`. Para cambiar, edítalo y repite `up`. Los enlaces ya repartidos siguen abriendo. Con rutas todas comparten el dominio, así que los subdominios las separan mejor.

## Actualizar

```sh
nexo exec respaldo bash /usr/local/bin/respaldo.sh respaldar
git pull && nexo up -d --build --wait
```

Las migraciones corren solas antes de encender la versión nueva. Si algo falla, vuelve al commit anterior y repite `up`; si la migración ya cambió datos, restaura el respaldo.

Una vez al mes: `nexo build --pull && nexo up -d --wait` trae los arreglos de seguridad del sistema, y `apt upgrade` los del servidor.

## Respaldos

El servicio `respaldo` hace uno cada 6 horas: la base, los archivos y las claves, cifrados. Cada vez lo **restaura en una base aparte** y compara cuántas filas tiene cada tabla; solo entonces lo da por bueno. Guarda todos los de 2 días y uno por día durante 30.

```sh
nexo exec respaldo bash /usr/local/bin/respaldo.sh listar
nexo exec respaldo bash /usr/local/bin/respaldo.sh respaldar
```

### Volver a un respaldo en este servidor

Se pierde lo hecho después de ese respaldo.

```sh
nexo stop web horizon programador
nexo exec respaldo bash /usr/local/bin/respaldo.sh restaurar 0176f5bc --reemplazar
nexo up -d --wait
```

### Levantar todo en un servidor nuevo

1. Clona el repositorio y pon ahí la copia de `.env.produccion`.
2. `nexo run --rm --build respaldo restaurar`
3. `nexo up -d --build --wait` y apunta el DNS al servidor nuevo.

Al terminar compara cada tabla con el respaldo y cada archivo con su huella; si algo no coincide, se detiene y lo dice. Conviene ensayarlo cada tres meses.

## Alertas

El servicio `vigilante` mira cada 2 minutos y escribe a `ALERTAS_CORREO` cuando un problema dura, cada 6 horas si sigue, y cuando se resuelve:

| Avisa si | Por dónde empezar |
|---|---|
| Un servicio no responde | `nexo ps` y `nexo logs --tail 100 <servicio>` |
| 5 o más peticiones fallan en minutos | `nexo logs --since 15m app`; el alumno ve el número en la cabecera `X-Request-Id` |
| 20 o más tardan más de 2 segundos | `docker stats`; si es el procesador, faltan núcleos |
| Un correo lleva 10 minutos sin salir | La cuenta de correo: contraseña, saldo o bloqueo |
| No hay respaldo comprobado en 12 horas | `nexo logs --tail 50 respaldo` |
| Queda menos de 15 % de disco | `docker system df` |

Si se apaga el servidor entero, nadie queda para avisar. Por eso hace falta además un vigilante externo que abra `https://midominio.com/api/v1/status` cada minuto: responde 200 si todo está bien y 503 si algo falla.

## Si hay un incidente con datos personales

Por ejemplo: alguien entró sin permiso, se filtró una clave o una persona vio datos de otra. La ley peruana (Ley 29733 y D.S. 016-2024-JUS) da **48 horas** desde que se conoce para avisar a la Autoridad Nacional de Protección de Datos Personales. El texto del aviso lo revisa un abogado.

1. **Anota la hora** en que te enteraste y quién lo vio. Desde ahí corren las 48 horas.
2. **Corta el acceso** sin borrar nada. Una institución: «Suspender» en el panel del equipo. Todo: `nexo stop web`.
3. **Guarda las pruebas** antes de reiniciar: `nexo logs --no-color --timestamps > incidente.log` y un respaldo con `respaldar`.
4. **Cambia lo que se filtró** en `.env.produccion` y repite `up`. Las contraseñas de la base se cambian también dentro de PostgreSQL. Para cerrar todas las sesiones: `nexo exec redis redis-cli flushall`.
   No cambies `APP_KEY` sin más: con ella están cifrados los correos pendientes y los teléfonos vinculados del equipo y de los administradores.
5. **Averigua a quién alcanzó**: qué instituciones, qué personas y qué datos. La tabla `audit_events` dice quién cambió qué.
6. **Avisa** a la autoridad y a cada institución afectada: qué pasó, qué datos, desde cuándo, qué se hizo y con quién hablar. Si hay menores, las instituciones avisan a sus familias.
7. **Escribe qué cambia** para que no se repita, y pruébalo.

## Ensayar producción en un equipo

```sh
sh docker/prod/claves.sh nexoskill.localhost .env.prueba
# en .env.prueba: TLS_ISSUER=internal, MAIL_HOST=correo, MAIL_PORT=1025, y un correo cualquiera en ALERTAS_CORREO
export PUERTO_HTTP=5280 PUERTO_HTTPS=5243 ARCHIVO_CLAVES=.env.prueba
alias ensayo='docker compose -p nexoprod -f compose.prod.yaml -f docker/prod/compose.prueba.yaml --env-file .env.prueba'
ensayo up -d --build --wait
```

### 300 alumnos a la vez

Entran todos en 20 segundos, abren su curso y rinden un cuestionario de 10 preguntas, limitado a 4 núcleos. Nunca contra un servidor con datos reales.

```sh
export CLAVE=una-inventada-larga
ensayo exec -T -e CLAVE app php docker/prod/carga-datos.php
node docker/prod/carga.mjs
```

Resultado del 28 de diciembre de 2026: los 300 terminan y no se pierde ninguna respuesta. Cuánto tarda en guardarse una respuesta, en milisegundos:

| Procesador | Entran en | La mitad | El 95 % |
|---|---|---|---|
| 4 hilos (2 núcleos reales) | 2 minutos (`LLEGADA=120`) | 55 | 295 |
| 4 núcleos reales | 2 minutos | 44 | 66 |
| 4 hilos (2 núcleos reales) | 20 segundos | 1276 | 3913 |
| 4 núcleos reales | 20 segundos | 98 | 2065 |

Lo que más cuesta es ingresar: comprobar una contraseña ocupa el procesador a propósito. Para un examen grande conviene abrir el ingreso unos minutos antes.
