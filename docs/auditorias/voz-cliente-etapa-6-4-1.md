# Voz del cliente — etapa 6.4.1

## Resumen ejecutivo

Preparación técnica de una candidata a producción, sin despliegue, migraciones productivas, cambios de Railway, fusión con `main`, comunicaciones reales ni acceso a fuentes productivas. Rama `codex/voz-cliente-etapa-6-4`. Commit auditado: `58058c7` (`fix(voz-cliente): corregir escalado de QR SVG local`).

## Estado de requisitos

| Área | Estado | Evidencia / limitación |
|---|---|---|
| UX-014 QR SVG | APROBADO | `enlaces-generales.test.ts`: SVG rasterizado a 1200×1312 y decodificación exacta; banner fuera del área QR. |
| Prisma validate | APROBADO | `npx prisma validate`. |
| Prisma generate | BLOQUEANTE | `EPERM` al reemplazar `node_modules/.prisma/client/query_engine-windows.dll.node`, incluso con acceso elevado. |
| TypeScript | APROBADO | `npx tsc --noEmit --pretty false`, sin errores. |
| ESLint dirigido | APROBADO | APIs y servicios de Voz del cliente, scripts de verificación y QR. |
| Pruebas de Voz del cliente | APROBADO | 63/63 con `npx tsx --test "lib/voz-cliente/*.test.ts"`. |
| Suite general | APROBADO CON OBSERVACIONES | 688/689. Falla preexistente en `lib/reportes/capacidad-productiva.test.ts` sobre Nota libre; no pertenece a Voz del cliente y no se modificó. |
| Integridad PostgreSQL | APROBADO | 9 diagnósticos en cero: duplicados, huérfanos, vínculos, estados, ciclos, consumo y eventos. |
| Servicios externos | APROBADO | Simulación parcial/total: opiniones históricas continúan consultables y nuevas capturas ambiguas se bloquean. |
| Matriz HTTP completa | NO EJECUTADO | El script existente exige `voz_stage4_baseline`; la base autorizada actual es `voz_stage63_local`. |
| Build final | NO EJECUTADO | Pendiente porque `prisma generate` está bloqueado por el motor Windows. |

## Inventario de migraciones

Desde el punto común con `main` (`0a3463274696d0066f630b7b9371ee4da7a24f5a`) la candidata incorpora sólo `20261210200000_voz_enlaces_generales`, que agrega las columnas de enlaces generales definidas en el schema. No contiene `DROP TABLE`, `DROP COLUMN`, `DELETE`, cambios destructivos de tipos ni actualizaciones masivas. Sus restricciones e índices son compatibles con el modelo de enlaces y no modifican permisos existentes.

Las migraciones de Voz del cliente anteriores permanecen en el historial común: fundamentos, formulario público, panel/casos, mejora continua, consolidación, medición disponible e invitaciones. Se revisaron sus índices, claves foráneas y operaciones `UPDATE`; no se modificó ninguna migración histórica.

## Ensayo de migraciones

Se creó la base sintética aislada `voz_stage641_migraciones` en el contenedor local y se ejecutó `npx prisma migrate deploy`. El historial completo se detuvo en `20260728190000_trazabilidad_prestamos` porque la base vacía aún no contiene `prestamos_empleados`; PostgreSQL abortó la transacción. Esto reproduce el antecedente documentado y demuestra que no es válido presentar una base vacía como instalación nueva sin un esquema previo compatible. No se usó `migrate resolve`, `db push` ni `migrate reset`, y no se modificaron migraciones históricas.

## Seguridad, concurrencia e integridad

Las pruebas unitarias vigentes cubren permisos actuales, tokens inválidos/revocados, consumo único, límites públicos, idempotencia y carreras de invitaciones/consolidación. La ejecución completa de carreras HTTP pendientes queda pendiente de una base representativa compatible y de la matriz de `stage4_baseline`; no se considera aprobada por la suite unitaria.

## Variables de entorno

| Variable | Uso | Obligatoria | Producción |
|---|---|---:|---|
| `DATABASE_URL` | PostgreSQL del ERP | Sí | Configurar sólo en Railway, sin publicar el valor. |
| `NEXTAUTH_URL` | Origen de sesión | Sí | Origen HTTPS canónico. |
| `NEXTAUTH_SECRET` | Firma de sesión | Sí | Secreto externo, nunca en Git. |
| `VOZ_URL_PUBLICA` | Origen canónico de enlaces | Sí para QR/enlaces | HTTPS público; no usar localhost. |
| `VOZ_LOCAL_QR` | Material QR de prueba | No | Debe permanecer deshabilitada. |
| `VOZ_RECURRENCIAS_AUTO` | Detector automático | No | Mantener deshabilitado hasta autorización. |
| Configuración de invitaciones/WhatsApp | Reglas y contacto manual | No | No enviar comunicaciones durante esta etapa. |

## Riesgos y pendientes obligatorios

1. Resolver el bloqueo local de `prisma generate` antes del build candidato.
2. Obtener el historial real de migraciones productivas y ensayar sobre una restauración aislada en la etapa 6.4.2.
3. Completar la matriz HTTP y carreras pendientes sobre una base local representativa.
4. Mantener sin corregir la falla histórica de Nota libre salvo autorización específica.
5. No desplegar, fusionar con `main`, modificar Railway ni crear invitaciones reales.

## Plan preliminar 6.4.2 (no ejecutado)

Solicitar un `pg_dump` consistente, restaurarlo en una instancia aislada, consultar `prisma migrate status` y la tabla `_prisma_migrations`, ejecutar el despliegue sobre la copia, verificar conservación de datos e índices y documentar reversión. No se descargaron ni copiaron datos productivos en 6.4.1.
## Cierre 6.4.1.1

### Cambios aplicados

- `pngjs` pasó de `devDependencies` a `dependencies`; `package-lock.json` quedó sincronizado. `jsqr` permanece sólo en desarrollo/pruebas.
- El detector automático de recurrencias ahora requiere activación explícita mediante `VOZ_RECURRENCIAS_AUTO=true`. La ausencia de la variable y cualquier valor distinto mantienen el detector apagado. La ejecución manual no cambia.
- `autorizarVozAlguno` acepta dependencias sólo para aislar el mecanismo real en pruebas. La prueba ya no fabrica el 503 ni captura la excepción por fuera: ejecuta el wrapper, conserva el 503 ante fallo de consulta, no usa permisos antiguos y no realiza escrituras.

### Validaciones nuevas

| Comando / escenario | Resultado |
|---|---|
| `npx prisma generate` | APROBADO; cliente Prisma 6.19.2 generado. |
| Pruebas dirigidas API/QR | APROBADO: 6/6. |
| TypeScript | APROBADO. |
| ESLint dirigido | APROBADO. |
| `npm run build -- --webpack` | APROBADO; compilación Webpack y 236 páginas estáticas. |
| Matriz HTTP en `voz_stage4_baseline` | APROBADO: sesiones, empleado inactivo, permisos, ADMIN, gestor, historial y formatos. |
| Procesos locales | APROBADO; el servidor 3161 se detuvo tras la matriz y no quedó Next.js ejecutándose. |

Las consultas HTTP se ejecutaron sólo contra PostgreSQL aislado `voz_stage4_baseline`, con `VOZ_RECURRENCIAS_AUTO=false`; no se accedió a Sheets, PDV, CRM ni Railway. La simulación de servicios externos y los diagnósticos de integridad de la etapa anterior permanecen vigentes. No se realizaron migraciones productivas ni se dejó ningún proceso en segundo plano.

### Limitaciones pendientes

No se repitieron pruebas masivas ni se ejecutó la suite general porque estos cambios no modifican módulos ajenos. La suite general de la etapa anterior conserva la única falla histórica de Nota libre de capacidad productiva. La restauración de un backup real, el historial productivo de `_prisma_migrations` y el ensayo contra una copia de producción corresponden exclusivamente a la etapa 6.4.2.
