#!/bin/sh
# Crea .env.produccion con claves nuevas. No toca uno que ya exista.
#   sh docker/prod/claves.sh nexoskill.com
set -eu
cd "$(dirname "$0")/../.."
dominio=${1:?Escribe el dominio, por ejemplo: sh docker/prod/claves.sh nexoskill.com}
archivo=${2:-.env.produccion}
[ ! -f "$archivo" ] || { echo "Ya existe $archivo: no se cambió nada."; exit 1; }
clave() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | cut -c1-40; }
umask 077
cat > "$archivo" <<FIN
# Claves de este servidor. Guarda una copia fuera de él: sin RESPALDO_CLAVE no se puede abrir ningún respaldo.
APP_DOMAIN=$dominio
# Cómo se reparten las direcciones: subdominios (colegio.$dominio, pide el DNS *.$dominio) o rutas ($dominio/colegio).
# Las dos abren siempre; esto elige cuál llevan los correos y los certificados.
DIRECCIONES=subdominios
# Donde se abren los paquetes SCORM. Otro dominio, no un subdominio de $dominio. Vacío, no se ofrecen.
CONTENT_DOMAIN=
APP_KEY=base64:$(head -c 32 /dev/urandom | base64 | tr -d '\n')
DB_ADMIN_PASSWORD=$(clave)
DB_PASSWORD=$(clave)
DB_PLATFORM_PASSWORD=$(clave)
DB_OWNER_PASSWORD=$(clave)
MATH_TOKEN=$(clave)

# Quién recibe los avisos de los certificados HTTPS y las alertas del servidor
ALERTAS_CORREO=
# acme: certificados reales. internal: solo para probar en un equipo.
TLS_ISSUER=acme

# Correo saliente. smtps en el puerto 465; smtp en el 587, que pasa a cifrado.
MAIL_SCHEME=smtp
MAIL_HOST=
MAIL_PORT=587
MAIL_USERNAME=
MAIL_PASSWORD=
MAIL_FROM_ADDRESS=no-responder@$dominio

# Dónde se guardan los respaldos. Tiene que ser fuera de este servidor, por ejemplo s3:https://...
RESPALDO_DESTINO=/respaldos
RESPALDO_CLAVE=$(clave)
RESPALDO_HORAS=6
RESPALDO_S3_ID=
RESPALDO_S3_CLAVE=

# Cuántas peticiones atiende a la vez. Unas 10 por núcleo.
FPM_HIJOS=40

# Techo del servidor: cuántos GB puede guardar una institución, tenga el plan que tenga. Va por encima del plan más grande
INSTITUCION_GB=50
FIN
echo "Listo: $archivo. Completa el correo y el destino de los respaldos."
