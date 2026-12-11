# Voz del cliente — etapa 6.2.1

Base dc5a299, rama codex/voz-cliente-etapa-6-2. Cambios limitados a gestión, exportación de invitaciones y vista previa de QR.

## Entorno aislado y causa

El error 53100 reportó que PostgreSQL no podía ampliar segmentos de memoria compartida. El montaje original tenía 64 MiB. La ampliación del montaje en funcionamiento fue rechazada por Docker; se detuvo el contenedor original y se montó el mismo volumen sintético en codex-voz-stage621-pg, con 512 MiB y publicación exclusiva en 127.0.0.1:55433. El contenedor no tiene límite explícito de CPU ni memoria; Docker informó hasta 7.573 GiB. PostgreSQL conserva shared_buffers=128 MiB, work_mem=4 MiB, max_connections=100, max_parallel_workers=8 y max_parallel_workers_per_gather=2. La URL no fija connection_limit; se conservó el pool por defecto. Se reutilizó la base sintética existente (200.000 invitaciones, 50.000 opiniones del fixture). No se alteró infraestructura productiva.

## Plan y cambios

EXPLAIN (ANALYZE, BUFFERS) sobre una consulta representativa de cohorte y reemisión mostró 200.000 ejecuciones del subplan de auditoría, 203.475 buffers compartidos encontrados, ordenamiento externo de 9.192 kB y 1.445 ms de ejecución. Con el conjunto deduplicado de reemisiones y LEFT JOIN, el plan utilizó hash y paralelismo, 7.594 buffers encontrados y 409 ms; persistió ordenamiento externo. Las muestras del plan fueron puntuales y no tenían el mismo estado de caché. La consulta de bandeja conserva su comprobación de reemisión por fila. No se añadieron índices ni se cambió la definición de cohorte.

El CSV de invitaciones ejecuta únicamente el listado acotado, sin calcular conteos ni estadísticas ajenas. La vista previa requiere SVG a través del mismo endpoint y conserva su comprobación de disponibilidad; las descargas PNG siguen disponibles. No se incorporó caché.

## Método

verificar_voz_stage621.ts mide directamente el servicio de gestión. Arranca un proceso distinto por fase, registra la primera llamada y repite 100 intentos por concurrencia. Calcula percentiles sólo de éxitos y registra fallos por separado. Los resultados no representan latencia HTTP. El escenario reutilizado concentra el fixture en enero de 2024. Quedaron fuera la redistribución representativa, la repetición A/B y el análisis completo de los ocho planes solicitados. Las pruebas HTTP puntuales y la compilación coincidieron parcialmente con la línea base. La suite general se ejecuta después de terminar la carga.

## Verificaciones y límites

La prueba HTTP de 6.2 extendida pasó contra Next local y PostgreSQL aislado. Incluyó origen legítimo, origen no autorizado, Sec-Fetch-Site cross-site, permisos revocados, exportación vacía y rechazo por más de 10.000 filas. Quedaron sin probar el CSV con exactamente 10.000 filas, el fallo simulado de permisos, la matriz completa, carga mixta HTTP, impacto del detector, carreras adicionales e indisponibilidad externa simulada. No se ensayaron operaciones contra producción.

El primer tsc coincidió con regeneración de tipos de Next dev (TS6053). Se detuvo el servidor para repetir.

Con 512 MiB, la línea base registró cero mensajes 53100 en el cliente. A 25 solicitudes concurrentes fallaron 100/100 y se observaron esperas agotadas del pool Prisma (21 conexiones, 10 segundos). Hasta concurrencia 10 completó 100/100 por nivel. El código optimizado limita a dos gestiones simultáneas por proceso y 48 en espera; cuando la cola está llena responde 503. Esta decisión cambia la latencia de espera, no los datos ni su frescura. La comparación de solicitudes incluye esa espera. No hay coordinación entre réplicas.

## Resultados C, 512 MiB, 100 intentos por celda

| Concurrencia | Base éxitos | Base p95 (ms) | Optimizada éxitos | Optimizada p95 (ms) |
|---|---:|---:|---:|---:|
| 1 | 100 | 2047 | 100 | 1976 |
| 5 | 100 | 5352 | 100 | 5770 |
| 10 | 100 | 10644 | 100 | 8786 |
| 25 | 0 | N/D | 100 | 22400 |

A 25 ya no fallaron solicitudes en la corrida optimizada, pero p50/p95/p99 fueron 11.620/22.400/24.395 ms; el rendimiento sigue sin aceptación. El JSON adjunto incluye percentiles, errores, rendimiento y primera llamada. Antes de considerar producción, separar consultas de bandeja y agregados, medir con solicitudes HTTP representativas y completar los escenarios, carreras y controles pendientes.

Prisma validate, TypeScript, ESLint dirigido y build con npx next build --webpack pasaron. El diagnóstico final de integridad ejecutó seis consultas, todas con cero incidencias; la ampliación a evidencias, consolidaciones, evaluaciones y auditoría está pendiente. La suite del módulo pasó 59/59, incluida decodificación de PNG; la suite ERP dio 684/685 sin omitidas, con la falla preexistente de Nota libre en capacidad-productiva.test.ts.
