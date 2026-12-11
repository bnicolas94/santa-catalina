# Voz del cliente — etapa 6.2.2

Base 189f5ef, rama codex/voz-cliente-etapa-6-2. La API de gestión acepta seccion=bandeja, resumen, sucursales, estadisticas, enlaces, opiniones o sedes. Conserva la respuesta combinada sin sección para consumidores anteriores. Cada CSV selecciona su operación. La bandeja usa listado y conteo, el resumen global evita agrupar por sede, y la comparación conserva los denominadores y el LEFT JOIN deduplicado de reemisiones. Sin cambios de esquema.

El panel cancela solicitudes anteriores, consulta bandeja al paginar y excluye los filtros operativos de las claves de estadísticas. Cada sección informa carga, error y fecha. Generación y gestiones locales refrescan las consultas; respuestas externas se observan al recuperar foco o cada minuto con el panel visible. Los datos de la clave anterior se ocultan.

Colas por proceso: tres cupos rápidos y dos pesados, hasta 48 pendientes por cola, con espera máxima de 8 segundos y cancelación delegada a Request.signal. El límite no cancela SQL iniciado ni coordina réplicas. La saturación devuelve 503. Sin cachés ni ampliación del pool.

## Medición

Next dev Webpack local con PostgreSQL aislado y /dev/shm de 512 MiB. Fixture reutilizado de 200.000 invitaciones, sin regenerarlo. Una solicitud inicial por sección y una tanda por nivel 1, 5, 10, 25. Percentiles de éxitos. La primera llamada incluye compilación bajo demanda. No hubo build ni suite general simultáneos. El JSONL adjunto registra estados HTTP, muestras y rendimiento.

| Operación, concurrencia 25 | Éxitos | p95 exitosos |
|---|---:|---:|
| Bandeja | 25/25 | 6.536 ms |
| Página 2 | 25/25 | 6.583 ms |
| Filtro operativo | 25/25 | 8.486 ms |
| Resumen | 20/25 | 9.299 ms |
| Sucursales | 16/25 | 9.845 ms |
| Estadísticas de enlaces y opiniones | 25/25 | 2.182 ms |

El p95 directo del paquete completo de 6.2.1 fue 22.400 ms. Esa referencia corresponde a otra operación y otro transporte; no se presenta como comparación equivalente. Resumen y sucursales exceden el objetivo de latencia y produjeron 503 de espera. No se hicieron planes nuevos de agregaciones; se conserva el plan de reemisiones de 6.2.1 como antecedente. No se puede aprobar rendimiento operativo con esta evidencia.

## Validación y pendientes

La prueba HTTP confirmó que paginar no devuelve indicadores y exportó 10.000 filas de datos. Se verificó rechazo de una consulta que supera el límite; el servicio lee como máximo 10.001 filas antes de rechazar. La integración 5.4 y seis diagnósticos de integridad aislados pasaron. Quedan pendientes carga mixta con apertura y recepción públicas, medición HTTP representativa de uso normal, las carreras y simulaciones externas pendientes, y la matriz de seguridad ampliada. Son bloqueantes para producción junto con latencia de agregaciones. No se avanzó a 6.3.

TypeScript, lint dirigido y build Webpack aprobados. Suite general: 684/685, con la falla preexistente Nota libre en capacidad-productiva.test.ts. El CSV de 10.000 filas midió 414 ms y 1.874.929 bytes en una sola muestra local.
