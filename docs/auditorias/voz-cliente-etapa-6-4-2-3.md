# Etapa 6.4.2.3 — Compatibilidad Linux y Railway

Fecha: 2026-12-11. Rama: `codex/voz-cliente-etapa-6-4`.

## Resultado

**Aprobado en el entorno Linux local ensayado.** Instalación limpia, generación
Prisma, build normal, arranque con migraciones, autenticación y consultas
funcionaron para ambas versiones. La candidata generó PNG y SVG decodificables
bajo restricciones productivas. No se desplegó ni se accedió a Railway.

| Versión | SHA |
|---|---|
| Candidata | `55c7224d1dbbe676d3c7a0fee1259783121842d1` |
| Productiva/reversión | `0a3463274696d0066f630b7b9371ee4da7a24f5a` |

## Entorno y aislamiento

Imagen reutilizada: `node:22.23.5-bookworm-slim`, ID
`sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb`.
Linux x86_64, Node 22.23.5, npm 10.9.9, OpenSSL 3.0.22, Prisma/cliente 6.19.2,
motor `debian-openssl-3.0.x`, Next.js 16.1.6, sharp 0.34.5, pngjs 7.0.0.

Contenedor `voz6423-linux`; volumen `voz6423-work` con `/work/candidate` y
`/work/previous`; caché persistente `voz6423-npm`. Los fuentes se extrajeron con
`git archive` de cada SHA: no incluyen `.env`, datos no rastreados ni
node_modules Windows. Cada versión tiene dependencias, cliente y `.next` propios.

La imagen mínima no traía OpenSSL. El primer postinstall avisó que no podía
detectarlo y eligió 1.1; se instaló `openssl ca-certificates` con apt y se regeneró
el cliente antes del build. No hubo cambios de dependencias o comandos del ERP.
El OpenSSL 3 y el motor Linux se verificaron después de esa corrección.

Base exclusiva `voz_stage6423_linux` en el PostgreSQL existente. Se copió sólo
estructura e historial técnico de migraciones de la restauración local para
evitar reconstruir el historial antiguo desde cero. Conteos iniciales de
empleados y pedidos: **0 y 0**; no se copiaron registros comerciales ni personales.
La base contiene la migración aditiva finalizada y sus cinco columnas. No se
editaron migraciones ni se usó resolve/reset/db push. Se cargaron sólo un ADMIN
ficticio, un enlace general sintético y la configuración inicial requerida por
las consultas reales de Voz. No se utilizó el snapshot con datos productivos
para ejecutar la aplicación Linux.

La conexión fue `host.docker.internal:55433/voz_stage6423_linux`, tomando la
credencial local en memoria sin imprimirla. Los servidores escucharon sólo en
127.0.0.1:3183 **dentro del contenedor**, sin publicar puertos.

Workers deshabilitados mediante `MP_REPORTES_AUTO=false`,
`SHEETS_CAJA_AUTO=false`, `SHEETS_STOCK_AUTO=false`,
`PEDIDOS_ONLINE_EXCEL_AUTO=false`, `VOZ_RECURRENCIAS_AUTO=false` y
`VOZ_LOCAL_QR=false`. Sin credenciales de integraciones externas. Hubo red para
npm y apt; no se ejecutaron comunicaciones comerciales ni conexiones productivas.
El build mostró el aviso estándar de telemetría Next; no se midió su tráfico.
Para repeticiones se recomienda `NEXT_TELEMETRY_DISABLED=1`.

## Mediciones y resultados

| Comprobación | Candidata | Anterior |
|---|---|---|
| npm ci con lock propio | exit 0, 470 paquetes, 59 s | exit 0, 441 paquetes, 67,05 s |
| Prisma generate | exit 0, cliente Linux, 729 ms tras OpenSSL | exit 0 en postinstall y build |
| Build normal `npm run build` | exit 0, 92,73 s; compilación Turbopack 24 s | exit 0, 77,22 s; compilación Turbopack 16,7 s |
| Páginas y optimización final | Completadas | Completadas |
| migrate deploy en start-erp | 59 migraciones locales, sin pendientes | 58 migraciones locales, sin pendientes |
| migrate status anterior | — | Database schema is up to date |
| Next Ready | 1.245 ms | 669 ms |
| Login Credentials + sesión JWT | Identidad ficticia confirmada | Identidad ficticia confirmada |
| Cliente Prisma y enlace existente | Una fila sintética | La misma fila sintética |

No se necesitó Webpack ni se interrumpieron builds. Dependencias nativas sharp
y motor Prisma Linux se ejecutaron correctamente. Avisos no bloqueantes:
configuración Prisma en package.json deprecada y convención middleware de Next
deprecada. No se actualizaron paquetes.

En ambos servidores se obtuvieron respuestas JSON autenticadas con estructura
validada de `/api/dashboard` (KPIs), `/api/pedidos?limit=1` (pedidos, pagination,
stats), `/api/lotes` (arreglo), `/api/stock-producto` (arreglo),
`/api/voz-cliente/resumen` (KPIs y dimensiones) y
`/api/voz-cliente/configuracion` (configuración versionada). Lotes y stock estaban
vacíos: se verificó ejecución de consultas, no cálculos sobre actividad masiva.
No hubo inspección visual ni escrituras de negocio.

## QR productivo

Con `NODE_ENV=production` y `VOZ_LOCAL_QR=false`, se generó el código sintético
`https://app.santacatalina.online/opinion/e/LINUX6423-SINTETICO` sin acceder a esa
URL. PNG 1200×1200 decodificó exactamente; SVG rasterizado mediante sharp a PNG
1200×1200 también decodificó exactamente mediante jsqr. Se rechazaron bases
`http://127.0.0.1` y `http://192.168.1.10`. No se crearon enlaces para clientes.

## Reproducción y evidencia

Los scripts versionados `scripts/verificar_voz_stage6423_linux.cjs` y
`scripts/verificar_voz_stage6423_qr.ts` reproducen login/lecturas y QR. El primero
rechaza destinos distintos de la base sintética autorizada; conserva sus
fixtures para reejecución. Su salida sólo contiene estados, estructuras y
resultados, sin datos individuales. Se ejecutó desde cada directorio Linux:

```sh
npm ci --no-audit --no-fund
npx prisma generate
npm run build
npx prisma migrate status
# DATABASE_URL local sintética y workers false, como se documenta arriba:
node scripts/start-erp.cjs -H 127.0.0.1 -p 3183
node check.cjs
# Sólo candidata:
NODE_ENV=production VOZ_LOCAL_QR=false npx tsx scripts/verificar_voz_stage6423_qr.ts
```

`check.cjs` es la copia del verificador CJS en cada directorio. Se mantuvieron
logs en `/work/candidate-build.log`, `/work/previous-build.log`,
`/work/previous-install.log`, `/work/candidate-start.log` y
`/work/previous-start.log`. El log inicial de instalación candidata se conserva
en la caché npm. Los tiempos provienen de npm y `time` de bash.

El contenedor se detuvo al terminar, conservando sus volúmenes para evitar
descargas repetidas. PostgreSQL no se reinició ni detuvo. Para inspeccionar los
logs: `docker start voz6423-linux` y `docker exec voz6423-linux cat
/work/candidate-build.log`; al finalizar `docker stop voz6423-linux`.

## Límites respecto de Railway

Se reprodujeron Linux, arquitectura y Node; no se inspeccionó la imagen real de
Railway, su sistema de build, límites CPU/RAM, proxy HTTPS, variables, red o
almacenamiento efímero. La prueba no certifica esas diferencias ni las cookies
entre dominios reales. La recuperación sobre esquema aditivo funciona en el
entorno local con ambas instalaciones limpias, sin modificar el arranque
productivo. No se avanza a 6.4.2.4.
