# Voz del cliente — auditoría 6.2

Base c9b5be9. Revisión y validación local del módulo. Los cambios funcionales se limitan a autorización y origen de solicitudes administrativas.

## Seguridad

- Alto: el JWT podía conservar permisos si fallaba el refresco de NextAuth. Las puertas de Voz resuelven el rol asignado, permisos individuales y ubicación desde PostgreSQL y devuelven 503 si no pueden verificarlos. Las dobles comprobaciones de permisos consumen la sesión recalculada. No se cambió NextAuth global.
- Medio: revisión y ejecución manual del detector aceptaban POST sin exigir formato. Ahora comparten el lector JSON acotado del módulo. Las escrituras con cuerpo verifican Origin contra NEXTAUTH_URL y VOZ_URL_PUBLICA y rechazan Sec-Fetch-Site cross-site. Una solicitud sin Origin aún debe tener el formato JSON y pasar autenticación. No se usan Host ni X-Forwarded-Host como lista de confianza.
- HTTP real: verificar_voz_stage62_http.ts pasó. Incluye ausencia de sesión en 16 rutas, historial con roles autorizado y denegado, sesión inválida, CSV, origen permitido y rechazado en revisión/detector, retirada de permiso individual, degradación de ADMIN, baja y eliminación con el mismo JWT. La matriz no cubre todas las combinaciones de método y rol ni hubo inyección controlada de un fallo de refresco.

## Entorno y carga

i7-1355U, 12 procesadores lógicos, 16.79 GB de RAM total y 3.42 GB libres al inicio. Windows 10.0.26300, Node 24.14.0, Prisma 6.19.2 con configuración de conexión existente, PostgreSQL 17.10 en contenedor local. Tamaño inicial 16.64 MB. Transporte de prueba directo, no HTTP. La carga coincidió parcialmente con la regresión local. No se alteraron las protecciones productivas.

verificar_voz_stage62_carga.ts usa IDs deterministas, guarda un pedido por invitación y nunca más de una opinión por pedido. La base guardada tiene volúmenes base acumulativos A (1.000/5.000/200/100), B (10.000/50.000/2.000/1.000) y C (50.000/200.000/10.000/5.000) en orden opiniones, invitaciones, casos, oportunidades. Los escenarios completos del pliego quedan pendientes: los datos se concentran en enero de 2024, sin mezcla representativa por sede, enlaces, evidencias, respuestas y evaluaciones.

Dos rondas por concurrencia 1, 5, 10, 25, con 2, 10, 20 y 50 muestras por combinación. Gestión, lectura paginada directa y generación PNG/SVG. La consulta inicial de gestión calentó cada volumen. No hay contraste controlado frío/caliente; con pocas muestras el p99 aproxima el máximo. El JSON adjunto contiene milisegundos, muestras, errores, rps, RSS y CPU del proceso Node. Los percentiles incluyen duración de intentos fallidos.

| Gestión directa | Concurrencia | p50 ms | p95 ms | p99 ms | Errores |
|---|---:|---:|---:|---:|---:|
| A | 25 | 359 | 407 | 418 | 0/50 |
| B | 25 | 2598 | 3399 | 3579 | 0/50 |
| C | 1 | 1394 | 1517 | 1517 | 0/2 |
| C | 25 | 10146 | 10178 | 10180 | 50/50 |

En C PostgreSQL registró 53100 al ampliar memoria compartida. En la misma carga C/25 el p95 de opinión paginada fue 112 ms, PNG 6642 ms y SVG 20 ms. Hallazgo de rendimiento alto para gestión y medio para PNG bajo carga. No se puede atribuir exclusivamente a hardware o código. Los objetivos HTTP no son comparables directamente. EXPLAIN ANALYZE de la página simple usó Index Scan backward sobre voz_opiniones_created_at_calificacion_idx, 25 filas, 0.127 ms SQL. Falta un plan comparable de las agregaciones de gestión. No se añadieron índices ni hay comparación controlada antes/después.

## Regresión e integridad

- Prisma validate, TypeScript y lint dirigido pasaron.
- npm test: 685 pruebas, 684 aprobadas, 1 fallida, 0 omitidas. Única falla observada: Nota libre en capacidad-productiva.test.ts, ya registrada antes de esta intervención. Incluye las 59 pruebas del módulo.
- Integraciones 5.4, 5.3, 5.2 y 4.1 aprobadas. Cubren estadísticas, desactivación secuencial, publicación, idempotencia concurrente, emisión concurrente, consumo único, reemisión, revocación y consolidación concurrente. No se ensayaron todas las carreras solicitadas.
- verificar_voz_stage62_integridad.ts devolvió cero en seis diagnósticos: opiniones duplicadas, invitaciones activas duplicadas, pedidos y casos huérfanos, vínculos inconsistentes y estados incompatibles. La ejecución fue posterior a las regresiones y coincidió con la carga; no constituye una lectura exhaustiva final de todas las tablas.
- Los mocks existentes ejercitan Sheet parcial, total y cambios de pedido. La regresión pública usa PostgreSQL local y datos sintéticos. Queda pendiente coordinar una simulación de credenciales inválidas, lentitud y PDV caído contra todas las rutas.
- Primer build abortó con EPERM al regenerar el motor de Prisma en Windows mientras seguía en uso.

## Continuidad

La evidencia habilita revisión independiente de los cambios, no aceptación de rendimiento ni autorización de producción. Completar matriz HTTP, carreras faltantes, mezcla HTTP, CSV a 10.000 y sobre el límite, detector bajo carga y diagnósticos de auditoría. Repetir C con memoria compartida dimensionada y registrar planes de gestión antes de optimizar. La etapa 6.3 queda fuera de esta entrega.

Build Webpack completo: npm run build -- --webpack finalizó con código 0 tras liberar el motor; Prisma generate aprobado y 236 páginas estáticas generadas.
