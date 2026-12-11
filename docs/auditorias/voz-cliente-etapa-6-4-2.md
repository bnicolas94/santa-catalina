# Voz del cliente — etapa 6.4.2

## Resumen

Simulación productiva autorizada sobre una restauración aislada. No se ejecutaron migraciones productivas, no se modificaron variables de Railway, no se fusionó `main`, no se desplegó y no se accedió a Sheets, PDV o CRM para operar datos.

- Rama: `codex/voz-cliente-etapa-6-4`
- Commit candidato: `42f47e2`
- PostgreSQL productivo observado: 17.11
- Tamaño productivo observado: 167 MB
- Base restaurada: `voz_stage642_restore`

## Respaldo

El respaldo se generó con `pg_dump` en formato custom mediante el cliente Docker `postgres:17-alpine`, cifrando el flujo directamente con AES-256-GCM. No se creó un dump sin cifrar.

- Destino: `C:\Backups\SantaCatalina\VozCliente\`
- Archivo: `voz-produccion-20261211-174206.dump.aes256gcm`
- Tamaño: 20.886.276 bytes
- SHA-256: `A2259A709776A7E29ECEE9D53BB774BD8FB8098AEC900A508C68F01ADB246A98`
- Clave: `voz-produccion-20261211-174206.dump.aes256gcm.key.dpapi`, protegida con DPAPI del usuario actual
- Acceso: ACL restringida al usuario actual; fuera del repositorio
- Restauración: verificada correctamente; el archivo no se considera válido sólo por existir

El primer artefacto de 21 bytes fue inválido, se eliminó y no se utilizó. Sólo se conservó el archivo cifrado de tamaño validado.

## Metadatos productivos de solo lectura

La consulta se realizó sin imprimir la URL ni credenciales. La base es `railway`, con 58 migraciones finalizadas. El historial contiene dos registros revertidos de `20260815173000_crm_initial`; no se consideran migraciones Voz pendientes. Las tablas Voz existentes fueron verificadas, junto con 71 índices y restricciones relevantes.

La identificación del commit desplegado en Railway no pudo obtenerse porque Railway CLI/API no está disponible en este entorno. No se asumió que `main` coincide con producción. Debe obtenerse en la próxima consulta autorizada desde Railway.

## Migraciones

En la copia restaurada, `prisma migrate status` identificó como pendiente únicamente `20261210200000_voz_enlaces_generales`. Se aplicó exclusivamente a `voz_stage642_restore` mediante:

```text
npx prisma migrate deploy
```

Resultado: aplicada correctamente, sin editar migraciones históricas. Después, `scripts/start-erp.cjs` informó “No pending migrations to apply”. La diferencia entre los dos registros revertidos de CRM y el historial local raíz quedó documentada; no se utilizó `migrate resolve`, `db push` ni `migrate reset`.

## Conservación de datos

Comparación agregada antes/después de la migración:

| Tabla / indicador | Producción observada | Restauración |
|---|---:|---:|
| Empleados | 55 | 55 |
| Roles | 8 | 8 |
| Permisos individuales | 1 | 1 |
| Ubicaciones | 4 | 4 |
| Pedidos | 26.758 | 26.758 |
| Fichadas | 7.078 | 7.078 |
| Registros de error | 8 | 8 |
| Opiniones Voz | 1 | 1 |
| Invitaciones Voz | 0 | 0 |
| Auditoría Voz | 5 | 5 |
| Migraciones finalizadas | 58 | 59 |

`movimientos_caja` mostró 26.250 filas en la copia frente a 26.253 en la consulta posterior sobre producción. La diferencia corresponde a tres movimientos creados después del snapshot; no se observó pérdida dentro del snapshot restaurado. Los nueve diagnósticos de integridad quedaron en cero.

## Arranque aislado

Se ensayó el procedimiento exacto de `scripts/start-erp.cjs` con `DATABASE_URL` apuntando a `voz_stage642_restore`. Se deshabilitaron `MP_REPORTES_AUTO`, `SHEETS_CAJA_AUTO`, `SHEETS_STOCK_AUTO`, `PEDIDOS_ONLINE_EXCEL_AUTO`, `VOZ_RECURRENCIAS_AUTO` y comunicaciones externas. Next.js inició en el puerto local 3162; `/login` y `/api/auth/session` respondieron HTTP 200. El servidor fue detenido y no quedaron procesos Node ni puertos de prueba escuchando.

## Reversión y compatibilidad

La restauración de base se verificó de extremo a extremo y es recuperable en otra base aislada. No se ejecutó un rollback de código sobre el esquema posterior porque no existe un artefacto anterior validado independiente en este entorno; no se presenta un rollback de código como equivalente a restaurar la base. La migración candidata es aditiva y la versión anterior no fue arrancada sobre la copia sin una autorización específica.

## Validaciones

| Requisito | Estado | Evidencia |
|---|---|---|
| Backup cifrado y SHA-256 | APROBADO | Archivo AES-256-GCM, hash verificado dos veces. |
| Restauración efectiva | APROBADO | `pg_restore` exitoso y conteos agregados conservados. |
| Migración candidata aislada | APROBADO | `20261210200000_voz_enlaces_generales` aplicada en la copia. |
| Arranque real | APROBADO | `scripts/start-erp.cjs`, Next.js HTTP 200. |
| Integraciones deshabilitadas | APROBADO | Variables locales explícitas en `false`; detector automático apagado. |
| Integridad Voz | APROBADO | 9 diagnósticos en cero. |
| Commit productivo en Railway | NO EJECUTADO | Sin Railway CLI/API disponible. |
| Compatibilidad Linux/Railway | PARCIAL | Cliente PostgreSQL Docker Linux utilizado; build Linux completo no ejecutado. |
| Pruebas funcionales completas del ERP | PARCIAL | Arranque y endpoints básicos; no se ejecutaron escrituras operativas ni comunicaciones. |
| Seguridad/concurrencia pendientes | PARCIAL | Se conserva evidencia previa; no se contaminó la restauración productiva. |
| Reversión de aplicación | NO EJECUTADO | Requiere artefacto anterior independiente. |

## Plan de despliegue futuro 6.4.3 (no ejecutado)

1. Confirmar commit desplegado y estado de `_prisma_migrations` en Railway.
2. Crear backup cifrado y verificar SHA-256/restauración antes de la ventana.
3. Confirmar variables, con `VOZ_LOCAL_QR=false`, `VOZ_RECURRENCIAS_AUTO=false` y comunicaciones apagadas.
4. Desplegar la candidata y esperar `prisma migrate deploy` exitoso.
5. Verificar arranque, login, endpoints básicos e integridad.
6. Mantener formularios públicos y detector deshabilitados hasta habilitación comercial explícita.
7. Interrumpir ante cualquier migración fallida, pérdida de datos, error de integridad o worker externo activo.

## Riesgos y pendientes

- Obtener el commit real desplegado en Railway.
- Ejecutar compatibilidad Linux completa en una imagen equivalente a Railway.
- Completar carreras y operaciones históricas con fixtures separados.
- Mantener el backup cifrado por al menos 30 días y hasta finalizar la puesta en producción satisfactoriamente.
- No avanzar a 6.4.3 sin autorización expresa.
