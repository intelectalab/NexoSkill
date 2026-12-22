#!/bin/bash
# Respaldos: la base, los archivos y las claves del servidor, cifrados con restic.
#   vigilar            uno cada RESPALDO_HORAS (lo que hace el servicio)
#   respaldar          uno ahora, y lo restaura en una base aparte para comprobarlo
#   listar             los que hay
#   restaurar [id]     vuelve a uno; sin id, al último. Con --reemplazar si ya hay datos
set -euo pipefail
export PGHOST=db PGUSER=postgres PGOPTIONS="-c client_min_messages=warning"
BASE=nexo; PRUEBA=nexo_comprobacion; TRABAJO=/trabajo; MARCA=/estado/respaldo
HORAS=${RESPALDO_HORAS:-6}

decir() { echo "$(date '+%F %T') $*"; }
limpiar() { rm -rf "${TRABAJO:?}"/*; }
sql() { psql -qAtX -v ON_ERROR_STOP=1 "$@"; }
# Cuántas filas hay en cada tabla
CUENTAS="select c.relnamespace::regnamespace||'.'||c.relname||' '||(xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I', c.relnamespace::regnamespace, c.relname), false, true, '')))[1]
  from pg_class c where c.relkind in ('r','p') and c.relnamespace::regnamespace::text not in ('pg_catalog','information_schema') order by 1"

nueva_base() {
  sql -d postgres -c "drop database if exists $1 with (force)" -c "create database $1"
}

respaldar() {
  restic cat config >/dev/null 2>&1 || restic init
  restic unlock -q || true
  limpiar
  # La copia y la cuenta ven la base en el mismo instante, aunque la gente siga trabajando
  coproc FOTO { sql -d "$BASE"; }
  local entrada=${FOTO[1]} salida=${FOTO[0]} pid=$FOTO_PID foto
  echo "begin isolation level repeatable read read only; select pg_export_snapshot();" >&"$entrada"
  read -r foto <&"$salida"
  pg_dump -d "$BASE" --snapshot="$foto" -Fc -Z0 -f "$TRABAJO/nexo.dump"
  sql -d "$BASE" -c "begin isolation level repeatable read" -c "set transaction snapshot '$foto'" -c "$CUENTAS" >"$TRABAJO/cuentas.txt"
  echo '\q' >&"$entrada"; wait "$pid" || true
  restic backup -q --host nexoskill "$TRABAJO/nexo.dump" "$TRABAJO/cuentas.txt" /archivos /claves

  # Un respaldo que nadie restauró no es un respaldo
  limpiar
  restic restore latest -q --target "$TRABAJO/vuelta" --include "$TRABAJO"
  nueva_base "$PRUEBA"
  pg_restore -d "$PRUEBA" --exit-on-error "$TRABAJO/vuelta$TRABAJO/nexo.dump"
  sql -d "$PRUEBA" -c "$CUENTAS" | diff - "$TRABAJO/vuelta$TRABAJO/cuentas.txt"
  sql -d postgres -c "drop database $PRUEBA with (force)"
  limpiar

  restic forget -q --host nexoskill --group-by host --keep-within 2d --keep-daily 30 --prune
  # Los domingos relee una parte de lo guardado, por si el disco lo dañó
  if [ "$(date +%u)" = 7 ]; then restic check -q --read-data-subset=10%; else restic check -q; fi
  touch "$MARCA"
  decir "Respaldo hecho y comprobado"
}

restaurar() {
  local id=latest reemplazar= a n
  for a in "$@"; do if [ "$a" = --reemplazar ]; then reemplazar=1; else id=$a; fi; done
  if [ -z "$reemplazar" ] && [ "$(sql -d postgres -c "select count(*) from pg_database where datname='$BASE'")" = 1 ] \
     && [ "$(sql -d "$BASE" -c "select to_regclass('public.tenants') is not null")" = t ] && [ "$(sql -d "$BASE" -c 'select count(*) from tenants')" != 0 ]; then
    decir "Ya hay instituciones en este servidor. Para perderlas y volver al respaldo: restaurar $id --reemplazar"; exit 1
  fi
  limpiar
  restic restore "$id" -q --target "$TRABAJO/vuelta"
  nueva_base "$BASE"
  POSTGRES_DB=$BASE POSTGRES_USER=$PGUSER sh /usr/local/bin/01-roles.sh
  pg_restore -d "$BASE" --exit-on-error "$TRABAJO/vuelta$TRABAJO/nexo.dump"
  sql -d "$BASE" -c "$CUENTAS" | diff - "$TRABAJO/vuelta$TRABAJO/cuentas.txt"
  find /archivos -mindepth 1 -delete
  cp -a "$TRABAJO/vuelta/archivos/." /archivos/
  # Cada archivo tiene que ser, byte por byte, el que la base recuerda
  sql -d "$BASE" -F '  /archivos/' -c "select checksum, path from files where disk = 'files' and scan_status = 'CLEAN'" >"$TRABAJO/sumas"
  [ ! -s "$TRABAJO/sumas" ] || sha256sum --quiet -c "$TRABAJO/sumas"
  n=$(wc -l <"$TRABAJO/sumas")
  limpiar
  decir "Restaurado: $(sql -d "$BASE" -c 'select count(*) from tenants') instituciones, $(sql -d "$BASE" -c 'select count(*) from users') personas y $n archivos revisados"
}

case ${1:-vigilar} in
  vigilar)
    while true; do
      if [ -z "$(find "$MARCA" -mmin -$((HORAS * 60)) 2>/dev/null)" ]; then
        # En otro proceso: dentro de un «||», bash no se detendría en el primer error
        bash "$0" respaldar || { decir "FALLÓ el respaldo; se repite en 30 minutos"; sleep 1500; }
      fi
      sleep 300
    done ;;
  respaldar) respaldar ;;
  listar) restic snapshots --compact ;;
  restaurar) shift; restaurar "$@" ;;
  *) sed -n '2,7p' "$0"; exit 1 ;;
esac
