#!/bin/sh
# Arranca el antivirus y mira que siga vivo. Si a la máquina le falta memoria, el sistema lo cierra, pero la imagen
# no se entera: el contenedor seguía encendido sin revisar nada. Aquí termina, y Docker lo vuelve a levantar.
CADA="${VIGILA_CADA:-15}"
ESPERA="${VIGILA_ESPERA:-60}"

vivo() {
    # Uno cerrado queda en la lista de procesos, pero sin su línea de comando
    for p in $(pidof clamd); do
        grep -q . "/proc/$p/cmdline" 2>/dev/null && return 0
    done
    return 1
}

sh /init &

visto=no
vueltas=0
while sleep "$CADA"; do
    if vivo; then
        visto=si
        continue
    fi
    vueltas=$((vueltas + 1))
    # La primera vez baja las firmas antes de arrancar: puede tardar, y hasta media hora no se da por perdido
    if [ "$visto" = si ] || [ $((vueltas * CADA)) -ge 1800 ]; then
        echo "El antivirus se cerró. En $ESPERA segundos se levanta de nuevo."
        # Deja que la máquina recupere memoria: necesita cerca de 1 GB
        sleep "$ESPERA"
        exit 1
    fi
done
