# Etapa 6.4.3.1 — Preflight productivo

Fecha: 2026-12-11. Rama `codex/voz-cliente-etapa-6-4`.

## Resultado y límite de autorización

Preflight preparado. Las comprobaciones residuales pasaron sobre datos
sintéticos. **No se ejecutó ninguna modificación productiva**, respaldo nuevo,
consulta nueva a PostgreSQL productivo, migración productiva, cambio de Railway,
fusión ni despliegue. La siguiente ventana y la etapa 6.4.3.2 requieren
autorización expresa; las acciones futuras de este runbook no están ejecutadas.

## Comprobaciones residuales ejecutadas

Se reutilizaron Node 22.23.5, build aprobado y contenedor `voz6423-linux`, con
`voz_stage6423_linux` en el PostgreSQL existente. Los proveedores se interceptaron
con el preload de pruebas de 6.4.2.5; todos los trabajadores permanecieron false.
El driver `scripts/verificar_voz_stage6431_residuales.ts` comprueba host, puerto
y base y utiliza un cliente público **sin Cookie, Authorization ni cookie jar**.
Las credenciales administrativas sólo se usan para búsqueda y emisión.

| Escenario | Resultado observado |
|---|---|
| Pedido nuevo válido y selección firmada | Búsqueda HTTP 200; cero snapshots y ninguna invitación previa |
| Emisión con fuente parcialmente caída | 503; snapshots 0 → 0; cero invitaciones nuevas |
| Emisión con fuente totalmente caída | 503; snapshots 0 → 0; cero invitaciones nuevas |
| Recuperación de fuente y emisión | 201; invitación sintética disponible para el cliente anónimo |
| Invitación: contexto y recepción anónimos | 200/200; una opinión persistida y respondidaAt confirmado |
| Reintento de la misma respuesta | 200 idempotente; un único consumo |
| Nuevo envío de la invitación consumida | 409; sigue existiendo una sola opinión |
| Formulario libre anónimo | Contexto 200, recepción 200 y una opinión persistida |
| Enlace general anónimo | Contexto 200, recepción 200 y una opinión persistida |
| Integridad posterior | Los nueve indicadores en cero |

Comandos ejecutados en `/work/candidate`, con conexión sintética y secreto
ficticio del servidor:

```sh
npx tsx scripts/verificar_voz_stage6431_residuales.ts
npx tsx scripts/verificar_voz_stage625_integridad.ts
```

[Salida estructurada sanitizada](evidencias/voz-cliente-6-4-3-1/residuales.jsonl).
No contiene tokens ni datos personales. El servidor de pruebas se detuvo al
terminar; PostgreSQL permaneció operativo. No se repitieron carga, reversión,
suite general ni compilaciones ya aprobadas; no cambió código funcional del ERP.

## Versiones y contenido

- `main` remoto consultado mediante `git ls-remote`:
  `0a3463274696d0066f630b7b9371ee4da7a24f5a`.
- Candidata funcional y base de este preflight:
  `ba62321a2e5f1cb637fe41abd52725f2c7e1cea6`.
- **El gerente confirmó en este chat** que Railway continúa desplegado en el
  SHA anterior de main. No se dedujo del nombre de rama ni se modificó Railway.
- El commit de esta entrega agrega comprobaciones manuales y documentación;
  antes de autorizar el merge debe fijarse su SHA completo con `git rev-parse HEAD`.
  No autorizar un SHA distinto del auditado sin revisar su diferencia.

La diferencia candidata/main previa a este preflight comprende 111 archivos:
invitaciones, enlaces/QR, gestión/estadísticas, controles de seguridad y
concurrencia de Voz, estilos públicos, dependencias QR, documentación, pruebas y
verificadores explícitos. Una sola migración aditiva agrega cinco columnas a
voz_enlaces_generales. No hay cambios a CRM ni a los servicios compartidos de
Sheets Caja o Pedidos Online Excel. Los cambios del detector afectan únicamente
su activación explícita. Ver el diff completo antes de la futura fusión:

```powershell
git ls-remote origin refs/heads/main refs/heads/codex/voz-cliente-etapa-6-4
git diff --stat origin/main..HEAD
git diff --name-status origin/main..HEAD -- prisma/migrations
git status --short
```

Al comenzar no había modificaciones **versionadas** pendientes. Sí existen
archivos locales no rastreados anteriores (`ComplementosSantaCatalina/`,
`tmp/`, logs y archivos tar de fuentes). Se conservaron sin añadirlos. No se
puede afirmar que todo el directorio local esté vacío de material auxiliar;
para desplegar se utilizará exclusivamente el commit remoto de Git, nunca un
upload del directorio local ni `git add .`.

La revisión dirigida de archivos versionados encontró sólo `.env.example` como
plantillas, no `.env`/`.env.local`, dumps, claves privadas, archivos DPAPI ni
respaldos. Los scripts y evidencias sintéticos están incluidos deliberadamente,
no por accidente. La búsqueda de claves privadas y URLs con contraseñas no
locales en los archivos cambiados no produjo coincidencias. No sustituye un
escáner integral, que está fuera del alcance de este preflight.

## Comprobación productiva de migraciones preparada (NO ejecutada)

El inventario Git contiene exclusivamente
`20261210200000_voz_enlaces_generales` como migración adicional. La restauración
anterior confirmó que era la única pendiente entonces; eso **no confirma el
historial productivo actual**.

Con autorización de metadatos en la ventana, ejecutar desde la candidata:

```powershell
node scripts/voz_preflight_migraciones.mjs --env-file .env --authorize-readonly
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: revisar historial y diferencias' }
```

El script abre `BEGIN READ ONLY`, limita cada consulta a diez segundos, consulta
historial, tamaño y columnas, compara los checksums (admite finales de línea
Windows/Linux) y termina con ROLLBACK. No invoca migrate deploy/resolve/reset.
Exige exactamente esa única pendiente, cero fallidas no revertidas, cero
migraciones modificadas y ausencia de las cinco columnas nuevas antes del
despliegue. Los dos registros históricos CRM revertidos se informan aparte.
Un resultado distinto requiere revisión y NO-GO; no se arregla el historial
mediante SQL ni se editan migraciones históricas para hacerlo pasar.

## Respaldo final y recuperación independiente de DPAPI

Destino autorizado: `C:\Backups\SantaCatalina\VozCliente\`, fuera de Git.
Comprobado en este preflight: **223.993.925.632 bytes libres** (208,6 GiB), ACL
únicamente `ELIANA\sandw:(OI)(CI)(F)`. El archivo anterior continúa en
20.886.276 bytes y su SHA-256 coincide con
`A2259A709776A7E29ECEE9D53BB774BD8FB8098AEC900A508C68F01ADB246A98`.
Su cabecera SC6421GCM coincide con el formato cifrado validado. No se regeneró
ni restauró ese respaldo.

`scripts/voz_backup_cifrado.mjs` prepara el mismo flujo pg_dump custom →
AES-256-GCM (cabecera SC6421GCM, nonce de 12 bytes y tag de 16 bytes). Nunca
escribe un dump claro. Para el nuevo respaldo envuelve la clave AES con
RSA-OAEP-SHA256; la clave privada portable se almacena como PKCS#8 **cifrado**
con contraseña. No depende de DPAPI ni del perfil de Windows. La prueba
`node scripts/voz_backup_cifrado.mjs self-test` recuperó un payload sintético
desde la clave privada cifrada en memoria: cero archivos y cero conexiones a DB.

**Pendiente antes de la ventana:** el gerente debe designar custodio, ubicación
externa al equipo y canal separado para una contraseña aleatoria fuerte (mínimo
20 caracteres, preferiblemente generada por el gestor de contraseñas). No se
crearon las claves reales de recuperación durante este preflight. Perder equipo
y contraseña/copias externas hace irrecuperable el respaldo. La clave DPAPI del
respaldo anterior sigue dependiendo del perfil; este mecanismo no la convierte
automáticamente ni reemplaza sus archivos.

### Preparación de claves, sólo con autorización previa

1. Revalidar la ACL, y que el destino exista fuera del repositorio.
2. Ejecutar la siguiente entrada protegida en PowerShell 7; nunca pegar la
   contraseña en comandos, chat o archivos de texto:

```powershell
$secret = Read-Host 'Contraseña aleatoria de recuperación' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
    $env:VOZ_BACKUP_RECOVERY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    node scripts/voz_backup_cifrado.mjs init-recovery --authorize-key-creation
    if ($LASTEXITCODE -ne 0) { throw 'No se crearon claves válidas' }
} finally {
    Remove-Item Env:\VOZ_BACKUP_RECOVERY_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
}
```

3. Copiar `recovery-private.encrypted.pem` a una custodia externa aprobada;
   mantener la contraseña en un canal diferente, recuperable sin el equipo.
   Comparar SHA-256 de ambas copias. No publicar ninguno de esos archivos en Git.
   `recovery-public.pem` debe permanecer disponible para envolver el backup.
4. Conservar además ciphertext, `.key.rsa.json` y `.sha256` fuera del equipo.
   La clave privada sola no sustituye esos archivos. Verificar recuperación con
   la copia externa, no sólo con la del disco C:.

### Comando exacto de respaldo futuro (NO ejecutar en preflight)

Reconfirmar host y base contra los metadatos aprobados. El endpoint observado
anteriormente era switchyard.proxy.rlwy.net:23702, base railway; si cambia, detenerse
y verificar el destino antes de adaptar el comando. El archivo `.env` se usa
explícitamente y no se imprime.

```powershell
Get-PSDrive C | Select-Object Free
icacls 'C:\Backups\SantaCatalina\VozCliente'
node scripts/voz_backup_cifrado.mjs backup --env-file .env --expected-host switchyard.proxy.rlwy.net --expected-port 23702 --expected-database railway --authorize-backup --permissions-verified --offline-recovery-verified
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: respaldo incompleto' }
```

Antes de afirmar esos flags se debe comprobar la custodia real. Reservar al
menos el mayor entre 2 GiB y cinco veces el tamaño actual informado por el
checker, incluyendo restauración y WAL. El backup genera ciphertext,
`.key.rsa.json` y `.sha256`, muestra sólo nombre, tamaño y hash; `.partial` nunca
se considera válido. Los permisos heredan la ACL del directorio. No usa el
exportador JSON `npm run db:backup`, porque no es el dump cifrado completo de
esta operación.

### Verificación y ensayo de recuperación futuros

Tomar el nombre exacto devuelto por backup en `$backupFile`. Comparar:

```powershell
Get-FileHash -LiteralPath $backupFile -Algorithm SHA256
Get-Content -LiteralPath ($backupFile + '.sha256')
```

Volver a solicitar la contraseña mediante el bloque protegido anterior, y usar
la clave privada **de la custodia externa** en `$privateKeyFile`. Dentro del try:

```powershell
node scripts/voz_backup_cifrado.mjs verify --file $backupFile --private-key $privateKeyFile
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: hash, contraseña, clave o autenticación GCM incorrectos' }
```

El verify calcula SHA-256, desenvuelve la clave y autentica el archivo completo
sin emitir datos claros. La comprobación del respaldo nuevo sobre PostgreSQL
queda pendiente hasta que exista ese archivo en la ventana autorizada. No basta
con el self-test criptográfico ni con un hash para aprobar su restauración real.

Si se autoriza una **nueva base local vacía** llamada `voz_stage6432_restore`,
crear y restaurar (también dentro de la entrada protegida de contraseña):

```powershell
docker exec codex-voz-stage621-pg createdb -U postgres voz_stage6432_restore
if ($LASTEXITCODE -ne 0) { throw 'La base debe ser nueva; no reutilizar una base ocupada' }
node scripts/voz_backup_cifrado.mjs restore-local --file $backupFile --private-key $privateKeyFile --database voz_stage6432_restore --authorize-local-restore
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: restauración local no verificada' }
```

El helper sólo permite ese nombre y ese contenedor local, exige cero tablas y
autentica GCM antes de transmitir el dump. No borra ni sobrescribe bases. La
creación/restauración **no se ejecutaron aquí**. Verificar luego conteos y
contenido agregado contra el mismo snapshot, integridad y salida pg_restore;
mantener integraciones apagadas antes de iniciar una aplicación sobre la copia.
Conservar el respaldo cifrado al menos 30 días y hasta completar la puesta en
producción satisfactoria. Eliminar copias locales sólo mediante autorización
separada y conservar las evidencias agregadas.

## Matriz definitiva de variables a revisar, no a modificar ahora

| Variable o configuración | Valor/acción futura | Comportamiento comprobado |
|---|---|---|
| VOZ_URL_PUBLICA | `https://app.santacatalina.online` | Origen canónico HTTPS de enlaces y QR; sin subruta |
| VOZ_LOCAL_QR | `false` | Modo local prohibido además en production |
| VOZ_RECURRENCIAS_AUTO | `false` | Worker e instrumentation sólo arrancan con true explícito |
| VOZ_WHATSAPP_MANUAL | `false` | Bloquea devolución de teléfono manual; true exige además ADMIN y autorización de contacto. No envía mensajes |
| DATABASE_URL | Conservar conexión productiva, verificar destino sin exponerla | No sustituir por la base sintética |
| NEXTAUTH_URL | Conservar origen productivo canónico | Mantener cookies y sesión actuales |
| NEXTAUTH_SECRET | Conservar secreto existente | No rotarlo durante este despliegue |
| VOZ_PEDIDOS_SECRET, si existe | Conservar | Firma de selección; fallback en NEXTAUTH_SECRET |
| NODE_ENV | production | Restricciones de origen y cookies productivas |
| Runtime Node | Confirmar 22.23.5 | Linux ensayado con esa versión; no inventar otra variable de pinning |
| MP_REPORTES_AUTO y credenciales MP | Conservar estado actual | No copiar el false del laboratorio |
| SHEETS_CAJA_AUTO y configuración de hojas/cajas | Conservar estado actual | Integración existente independiente de Voz |
| SHEETS_STOCK_AUTO y configuración de stock | Conservar estado actual | No interrumpir automatización existente |
| PEDIDOS_ONLINE_EXCEL_AUTO y destino/configuración | Conservar estado actual | No cambiar libro, hojas ni activación |
| CRON_SECRET y otras credenciales existentes | Conservar | No publicar valores ni rotarlos en esta ventana |
| NODE_OPTIONS del laboratorio | **No trasladar** | No habilitar preload ni simulaciones en Railway |

Los valores efectivos de Railway deben verificarse visualmente en la futura
ventana. No se consultaron ni modificaron sus variables aquí. Los formularios
libre/vinculado son configuración en PostgreSQL, no equivalen a los flags de QR
o worker.

## Apagado temporal de formularios, pendiente de autorización

1. El gerente autoriza expresamente esta operación antes de la fusión.
2. ADMIN ingresa al ERP vigente → Voz del cliente → Configuración. Recarga y
   registra la versión y valores actuales mediante un registro interno protegido.
3. Desmarca sólo **Formulario libre habilitado** y **Formulario vinculado
   habilitado**. No toca sucursales, plazos, umbrales ni otros campos.
4. Pulsa **Guardar configuración**. Si hay conflicto, recarga y revisa; no
   reintenta un JSON antiguo ni usa CONFIG_INICIAL para sobrescribirlo.
5. Vuelve a cargar. En GET `/api/voz-cliente/configuracion`, con sesión ADMIN,
   verifica ambos campos false, versión aumentada y auditoría. Compara el resto
   de `valor` con el registro anterior: debe permanecer igual.
6. Desde cliente anónimo, POST `/api/voz-cliente/publico/contexto` con
   `{"tipo":"libre"}` debe dar 503. Para vinculado, usar un token sintáctico de
   64 ceros sólo como comprobación del apagado global (no es una invitación de
   cliente); también debe dar 503 porque el flag se comprueba antes de buscarlo.
   No enviar opiniones ficticias a producción. Esas solicitudes sólo verifican
   contexto y pasan por el límite público normal.
7. Registrar actor, fecha y resultado antes de seguir. Si no se confirma el
   apagado, **NO-GO**. Durante este preflight no se realizó esa operación.

## Runbook secuencial de la futura ventana

1. **Autorización y ventana.** Acordar horario, responsable operativo y técnico,
   duración, canal de incidentes y criterio de suspensión. Obtener autorización
   explícita de 6.4.3.2, respaldo, cambio de configuración, merge y despliegue.
2. **Versiones.** Reconfirmar SHA desplegado, main y candidata auditada. Verificar
   que no hay commits nuevos sin revisar. Usar el commit remoto; excluir todos
   los archivos locales no rastreados. Conservar el SHA/artifact anterior.
3. **Formularios.** Ejecutar el apagado anterior y verificarlo. No detener las
   automatizaciones históricas de MP/Sheets/Stock/Excel por copiar flags locales.
4. **Recuperación y respaldo.** Crear/custodiar la clave portable si aún falta,
   comprobar espacio/ACL, generar respaldo actualizado y verificar SHA/GCM y
   restauración efectiva local con autorización. No seguir si falla cualquiera.
5. **Metadatos.** Ejecutar el checker de sólo lectura. Exigir la única migración
   esperada, ningún cambio de checksum ni falla no revertida. Adjuntar salida
   sanitizada. No utilizar migrate deploy como herramienta de diagnóstico.
6. **Variables.** Revisar la matriz y registrar presencia/valor no secreto.
   Confirmar origen HTTPS, tres flags Voz false, runtime y secretos conservados.
7. **Autodeploy.** Antes del merge, confirmar en Railway que el servicio correcto
   sigue GitHub/main, si autodeploy está habilitado y si existe un gate de CI.
   No asumirlo de la etiqueta del despliegue. Un merge/push a main puede iniciar
   inmediatamente build, arranque y migración: requiere autorización conjunta.
8. **Fusión autorizada.** Integrar exclusivamente el SHA auditado en main mediante
   el mecanismo acordado, sin force-push/reset. Registrar SHA del merge. No usar
   `railway up` sobre el directorio local con archivos auxiliares.
9. **Seguimiento.** Verificar que Railway construye ese SHA y Node 22.23.5. El
   comando vigente `npm start` ejecuta `scripts/start-erp.cjs`: primero Prisma
   migrate deploy y sólo después Next. Se espera aplicar únicamente
   `20261210200000_voz_enlaces_generales`. Seguir logs hasta migración y Ready;
   no considerar sólo el build como aceptación. No enviar secretos a Git/chat.
10. **Arranque y login.** Confirmar estado saludable, dominio HTTPS, sesión real
    y permisos. Si no arranca, no saltar el wrapper ni omitir migraciones como
    solución productiva. Revisar fase exacta del fallo.
11. **ERP principal.** Con usuarios autorizados consultar panel, pedidos,
    producción/lotes, stock, Caja/saldos, asistencia y reportes. Validar datos y
    agregados, no sólo HTTP 200. Comparar con referencias tomadas antes de la
    ventana; no realizar movimientos de dinero o stock para una prueba.
12. **Voz administrativo.** Verificar resumen, opiniones, casos, oportunidades,
    invitaciones, QR/configuración y CSV con filtros. No generar invitaciones ni
    opiniones reales/ficticias en producción como fixture. Formularios deben
    seguir false y detector/WhatsApp manual false.
13. **Automatizaciones existentes.** Confirmar estados/checkpoints/errores de MP,
    Sheets Caja, Sheets Stock y Pedidos Online Excel frente al registro previo.
    Esperar su ciclo habitual cuando proceda; no forzar sincronizaciones ni
    duplicar operaciones financieras. Escalar errores nuevos antes de aceptar.
14. **GO/NO-GO.** GO sólo si SHA, migración, arranque, login, lectura funcional,
    integridad y automatizaciones son correctos y el respaldo es recuperable.
    NO-GO por cualquier migración inesperada/fallida, corrupción, discrepancia
    no explicada, filtración de contacto, 500 nuevo, trabajador involuntario o
    falta de recuperación. La falla histórica de Nota libre ya identificada no
    se declara corregida ni se oculta como suite global aprobada.
15. **Cierre.** Registrar resultados, tiempo y decisión del gerente. Mantener
    formularios públicos y detector deshabilitados. La habilitación comercial
    requiere una autorización posterior separada.

## Reversión de aplicación frente a recuperación de datos

- **Falla de aplicación con esquema íntegro:** suspender aceptación y, con
  autorización, volver al artefacto exacto
  `0a3463274696d0066f630b7b9371ee4da7a24f5a`. Su compatibilidad con el esquema
  aditivo se ensayó en Windows y Linux. Conservar columnas y registros nuevos;
  no deshacer la migración aditiva ni restaurar la base por reflejo. Confirmar
  variables conservadas, login y módulos. No revertir nuevos movimientos válidos
  de Caja, stock o pedidos por cambiar código.
- **Migración fallida y ERP sin iniciar:** detener nuevos intentos automáticos
  desde el procedimiento operativo autorizado, conservar logs y consultar
  historial/columnas sólo en lectura. La versión anterior también ejecuta
  migrate deploy y puede negarse a iniciar ante historial fallido. No resolverlo
  con db push/reset, editar migraciones o marcar resolve para ocultar el fallo.
  Investigar en una copia aislada; obtener un plan y nueva autorización antes
  de una reparación o de reiniciar. No omitir migraciones en producción.
- **Pérdida/corrupción de datos demostrada:** aislar escrituras, determinar
  alcance, instante y operaciones válidas posteriores al backup. Preparar
  recuperación a una base nueva y reconciliación; recuperar producción sólo con
  decisión expresa del gerente y plan verificado. No restaurar automáticamente
  sobre la base existente ni eliminar datos posteriores sin decisión de negocio.

## Pendientes explícitos antes de cualquier cambio productivo

- Auditoría del SHA de esta entrega y autorización de etapa 6.4.3.2/ventana.
- Custodia externa y contraseña de recuperación designadas y probadas.
- Apagado autorizado de formularios y comprobación de sus otros valores.
- Nuevo respaldo cifrado y restauración efectiva sobre base nueva autorizada.
- Confirmación productiva de historial y variables en la ventana.
- Confirmación del autodeploy/main y seguimiento del servicio correcto.

El preflight no constituye autorización de ninguno de esos cambios. El equipo
local conserva material auxiliar no rastreado; el despliegue deberá usar Git.

## Validación de las herramientas preparadas

Las comprobaciones residuales ejecutaron el servicio HTTP real y verificaron
persistencia. Los helpers nuevos pasaron `node --check`, self-test criptográfico
y ESLint dirigido. El lint inicial rechazó imports require; se convirtieron a
módulos ESM `.mjs`, sin deshabilitar reglas. Los modos productivos de metadata,
backup y recuperación permanecen **preparados, no ejecutados**. La incorporación
del envoltorio RSA exige probar el respaldo real nuevo durante la ventana; no
se presenta la prueba en memoria como restauración de un backup nuevo.
