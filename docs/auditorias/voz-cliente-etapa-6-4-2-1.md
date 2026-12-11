# Voz del cliente — Etapa 6.4.2.1

Fecha: 2026-12-11  
Rama: `codex/voz-cliente-etapa-6-4`  
SHA productivo confirmado: `0a3463274696d0066f630b7b9371ee4da7a24f5a` (`fix(voz-cliente): corregir recurrencias y medición N/D`).

## Versión y copia aislada

El servicio informado es `app.santacatalina.online`, Node.js `22.23.5`, EU West, una réplica y Deployment successful. Se preparó el SHA productivo en el worktree independiente `C:\Users\sandw\.codex\worktrees\voz-cliente-prod-0a346`, sin sobrescribir la candidata ni tocar `main`.

No se repitieron el backup ni la restauración principal. Se reutilizó el backup cifrado de 6.4.2 (`voz-produccion-20261211-174206.dump.aes256gcm`, SHA-256 `A2259A709776A7E29ECEE9D53BB774BD8FB8098AEC900A508C68F01ADB246A98`) y la copia autorizada `voz_stage642_restore` en PostgreSQL aislado. La migración `20261210200000_voz_enlaces_generales` sólo se aplicó allí.

## Reversión de aplicación

`prisma generate` del SHA productivo pasó correctamente. `next build --webpack` inició pero no concluyó dentro de la ventana de validación y fue detenido; no es un build aprobado.

El arranque de `scripts/start-erp.cjs` contra `voz_stage642_restore`, con Mercado Pago, Sheets, Excel, recurrencias y QR local deshabilitados, terminó con un error del Schema Engine de Prisma. El proceso finalizó y no quedaron servidores ejecutándose. El rollback de aplicación queda **PARCIAL/BLOQUEADO** hasta demostrar compatibilidad del cliente Prisma y migraciones del artefacto anterior con el esquema posterior. No se revirtió la migración aditiva.

## Conservación de datos

Conteos agregados tras la restauración: empleados 55/55, roles 8/8, ubicaciones 4/4, pedidos 26.758/26.758, fichadas 7.078/7.078, registros de error 8/8, opiniones Voz 1/1, invitaciones 0/0 y auditorías Voz 5/5 (producción/copia). Los nueve diagnósticos de integridad de Voz quedaron en cero.

Se observaron tres movimientos de Caja más en producción al consultar posteriormente. La comprobación temporal mostró que fueron escrituras posteriores al instante del snapshot; no corresponden a pérdida durante la restauración. No se publican datos individuales.

## Configuración y trabajadores

En la copia restaurada había formularios libre y vinculado habilitados, cero enlaces generales activos y una versión publicada. Es sólo una fotografía de la copia; no autoriza activación productiva. La simulación mantuvo en `false` `MP_REPORTES_AUTO`, `SHEETS_CAJA_AUTO`, `SHEETS_STOCK_AUTO`, `PEDIDOS_ONLINE_EXCEL_AUTO`, `VOZ_RECURRENCIAS_AUTO` y `VOZ_LOCAL_QR`. No se modificaron variables productivas.

## Regresión y seguridad

El arranque de la candidata, `/login`, `/api/auth/session` y los nueve diagnósticos ya estaban aprobados en la copia (6.4.2). Las operaciones completas de Producción, Stock, Préstamos, Pedidos, Asistencia, Caja, Reportes, Diario y Voz, las carreras restantes, la matriz HTTP restante y la indisponibilidad simulada de externos **NO SE EJECUTARON** en esta etapa; no se declaran aprobadas.

## Compatibilidad Linux

Se descargó `node:22.23.5-bookworm-slim` y se inició un ensayo con el lockfile. `npm ci` no terminó dentro de la ventana disponible, por lo que no existe evidencia válida de build, arranque o QR Linux. Estado: **PARCIAL/BLOQUEADO**.

## Recuperación y runbook (no ejecutado)

La clave `.key.dpapi` sólo puede descifrarse con el perfil de Windows que la creó. Antes de producción debe existir una copia de recuperación en un gestor corporativo de secretos; no se debe exportar en texto plano. Para recuperar: verificar SHA-256, descifrar en memoria, restaurar a una base nueva, comprobar `pg_restore`, conteos e integridad y mantener integraciones apagadas. El backup cifrado se conserva al menos 30 días y hasta la puesta en producción satisfactoria; la copia restaurada se elimina mediante el procedimiento controlado al concluir.

Runbook futuro: confirmar SHA desplegado y candidato; backup y hash inmediatamente antes; conservar variables actuales y agregar sólo las revisadas; mantener `VOZ_RECURRENCIAS_AUTO=false` y `VOZ_LOCAL_QR=false`; desplegar y esperar `prisma migrate deploy`; comprobar login, endpoints e integridad; GO sólo si migración, arranque e integridad pasan. Ante una migración fallida, detener el arranque, conservar logs y backup, restaurar una copia aislada para análisis y no usar `db push`, `migrate reset`, `migrate resolve` ni editar migraciones históricas. La reversión de aplicación sólo procede tras demostrar compatibilidad del esquema.

## Resultado

La etapa queda **PARCIAL**: backup/restauración y candidato documentados, pero rollback del SHA productivo y compatibilidad Linux bloqueados. No se desplegó, no se fusionó con `main`, no se modificó producción y no se avanza a 6.4.3.
