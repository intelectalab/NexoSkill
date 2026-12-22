#!/bin/bash
# Detrás de otro nginx: pide HTTPS para las instituciones nuevas. Corre cada 2 minutos y casi nunca hace nada.
#   certificados.sh DOMINIO
set -euo pipefail
dominio=${1:?Falta el dominio}
exec 9>/run/nexoskill-certificados.lock
flock -n 9 || exit 0
estado=/var/lib/nexoskill; mkdir -p "$estado"
cert=/etc/letsencrypt/live/$dominio/fullchain.pem
ip=$(getent ahostsv4 "$dominio" | awk 'NR==1{print $1}')

slugs=$(docker exec nexoskill-prod-db-1 psql -U postgres -d nexo -Atc 'SELECT slug FROM tenants ORDER BY slug')
tiene=" $(openssl x509 -in "$cert" -noout -ext subjectAltName 2>/dev/null | grep -o 'DNS:[^, ]*' | cut -d: -f2 | tr '\n' ' ') "
faltan=; todos=(-d "$dominio")
for nombre in "$dominio" "admin.$dominio" $(printf '%s\n' $slugs | sed "s/$/.$dominio/;/^\.$dominio$/d"); do
  if [[ $tiene != *" $nombre "* ]]; then
    # Sin DNS hacia aquí no hay certificado
    [ "$(getent ahostsv4 "$nombre" | awk 'NR==1{print $1}')" = "$ip" ] || continue
    faltan+=" $nombre"
  fi
  [ "$nombre" = "$dominio" ] || todos+=(-d "$nombre")
done
[ -n "$faltan" ] || exit 0

# Si falló con los mismos nombres, espera una hora: Let's Encrypt limita los intentos
if [ "$(cat "$estado/fallo" 2>/dev/null)" = "$faltan" ] && [ -n "$(find "$estado/fallo" -mmin -60)" ]; then exit 0; fi
echo "Certificado para:$faltan"
if certbot certonly -n --webroot -w /var/www/letsencrypt --cert-name "$dominio" --expand "${todos[@]}"; then
  rm -f "$estado/fallo"
  nginx -t -q && systemctl reload nginx
else
  printf '%s' "$faltan" > "$estado/fallo"; exit 1
fi
