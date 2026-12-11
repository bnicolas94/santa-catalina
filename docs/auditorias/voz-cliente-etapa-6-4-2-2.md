# Etapa 6.4.2.2 — Reversión de aplicación

Fecha: 2026-12-11. Rama candidata: `codex/voz-cliente-etapa-6-4`, base `e5bffa6`.

## Resultado

**Reversión de aplicación viable en el entorno Windows ensayado.** El SHA
productivo `0a3463274696d0066f630b7b9371ee4da7a24f5a` compiló, inició de ambas
formas y autenticó un usuario ficticio contra `voz_stage642_restore`, que conserva
la migración adicional aplicada. No existe evidencia de incompatibilidad entre
ese código y las columnas aditivas. Esto sustituye la conclusión provisional del
informe 6.4.2.1; no equivale a una certificación Linux ni autoriza un despliegue.

## Diagnóstico exacto

Directorio: `C:\Users\sandw\.codex\worktrees\voz-cliente-prod-0a346`.
Destino exclusivo: `127.0.0.1:55433/voz_stage642_restore`.
Node local: `24.14.0`; Prisma y cliente: `6.19.2`; motor Windows
`c2990dca591cba766e3b7ef5d9e8a84796e47ab7`. El Schema Engine está disponible
(18.974.720 bytes). Las dependencias se reutilizan mediante un junction al
`node_modules` instalado del repositorio candidato; no se hizo una instalación
limpia del lock anterior. Se generó el cliente con el schema del SHA anterior.

La conexión usada en el ensayo fallido anterior tenía una contraseña local
incorrecta. Se reprodujo el error detallado:

```text
Error: P1000: Authentication failed against database server, the provided database credentials for `postgres` are not valid.
Please make sure to provide valid database credentials for the database server at the configured address.
```

El puerto respondía. Al reutilizar las credenciales de `.env.local` del ERP y
cambiar únicamente la base a `voz_stage642_restore`, status y deploy pasaron.
No se cambiaron contraseñas, permisos, esquema ni migraciones para lograrlo.
La hipótesis anterior de incompatibilidad de esquema no estaba demostrada.

## Componentes separados

| Componente | Resultado y evidencia |
|---|---|
| A. `npx prisma generate` | Aprobado, cliente anterior generado en 2,36 s. |
| B. `npx prisma migrate status` | Aprobado: 58 migraciones locales; `Database schema is up to date!`. |
| C. `npx prisma migrate deploy` | Aprobado en la copia autorizada: `No pending migrations to apply.` |
| D. `node node_modules/next/dist/bin/next build --webpack` | Aprobado, exit 0, 165,14 s; compilación 58 s y 231 páginas generadas. |
| E. `node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3171` | Aprobado: Ready en 2,5 s. |
| F. `node scripts/start-erp.cjs -H 127.0.0.1 -p 3171` | Aprobado: migraciones sin pendientes, Ready en 1,994 s. |

Antes de terminar la compilación hubo un sondeo prematuro de ambos arranques:
`ENOENT`, `.next/prerender-manifest.json` ausente. Se repitieron sólo los
arranques después de completar el mismo build; ambos pasaron. No se reinició
innecesariamente la compilación.

La copia tiene registro finalizado de `20261210200000_voz_enlaces_generales` y
las cinco columnas nuevas: `nombre`, `descripcion`, `origen`, `campana`,
`version`. `vozEnlaceGeneral.findMany()` del cliente anterior ejecutó sin error
y devolvió cero filas (la tabla estaba vacía). No se revirtió la migración.

## Validación funcional autenticada

Se creó temporalmente `rollback6422@local.test` con rol ADMIN exclusivamente en
la copia. Se obtuvo CSRF y se envió la contraseña al callback real de Credentials
de NextAuth. `/api/auth/session` confirmó la identidad. Se eliminaron el usuario
y su contraseña de prueba al terminar: conteo final del fixture = 0.

Las siguientes consultas autenticadas devolvieron JSON con datos y estructura
esperada, comprobando consultas reales y no sólo páginas HTTP 200:

| Área | Operación | Evidencia sanitizada |
|---|---|---|
| Panel | `/api/dashboard` | KPIs y agrupaciones: pedidosHoy, lotesHoy, produccionPorUbicacion. |
| Pedidos | `/api/pedidos?limit=1` | pedidos, pagination y stats. |
| Producción | `/api/lotes` | Arreglo de lotes consultado correctamente. |
| Stock | `/api/stock-producto` | Arreglo de stock consultado correctamente. |
| Asistencia | `/api/fichadas?fechaDesde=2026-12-11&fechaHasta=2026-12-11` | Arreglo de fichadas consultado correctamente. |
| Voz | `/api/voz-cliente/resumen` | kpis, previos, evolucion, distribucion, aspectos y sucursales. |
| Voz | `/api/voz-cliente/configuracion` | clave, valor, version y metadatos. |

El primer sondeo usó `/api/produccion` (404) y GET de
`/api/empleados/asistencia-diaria` (405, esa ruta es de escritura). Se corrigieron
las rutas de consulta según los consumidores reales. Los resultados aprobados
son los de la tabla anterior. No hubo inspección visual ni operaciones de negocio
de escritura; el alcance es compatibilidad de aplicación y lectura autenticada.

## Comandos reproducibles y aislamiento

En PowerShell, desde el worktree indicado:

```powershell
$line = Get-Content 'C:\Users\sandw\Documents\santa-catalina\.env.local' | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
$u = [uri]($line.Substring(13).Trim('"'))
if ($u.Host -ne '127.0.0.1' -or $u.Port -ne 55433) { throw 'Destino no autorizado' }
$env:DATABASE_URL = $u.GetLeftPart([System.UriPartial]::Authority) + '/voz_stage642_restore'
$env:NEXTAUTH_SECRET = 'local-rollback-stage6422'
$env:NEXTAUTH_URL = 'http://localhost:3171'
$env:MP_REPORTES_AUTO = 'false'
$env:SHEETS_CAJA_AUTO = 'false'
$env:SHEETS_STOCK_AUTO = 'false'
$env:PEDIDOS_ONLINE_EXCEL_AUTO = 'false'
$env:VOZ_RECURRENCIAS_AUTO = 'false'
$env:VOZ_LOCAL_QR = 'false'
npx prisma generate
npx prisma migrate status
npx prisma migrate deploy
node node_modules/next/dist/bin/next build --webpack
node scripts/start-erp.cjs -H 127.0.0.1 -p 3171
# Ctrl+C para detener.
```

El arranque directo sólo se utilizó para diagnóstico, sin proponer cambios al
arranque productivo. Se detuvieron ambos servidores y el puerto 3171 quedó sin
listener. No se crearon respaldos, no se accedió a producción ni se alteraron
Railway, main, PDV, CRM o Sheets. Las limitaciones de Node local y dependencias
reutilizadas deben conservarse al interpretar el resultado; la compatibilidad
Linux con instalación limpia sigue fuera de esta etapa de objetivo único.
