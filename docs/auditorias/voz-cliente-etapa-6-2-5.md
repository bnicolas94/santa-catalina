# Voz del cliente — etapa 6.2.5

Base de trabajo `cd6ed88`, rama `codex/voz-cliente-etapa-6-2`. Todas las pruebas nuevas se ejecutaron sobre PostgreSQL local en Docker. No se desplegó, no se aplicaron migraciones productivas y no se accedió a fuentes reales.

## Integridad

La consulta de sólo lectura identificó 22 invitaciones respondidas sin opinión. Veintiuna pertenecen al fixture deliberadamente incompleto de `scripts/verificar_voz_stage54.ts`, que marca `respondida_at` al preparar datos estadísticos sin crear opiniones. El registro restante fue creado por `scripts/verificar_voz_stage52.ts`, actor sintético `prueba`, durante una reemisión concurrente. Tiene auditoría `REEMITIR`, pedido entregado, invitación anterior revocada y ninguna opinión. Es un artefacto histórico de la prueba, no una operación normal de producción.

La comprobación equivalente sobre la base limpia `voz_stage625_clean`, creada con `prisma db push` exclusivamente para esta validación, dio cero en opiniones duplicadas, invitaciones activas duplicadas, pedidos y casos huérfanos, vínculos inconsistentes, estados imposibles, ciclos de consolidación, consumo inconsistente y eventos huérfanos.

## Seguridad HTTP

Se incorporó `resolverPermisosVoz` para centralizar la resolución desde la base vigente. El fallo simulado de la consulta de empleado produce 503 y no ejecuta escrituras. La matriz anterior verificó rutas de formularios, configuración, opiniones, casos, compensaciones, oportunidades, acciones, evaluaciones, consolidación, Diario, recurrencias, invitaciones, enlaces, QR, estadísticas y exportaciones con permisos correctos e incorrectos. El requisito conjunto de Voz del cliente y Diario se mantuvo.

## Fuentes externas

`verificar_voz_stage625_externos.ts` simuló una hoja indisponible y una caída completa. Con una fuente disponible, las opiniones históricas siguen consultables y la captura nueva queda bloqueada por fuente parcial. Con todas las fuentes caídas, consultar y fotografiar pedidos se rechaza. Las pruebas unitarias existentes cubren credenciales, formatos, ambigüedad y respuestas incompletas. No se tocaron Sheets, PDV ni CRM.

## Carreras

`verificar_voz_stage41.ts` pasó con una consolidación concurrente exitosa, una operación rechazada, estabilidad de agrupación, exclusión y reincorporación de evidencias, evaluación, cierre y detector. La carrera de revocación contra recepción pasó en la suite 5.2, con una única operación exitosa y sin opinión cuando ganó la revocación.

## Casos y JIT

La medición de sólo lectura sobre el mismo predicado devolvió 100 filas en ambas condiciones. `SET LOCAL jit = off` midió 65,18 ms y JIT activado 1.146,20 ms en la ejecución puntual. `SHOW jit` global permaneció `on` antes y después. La prioridad y el conjunto de resultados coincidieron.

## Validaciones

| Verificación | Resultado | Evidencia |
|---|---|---|
| Prisma validate | Aprobado | comando ejecutado |
| TypeScript | Aprobado | comando ejecutado |
| ESLint dirigido | Aprobado | archivos de Voz y scripts 6.2.5 |
| Pruebas del módulo | 60/60 | `npx tsx --test 'lib/voz-cliente/*.test.ts'` |
| Integridad limpia | 0 inconsistencias | `verificar_voz_stage625_integridad.ts` |
| Externos aislados | Aprobado | `verificar_voz_stage625_externos.ts` |
| Carreras 6.2.1/6.2.2/4.1 | Aprobado en fixture aislado | `verificar_voz_stage41.ts` |
| Casos con JIT local | Resultados iguales | `verificar_voz_stage625_casos.ts` |
| Suite general | 684/685 | Una falla histórica de capacidad productiva, `Nota libre` |
| Build Webpack | Aprobado | `npx next build --webpack` |

TypeScript y ESLint dirigido pasaron después de corregir los tipos de los scripts de evidencia. `prisma validate` también pasó. No se ejecutaron migraciones ni se modificó la base productiva.

## Matriz consolidada de pendientes

| Escenario | Resultado | Limitación | Producción |
|---|---|---|---|
| Integridad de datos coherentes | Aprobado en base limpia | La base histórica conserva 22 artefactos sintéticos | No bloqueante |
| Operaciones normales de recepción | Aprobado | La discordancia histórica no se reproduce con el flujo actual | No bloqueante |
| Fallo de autorización | Aprobado | Simulación sobre resolver y no una caída de PostgreSQL HTTP completa | No bloqueante |
| Matriz de todos los controladores | Parcialmente cubierta | Algunas variantes profundas sólo tienen pruebas unitarias | Bloqueante para aceptación formal |
| Sheets parcial y total | Aprobado mediante mocks | No se ejecutó contra proveedor real | No bloqueante |
| PDV indisponible | Bloqueado por ausencia de conector aislable en Voz | No se accedió al PDV | Bloqueante para aceptación formal |
| Carreras de enlaces, sucursales, configuración, formularios | No todas tienen escenario HTTP dedicado | Hay cobertura de reglas y transacciones | Bloqueante para aceptación formal |
| Carreras de oportunidades y detector | Aprobado por suite 4.1 | Fixture local | No bloqueante |
| Casos y JIT | Aprobado para el predicado medido | No es una medición HTTP nueva | No bloqueante |
| Suite general | 684/685 histórico | Falla preexistente de capacidad productiva | Bloqueante de suite global, ajeno a Voz |

No se declara aceptación productiva. La etapa queda detenida hasta revisión independiente.
