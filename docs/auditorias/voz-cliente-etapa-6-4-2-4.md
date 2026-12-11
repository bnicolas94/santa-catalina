# Etapa 6.4.2.4 — Seguridad y regresión

Fecha: 2026-12-11. Rama `codex/voz-cliente-etapa-6-4`, base
`f072c8ee6b1658bd6e5f8c651b06ae3e46f8d028`.

## Dictamen

**NO-GO para aceptación formal completa.** Se completaron pruebas reales de
escritura HTTP, ocho carreras y cuatro fallos externos, y se corrigió un defecto
comprobado del CSV. Permanecen pendientes la reversa de consolidación (no existe
operación implementada), el recorrido HTTP exitoso de emisión desde la fuente
simulada y el tratamiento del deadlock de consolidaciones opuestas. No se
presentan como aprobados por tener pruebas de servicios o respuestas 400.

## Entorno

Se reutilizaron Docker, PostgreSQL y el contenedor Linux `voz6423-linux` con
Node 22.23.5 y dependencias existentes. Base exclusiva sintética:
`voz_stage6423_linux`, host `host.docker.internal:55433` desde Docker. Los scripts
nuevos comprueban host, puerto y nombre antes de escribir. No se utilizaron
`voz_stage642_restore`, `voz_stage63_local` ni producción. Se conservaron fixtures
sintéticos para reproducir las pruebas; no se copió información personal real.

Servidor sólo en 127.0.0.1:3183 dentro de Docker. MP, Sheets Caja/Stock, Excel,
detector automático, WhatsApp manual y QR local permanecieron deshabilitados.
Se deshabilitó también la telemetría Next. La ejecución PROGRAMADO del detector
se invocó explícitamente como operación de prueba, sin activar su trabajador.

## Inventario de controladores

Inventario de métodos exportados de `app/api/voz-cliente/**/route.ts`:

| Ruta relativa | Métodos |
|---|---|
| casos | GET, POST |
| casos/[id] | PATCH |
| casos/[id]/compensaciones | POST |
| configuracion | GET, PATCH |
| exportar | GET |
| formularios | GET, POST |
| invitaciones | POST, PATCH |
| invitaciones/[id] | GET |
| invitaciones/pedidos | POST |
| invitaciones/gestion | GET |
| invitaciones/enlaces | GET, POST |
| invitaciones/enlaces/qr | GET |
| metadatos | GET |
| opiniones | GET |
| opiniones/[id] | GET |
| opiniones/[id]/revision | POST |
| oportunidades | GET, POST |
| oportunidades/[id] | GET, PATCH |
| oportunidades/buscar-opiniones | GET |
| oportunidades/resumen | GET |
| oportunidades/exportar | GET |
| oportunidades/[id]/acciones | POST |
| oportunidades/[id]/consolidar | POST |
| oportunidades/[id]/diario | GET, POST |
| oportunidades/[id]/evaluaciones | POST |
| oportunidades/[id]/evidencias | POST |
| publico/contexto | POST |
| publico/enviar | POST |
| recurrencias | GET, POST |
| resumen | GET |

La matriz 6.2/6.4.1 ya verificó sesiones ausentes, inválidas e inactivas,
ADMIN, permisos básicos y formatos. Se priorizaron variantes profundas con
payload válido y estado persistido, no repetir aquella matriz de errores 400.

## HTTP ejecutado

Comando: `npx tsx scripts/verificar_voz_stage6424_http.ts`, dentro de
`/work/candidate`, con DATABASE_URL sintética y NEXTAUTH_SECRET ficticio iguales
a los del servidor. Usa sesiones JWT firmadas para aislar autorización vigente;
el login real ya tiene evidencia válida en 6.4.2.3.

| Escenario | Esperado y observado | Evidencia persistida |
|---|---|---|
| POST revisión | 403 sin permiso, 200 autorizado | Auditorías de opinión 0 → 1 |
| POST caso | 403 / 201 | Casos 3 → 4 |
| PATCH caso | 403 / 200 | Eventos 8 → 9 |
| POST compensación | 403 / 201 | Compensaciones 2 → 3; sin dinero real |
| POST oportunidad | 403 / 201 | Oportunidades 7 → 8 |
| POST acción | 403 / 200 | Acciones 2 → 3 |
| POST enlace | 403 / 200 | Enlaces 6 → 7 |
| PATCH configuración | 403 / 200 | Auditorías configuración 3 → 4 |
| POST publicación | 403 / 201 | Versiones 3 → 4 |
| POST detector | 403 / 200 | Ejecuciones 3 → 4 |
| PATCH oportunidad | 403 / 200 | Eventos 20 → 21 |
| POST evidencias | 403 / 200 | Vínculos 0 → 1 |
| POST evaluación | 403 / 200 | Evaluaciones 2 → 3 |
| POST consolidación | 403 / 200 | Eventos 23 → 25 |
| PATCH marcar enviada y revocar | 403 / 200 | Auditorías 0 → 1 → 2 |
| GET/POST Diario | 403 sin permiso conjunto; 200/201 con ambos | Vínculos 0 → 1 |
| Privacidad contacto | Oculto a lector y sin consentimiento; visible a gestor con consentimiento | Respuesta comprobada por campo |
| Revocar permiso manteniendo JWT | 403 | Ningún enlace adicional |

En **cada escritura denegada** el contador inicial y final fue idéntico. Las
escrituras autorizadas cambiaron el estado y/o generaron auditoría según tabla.
La consulta de permiso fallida conserva el 503 sin escrituras ni fallback en la
prueba del wrapper real `lib/voz-cliente/api.test.ts`, incluida en la suite 63/63;
no se simuló caída HTTP completa de PostgreSQL.

Con `VOZ_HTTP_SOLO_LECTURAS=true` se ejecutaron sólo las combinaciones faltantes
de GET metadatos, resumen de oportunidades, buscar-opiniones (q válido), detalle
de oportunidad y ejecuciones del detector: todas 403 sin permiso y 200 con JSON
válido con permiso. Las lecturas y CSV históricos se ejecutaron también durante
las simulaciones externas.

Límites: emisión POST `/invitaciones` desde lectura externa simulada no se
ejecutó exitosamente mediante HTTP. La recepción pública se ejecutó contra el
servicio real y PostgreSQL, no contra los dos controladores HTTP públicos en
estas pruebas nuevas. No se certifica por ello toda combinación de la matriz.

## Concurrencia real

Comando: `npx tsx scripts/verificar_voz_stage6424_carreras.ts`.
Cada par se dispara con Promise.allSettled, sin esperar la primera operación.
Los checks de resultados válidos están definidos antes de su ejecución.

| Carrera | Resultado válido definido | Observado |
|---|---|---|
| Desactivar enlace / recibir | Recepción anterior al cambio o rechazo; 0/1 opinión coherente | Cambio OK, recepción 404, sin opinión |
| Desactivar sucursal / recibir | Igual, rechazo posterior al cambio | Cambio OK, recepción 410, sin opinión |
| Deshabilitar configuración / recibir | Igual, cierre efectivo posterior | Cambio OK, recepción 503, sin opinión |
| Publicaciones simultáneas | 1 o 2 commits con números distintos; ninguna versión parcial | 1 commit, 1 P2034; incremento de conteo 1 |
| Edición / cierre oportunidad | Una sola revisión aplicada desde la misma versión | 1 commit, 1 P2034; versión incrementada una vez |
| Consolidaciones opuestas | Una sola principal; sin ciclo | 1 commit, 1 deadlock 40P01; integridad sin ciclos |
| Exclusión / vinculación | Una sola revisión; nunca evidencia activa y excluida a la vez | 1 commit, 1 P2034; vínculo + exclusión activa = 1 |
| Evaluaciones concurrentes | Una evaluación desde esa revisión | 1 commit, 1 P2034; una evaluación persistida |
| Detector MANUAL / PROGRAMADO | Serialización por advisory lock | 1 commit, 1 rechazo 409 |

La variante adicional `VOZ_CARRERA_SOLO_REVERSION=true` compitió
REVERTIR_EXCLUSION contra VINCULAR sobre una exclusión activa: reversión OK,
vinculación rechazada 409; sin exclusión activa ni vínculo tras la carrera. La
reincorporación posterior, con versión actualizada, creó exactamente un vínculo.

Los pares disponibles se probaron mediante servicios reales y conexiones
PostgreSQL concurrentes, no por HTTP ni con barrera para forzar todos los órdenes
posibles. En las carreras de recepción ganó siempre la desactivación; no se
declara probado el orden inverso por esta muestra.

Se verificaron 11 eventos y 2 auditorías del actor de las carreras iniciales,
además de los estados, conteos y nueve diagnósticos posteriores. P2034 tiene
traducción a 409 en errorVoz. El deadlock de consolidaciones opuestas no tiene
esa misma clasificación garantizada: puede terminar como 500 sanitizado. No
hubo corrupción, pero queda una incidencia de concurrencia para cierre formal.
No se modificó esa lógica sin una prueba HTTP específica de su tratamiento.

**Reversa de consolidación no ejecutada:** la ruta consolidar sólo exporta POST
y el servicio sólo implementa consolidarOportunidades; no hay operación inversa
que invocar. No se construyó una reversa por SQL ni se agregó una funcionalidad.

## Independencia externa y defecto corregido

`npx tsx scripts/verificar_voz_stage625_externos.ts` ahora valida la base
sintética y ejecuta operaciones reales; se retiró el mensaje antiguo que
afirmaba consulta histórica sin haberla ejecutado.

En cada modo (parcial, total, credencial inválida, timeout) el lector de fuentes
inyectado falló, revalidar rechazó con 503 y el conteo de nuevas invitaciones no
cambió. Se recibieron **3 opiniones por modo** (libre, invitación preemitida y
enlace), se comprobó consumo persistido y se consultaron opiniones históricas,
casos, oportunidades, estadísticas y tres CSV reales mediante HTTP autenticado.
También se generaron PNG/SVG y se ejecutó el detector manual. No se invocaron
fuentes reales. El timeout es una demora de 30 ms seguida de un error inyectado;
no certifica el reloj de timeout del cliente de Google. La falla de credenciales
se inyectó en el lector, sin credenciales reales.

La primera ejecución encontró `GET /exportar?tipo=resenas` → 400. Causa: `tipo`
del informe llegaba a leerFiltrosVoz, que sólo admite LIBRE/VINCULADA como tipo
de opinión. Se eliminó ese parámetro de una copia local antes de leer filtros;
no cambian cálculos, permisos ni el resto de los filtros. La repetición sobre el
build corregido produjo CSV 200 en los cuatro modos. Esa prueba HTTP funciona
también como regresión reproducible del defecto.

## Validaciones finales

| Verificación | Resultado |
|---|---|
| Suite Voz | 63/63; repetida después de corregir exportar |
| Suite general Windows | 688/689 |
| Suite general Linux final | 688/689, 41,10 s |
| Falla general | Histórica de Nota libre, capacidad-productiva.test.ts:135 |
| Integridad tras externos y última carrera | Nueve indicadores en cero |
| TypeScript y ESLint dirigido | Aprobados en Windows y Linux final (exit 0, sin errores) |
| Build normal Linux con corrección | exit 0, 104,60 s, Turbopack; páginas completas |

No se deshabilitaron pruebas. La falla histórica no fue corregida ni ocultada.
Los logs permanecen en el volumen local: `/work/6424-http-final.log`,
`6424-externos.log`, `6424-general-final.log`, `6424-build.log`, `6424-tsc.log`,
`6424-lint.log`. No se ejecutaron pruebas masivas de rendimiento.

## Procedimiento productivo preparado, no ejecutado

Antes de una futura ventana, obtener autorización del gerente y un administrador
ingresa a Voz del cliente → Configuración. Recarga la versión vigente, registra
los valores actuales y desmarca **formulario libre** y **formulario vinculado**,
conservando los demás valores. Guarda y verifica ambos false, versión aumentada
y auditoría. Confirmar que nuevos contextos públicos quedan bloqueados y dejar
documentado quién realizó el cambio. Ante conflicto de versión, recargar y
revisar; nunca sobrescribir el JSON completo con valores predeterminados.

Variables verificadas en código:

- `VOZ_LOCAL_QR=false`: el modo local además está prohibido en production.
- `VOZ_RECURRENCIAS_AUTO=false`: instrumentation y el worker exigen true explícito.
- `VOZ_WHATSAPP_MANUAL=false`: sólo true permite devolver teléfono manual cuando
  además es ADMIN, hay autorización de contacto y el teléfono argentino es válido.
  No inicia un envío automático.

Conservar las configuraciones productivas actuales de Mercado Pago, Sheets Caja,
Sheets Stock y Pedidos Online Excel. Los flags false del aislamiento no se deben
copiar indiscriminadamente a Railway. La habilitación comercial posterior exige
una decisión independiente; no se cambió configuración productiva en esta etapa.

## Matriz consolidada de aceptación

| Requisito | Evidencia vigente | Clasificación |
|---|---|---|
| Respaldo cifrado y restauración | 6.4.2 | Aprobado; conservar política de recuperación de clave |
| Migración aditiva aislada y conservación | 6.4.2/6.4.2.1 | Aprobado |
| Reversión Windows | 6.4.2.2 | Aprobado en entorno probado |
| Linux, instalaciones, arranque y QR | 6.4.2.3 | Aprobado local; diferencias Railway documentadas |
| Permisos, privacidad y escrituras nuevas | Esta etapa | Aprobados escenarios ejecutados |
| Matriz HTTP exhaustiva | Emisión y recepción pública HTTP faltantes | Pendiente, bloqueante formal |
| Carreras disponibles | Esta etapa | Integridad aprobada; deadlock sanitizado requiere cierre |
| Consolidación / reversa | Operación inversa ausente | Pendiente, bloqueante formal |
| Externos | Cuatro modos con operaciones reales | Aprobado al nivel de inyección documentado |
| Regresión global | 688/689, falla histórica ajena | Observación preexistente; no atribuir a Voz |

No se recomienda autorizar el despliegue como cierre completo hasta que la
auditoría independiente resuelva los pendientes explícitos. No se modificaron
producción, Railway, main, PDV, CRM o Sheets, ni se generaron nuevos backups.
