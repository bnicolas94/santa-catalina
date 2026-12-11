# Voz del cliente — etapa 6.2.4

Base 8277e5f. PostgreSQL 17 aislado, datos ficticios, Next en build Webpack local.

## Recepción vinculada

La reproducción instrumentada obtuvo 98/100 con diez clientes y carga administrativa. Los dos 409 expusieron CONFLICTO_SERIALIZACION, Prisma P2034, dos reintentos y sin SQLSTATE proporcionado por Prisma. Las dos invitaciones identificadas por ordinal sintético seguían vigentes, sin respuesta, revocación ni opinión. La coincidencia reproduce el mecanismo, aunque no permite atribuir retrospectivamente cada error de 6.2.3. El diagnóstico no contiene tokens ni datos personales.

Se limitan los reintentos vinculados a cinco, con espera exponencial y dispersión, exclusivamente ante los conflictos ya reconocidos. La recepción libre conserva su comportamiento. Permanecen los bloqueos, transacción serializable, claves únicas y controles de consumo.

## Casos

El EXPLAIN ANALYZE BUFFERS de la clasificación sin caso recorrió unas 51 mil opiniones; con JIT registró 808,612 ms de ejecución y 324,502 ms de compilación JIT. Con SET jit=off, el mismo predicado devolvió 16,294 ms en una ejecución puntual. No es una prueba de caché controlada. El ajuste queda acotado a las dos consultas de clasificación (conteo y página), con SET LOCAL dentro de la transacción. Las demás consultas y los filtros de riesgo permanecen intactos. En carga HTTP, casos midió p95 de 3.099 ms frente a 3.508 ms de 6.2.3; el fixture acumuló opiniones sintéticas y la comparación es orientativa. No alcanza 800 ms.

## Medición final

Con diez clientes, la tanda operativa terminó con 100/100 envíos vinculados (p95 688 ms) y 100/100 envíos libres (p95 339 ms). Con 25 consultas estadísticas simultáneas, se procesaron 10/10 vinculados (p95 417 ms). Las 110 invitaciones quedaron respondidas y asociadas a 110 opiniones distintas. El resumen bajo estrés devolvió 18 HTTP 200 y 7 HTTP 503. El resumen y el formulario libre volvieron a responder HTTP 200 al concluir la tanda.

Casos registró 101/101 HTTP 200 y p95 de 472 ms en la tanda final, por debajo de 800 ms. La dispersión con respecto a la primera tanda (3.099 ms) impide atribuir toda la diferencia al ajuste de JIT. El plan de clasificación es la evidencia directa del efecto de ese ajuste. Las dos tandas se adjuntan en JSONL.

## Permisos y regresiones

La subruta de Diario consultaba los permisos de la sesión. Se integró con la comprobación vigente de Voz del cliente, manteniendo el requisito simultáneo del permiso del Diario.

Las pruebas unitarias del módulo pasaron (59/59). La suite general dio 684/685, igual que en 6.2.3. La falla preexistente corresponde a «Nota libre» en capacidad productiva.

La matriz ampliada pasó contra el build local. Cubrió 18 combinaciones de método y ruta con permiso correcto e incorrecto, más el requisito doble y el retiro de permisos del Diario y la privacidad de opiniones. Las escrituras de la matriz comprueban el paso por autorización mediante validación de entrada. La carrera de revocación y respuesta pasó en PostgreSQL: ganó la revocación, hubo un solo resultado exitoso y no quedó opinión.

## Integridad y pendientes

El diagnóstico ampliado falló por 22 discordancias de consumo fuera de las invitaciones de las tandas HTTP. Veintiuna corresponden al fixture de estadísticas 5.4, que crea invitaciones marcadas como respondidas sin crear la opinión vinculada. Queda una discordancia por atribuir. Dieron cero el diagnóstico específico de las tandas, los ciclos, los eventos huérfanos y los seis diagnósticos originales.

| Evidencia | Estado | Bloqueante para producción |
|---|---|---|
| Matriz completa por controlador y fallo simulado de autorización | Parcial. Permisos vigentes de Diario y privacidad de opiniones verificados | Sí |
| Bajas simultáneas con respuesta, publicación simultánea, cierre, reversa, evaluación y detector doble | Pendiente. Revocación simultánea con respuesta verificada | Sí |
| Simular credenciales inválidas, lentitud o caída de Sheets y PDV, con controladores reales | Pendiente | Sí |
| Carga equivalente de casos y planes para los demás conteos | Parcial. Una de las dos tandas instrumentadas cumplió 800 ms | Sí |
| Diagnósticos ampliados de auditoría, ciclos y relaciones | Ejecutados parcialmente. Una discordancia de consumo pendiente de atribuir | Sí |

Pasaron los scripts de regresión 5.2, 5.3, 5.4 y los seis diagnósticos existentes antes de las tandas. No se declara aceptación operativa ni se avanzó a 6.3.
