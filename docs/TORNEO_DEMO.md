# Torneo de demostración y cuentas (Issue #15)

Este documento describe el torneo de demostración cargado en PostgreSQL mediante `backend/app/seed_demo.py` para las pruebas y la defensa de **Modo Torneo**.

## Torneo configurado

- **Nombre:** `Copa Universitaria UPSE 2026`
- **ID fijo:** `10000000-0000-4000-8000-000000000001`
- **Zona horaria:** `America/Guayaquil`

### Equipos inscritos (4)

| Código | Nombre | ID |
| --- | --- | --- |
| `SIS` | Sistemas FC | `10000000-0000-4000-8000-000000000101` |
| `TEL` | Telecom United | `10000000-0000-4000-8000-000000000102` |
| `ELE` | Electrónica SC | `10000000-0000-4000-8000-000000000103` |
| `IND` | Industrial Atlético | `10000000-0000-4000-8000-000000000104` |

### Jornadas y partidos iniciales

| Jornada | Partido | Estado inicial | Marcador | Versión | ID |
| ---: | --- | --- | --- | ---: | --- |
| 1 | Sistemas FC vs Telecom United | `finalizado` | `2 - 1` | `1` | `10000000-0000-4000-8000-000000000201` |
| 1 | Electrónica SC vs Industrial Atlético | `finalizado` | `1 - 1` | `1` | `10000000-0000-4000-8000-000000000202` |
| 2 | Sistemas FC vs Electrónica SC | `finalizado` | `3 - 0` | `1` | `10000000-0000-4000-8000-000000000203` |
| 2 | Telecom United vs Industrial Atlético | `programado` | `null - null` | `1` | `10000000-0000-4000-8000-000000000204` |
| 3 | Industrial Atlético vs Sistemas FC | `programado` | `null - null` | `1` | `10000000-0000-4000-8000-000000000205` |
| 3 | Telecom United vs Electrónica SC | `programado` | `null - null` | `1` | `10000000-0000-4000-8000-000000000206` |

El partido **Jornada 2 · Telecom United vs Industrial Atlético** (`10000000-0000-4000-8000-000000000204`) se mantiene `programado` con goles nulos y `version: 1` para registrar su marcador en vivo durante la demostración y verificar las pruebas P06 y P08.

## Carga idempotente

Las contraseñas **nunca** se guardan en el repositorio. Después de levantar Docker Compose y aplicar `alembic upgrade head`, ejecuta desde la raíz del proyecto:

```powershell
docker compose exec api python -m app.seed_demo
```

El comando solicita de forma interactiva las contraseñas para:

- **Organizador:** `organizador@modotorneo.ec` (rol `organizador`, miembro del torneo)
- **Participante:** `participante@modotorneo.ec` (rol `participante`, miembro del torneo)

También admite personalizar correos con `--organizador-correo` y `--participante-correo`. Volver a ejecutar el comando no duplica equipos ni partidos y no sobrescribe marcadores ya confirmados.

## Verificación rápida de la API

Con los contenedores en ejecución, comprueba con ambas cuentas:

1. `POST /api/v1/auth/login` para obtener los tokens de organizador y participante.
2. `GET /api/v1/torneos` y `GET /api/v1/torneos/10000000-0000-4000-8000-000000000001/snapshot` con ambos tokens.
3. `PUT /api/v1/torneos/10000000-0000-4000-8000-000000000001/partidos/10000000-0000-4000-8000-000000000204/resultado` con el token de organizador y confirma el cambio al refrescar el snapshot desde la cuenta participante.

Las credenciales reales de demostración deben compartirse con el equipo y el docente por un canal privado apropiado (fuera de Git).
