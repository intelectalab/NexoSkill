# NexoSkill · Plataforma

El producto real. Se construye por los paquetes de [PLAN.md](../PROTPTIPO/NexoSkill_v21.1/prototipo-simple/PLAN.md). Hecho: **S01, proyecto nuevo**.

## Encender
Solo hace falta Docker Desktop. Desde esta carpeta:

```powershell
docker compose up -d --build --wait
```

La primera vez descarga y prepara todo; las siguientes tardan segundos.

| Dirección | Qué es |
|---|---|
| http://localhost:5180 | La plataforma. Por ahora, la pantalla de estado |
| http://localhost:8180/horizon | Tareas en segundo plano, solo en desarrollo |
| `localhost:5440` | PostgreSQL, base `nexo`. Las claves locales están en `compose.yaml` |

Las tareas en segundo plano tardan hasta un minuto en aparecer como activas; es normal.

Apagar sin perder datos: `docker compose down`.

## Probar

```powershell
docker compose exec app composer lint
```
```powershell
docker compose exec app composer test
```
```powershell
docker compose exec web npm run lint
```
```powershell
docker compose exec web npm test
```

Las pruebas de matemática están en `services/math-evaluator` y corren en GitHub con cada cambio.

## Dónde está cada cosa
- `app/Modules/<Modulo>`: el servidor, por módulos. Uno usa a otro solo por `Application/Contracts` o `Domain/Events`; una prueba lo vigila.
- `frontend/`: la interfaz en React.
- `services/math-evaluator/`: corrige fórmulas. Solo se alcanza desde dentro.
- `docker/` y `compose.yaml`: el entorno de desarrollo. El de producción se hace en S14.
