# Etapa 6.4.3.2 — Preparación inmediata

Fecha: 2026-12-12. Rama `codex/voz-cliente-etapa-6-4`. Base auditada:
`9dd04838db3af9b3d44499fae2cbbb567a01f5ca`.

## Estado y alcance

Se completó el endurecimiento de herramientas con pruebas sintéticas positivas
y negativas. No se modificó código funcional del ERP. No se accedió a
PostgreSQL productivo ni Railway, no se deshabilitaron formularios y no se creó
un respaldo productivo nuevo. No se fusionó main ni se inició un despliegue.
Las operaciones de los apartados 4–7 requieren todavía autorización operativa,
custodia efectiva y fecha definitiva de ventana.

## Verificador de migraciones

`scripts/voz_preflight_migraciones.mjs` valida protocolo, host, puerto y base
esperados **antes de conectar**. Los parámetros esperados son obligatorios.
Conserva BEGIN READ ONLY, timeout de diez segundos y ROLLBACK.

Detecta finalizadas desconocidas respecto de los archivos locales, finalizadas
duplicadas, checksums modificados, fallas sin revertir, tabla
`public.voz_enlaces_generales` ausente y columnas aditivas inesperadas. Los dos
intentos históricos revertidos de `20260815173000_crm_initial` se distinguen de
las finalizadas: no son duplicados exitosos. Cambiar su cantidad o encontrar
otros intentos revertidos produce NO-GO hasta revisar la discrepancia.

Se espera únicamente `20261210200000_voz_enlaces_generales` pendiente. El
comando siguiente está preparado, **no ejecutado**:

```powershell
node scripts/voz_preflight_migraciones.mjs --env-file .env --authorize-readonly --expected-host switchyard.proxy.rlwy.net --expected-port 23702 --expected-database railway
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: no modificar historial para forzar aprobación' }
```

Reconfirmar esos valores contra la conexión privada aprobada antes de usarlo;
no se imprime la URL ni la contraseña. Si el endpoint cambió, no adaptar el
destino sin verificarlo. Ningún resultado productivo actual se infiere de las
pruebas sintéticas de esta etapa.

## Respaldo y recuperación endurecidos

`scripts/voz_backup_cifrado.mjs` y `scripts/voz_backup_core.mjs`:

- Validan destino, autorizaciones y claves antes de generar archivos de backup.
- Comparan la pública local con la privada cifrada recuperada desde custodia
  mediante fingerprint de la clave pública SPKI DER.
- Mantienen pg_dump custom → AES-256-GCM y clave envuelta RSA-OAEP-SHA256, con
  privada PKCS#8 cifrada. No producen dumps intermedios claros.
- Generan ciphertext y auxiliares como `.partial`. Sólo después del dump
  exitoso promueven archivos y escriben al final un marcador `.complete.json`.
  Verificar/restaurar exige ese marcador, SHA-256, correspondencia de clave y
  autenticación GCM completa antes de transmitir datos a PostgreSQL.
- `pg_restore` usa `--single-transaction --exit-on-error`, compatible con los
  dumps custom sin `--create` utilizados. Un error revierte toda la restauración.
- Los errores indican etapa y código sanitizado, sin stderr de pg_dump/restore,
  URLs, contraseñas, SQL ni claves.

La restauración sólo acepta el contenedor local conocido y nombres cerrados:
`voz_stage6432_restore` (copia real futura autorizada) y
`voz_stage6432_tools_test` (prueba sintética). Exige una base vacía. No permite
producción, la base del gerente ni sobrescribir la restauración anterior.

### Resultados sintéticos ejecutados

| Comprobación | Resultado |
|---|---|
| Historial válido con una pendiente y dos intentos revertidos explicados | GO |
| Finalizada desconocida o duplicada | NO-GO |
| Tabla ausente, checksum modificado, falla abierta o columnas inesperadas | NO-GO |
| Cantidad distinta de intentos revertidos o intento ajeno | NO-GO |
| Host, puerto o base incorrectos, o parámetros esperados ausentes | Rechazo antes de conectar/generar archivos |
| Diagnóstico CLI con contraseña ficticia incluida en URL | Rechazo sanitizado; la contraseña no aparece |
| Payload cifrado recuperado desde otra copia de privada cifrada | Correcto, sin DPAPI |
| Privada de otro par o contraseña errónea | Rechazadas |
| SHA manipulado | Rechazado |
| Ciphertext manipulado con SHA recalculado | GCM rechaza |
| pg_dump simulado fallido | Sólo parciales; no COMPLETE ni backup final |
| Archivo existente o marcador ausente | Rechazado, sin sobrescribir |
| Restore a base no permitida | Rechazado |

`node --test scripts/voz_herramientas.test.mjs`: **13/13**, última ejecución
2,93 s. Las pruebas importan las funciones utilizadas por los CLI; no replican
su lógica de validación. Los fixtures criptográficos y claves se generan en
directorios temporales propios y se eliminan al terminar. La copia externa en
esa prueba es sintética: **no prueba la custodia real del gerente**.

`node --test scripts/voz_restore_atomico.test.mjs`: **1/1**, 5,37 s. Se crearon
exclusivamente `voz_stage6432_tools_source` y `voz_stage6432_tools_test` en el
PostgreSQL local existente, con padre/hijo e IDs ficticios. No se reinició el
contenedor ni se tocó otra base.

El dump negativo incluía sólo la tabla hija: pg_restore creó/cargó datos y falló
en post-data al agregar su FK hacia un padre ausente. Resultado: exit 1,
**cero tablas finales** por rollback completo. El dump positivo con ambas tablas
restauró correctamente una fila relacionada; repetirlo sobre la base ocupada
fue rechazado sin cambiar esa fila. Se preservan las dos bases de herramientas;
el test exige nombres nuevos y no las borra para repetirlo a la fuerza.

Sintaxis Node y ESLint dirigido aprobados. No se repitieron la suite ERP,
compilación Linux, carga ni reversión: el ERP no cambió y esas evidencias siguen
vigentes. Sólo PostgreSQL permanece iniciado; no se iniciaron servidores Next.

## Custodia y ventana informadas por el gerente

El gerente designó al responsable de custodia en este chat. Su identidad no se
replica en Git para evitar publicar datos personales. Propuso copia local y
segunda ubicación externa segura, preferentemente Drive personal restringido
con segundo factor; contraseña por separado en un gestor. Ventana propuesta:
**sábado 12/12/2026, 21:30–23:30 Argentina**, con inicio efectivo pendiente de
confirmación expresa.

En la continuación, el gerente informó completar la copia externa manual y su
descarga conforme a la guía de acceso restringido/segundo factor. El agente no
accedió a su cuenta ni subió archivos. La procedencia externa es informada por
el custodio; la verificación criptográfica sí se ejecutó sobre la copia local
descargada. No se pidió contraseña por chat.

### Entrada protegida y actualización de comandos

La generación sigue el bloque Read-Host -AsSecureString y limpieza BSTR del
[preflight 6.4.3.1](voz-cliente-etapa-6-4-3-1.md). `init-recovery` no se ejecutó
durante el endurecimiento. En la continuación operativa se abrió una ventana
local de PowerShell con entrada protegida doble y confirmación de guardado en
el gestor, para ejecutar únicamente la generación autorizada. Se crearon una
privada PKCS#8 cifrada y una pública RSA de 3072 bits, con originales en el
directorio de respaldo de acceso restringido. La primera carpeta aportada era
sólo otra copia local y no se aceptó como prueba de custodia externa. Después de
la copia externa manual y nueva descarga informadas por el gerente, los dos
archivos coincidieron con los originales por SHA-256.

El 2026-12-12T13:50:29.577Z se verificó la privada descargada con contraseña
recuperada del gestor e ingresada en una ventana protegida. La correspondencia
con la pública, el unwrap RSA-OAEP-SHA256 y la recuperación de un desafío AES-GCM
aleatorio fueron correctos sin DPAPI. Se releyó la evidencia local y se
comprobó que sus hashes seguían correspondiendo a los archivos verificados. No
se creó un respaldo ni se accedió a producción. La contraseña se retiró del
entorno del proceso al finalizar; no se publicaron claves, hashes de claves ni
contraseñas. [Evidencia sanitizada](evidencias/voz-cliente-6-4-3-2/custodia.json).

Esto aprueba la recuperación de la **clave real**, no la restauración del
respaldo productivo nuevo, que todavía no se generó. La contraseña permanece
separada en el gestor y la custodia del respaldo completo se completará cuando
exista el nuevo archivo autorizado.

Tras descargar desde esa custodia la privada a `$externalPrivateKey`, comprobar
el SHA de la copia frente al original y usarla, con la contraseña obtenida por
entrada protegida, en el nuevo comando de backup. Dentro del try del bloque de
entrada protegida, y sólo con autorización y ventana:

```powershell
node scripts/voz_backup_cifrado.mjs backup --env-file .env --expected-host switchyard.proxy.rlwy.net --expected-port 23702 --expected-database railway --private-key $externalPrivateKey --authorize-backup --permissions-verified --offline-recovery-verified
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: backup no completado' }
node scripts/voz_backup_cifrado.mjs verify --file $backupFile --private-key $externalPrivateKey
if ($LASTEXITCODE -ne 0) { throw 'NO-GO: recuperación externa no verificada' }
```

`$backupFile` debe ser el archivo exacto que devolvió el comando exitoso. No usar
un parcial ni el backup anterior DPAPI. Copiar a custodia los cuatro archivos
del backup nuevo: ciphertext, `.key.rsa.json`, `.sha256` y `.complete.json`,
además de la privada cifrada por su procedimiento separado. Conservar el
respaldo anterior intacto. El mecanismo nuevo no convierte automáticamente la
clave DPAPI antigua.

La futura restauración real usa el comando restore-local del preflight anterior
con esa misma privada externa y la contraseña de entrada protegida. Ahora es
atómica; no se ejecutó sobre datos productivos en este paso. El directorio
autorizado continúa siendo `C:\Backups\SantaCatalina\VozCliente\`. Revalidar
espacio y ACL en la ventana, y conservar al menos 30 días y hasta puesta en
producción satisfactoria. Mantener todos los trabajadores externos apagados en
la copia antes de iniciar cualquier aplicación sobre ella.

## Versiones y Railway

El gerente confirmó el último SHA activo identificado:
`0a3463274696d0066f630b7b9371ee4da7a24f5a`, servicio
`app.santacatalina.online`, rama main. `git ls-remote` confirma main en ese mismo
SHA y la base de esta entrega en `9dd04838db3af9b3d44499fae2cbbb567a01f5ca`.
El SHA candidato final es el commit publicado con esta entrega, que se informa
al gerente después de `git rev-parse HEAD`. El código funcional continúa siendo
el aprobado en 6.4.2.5; sólo cambian herramientas, pruebas y documentación.

En la continuación operativa del 2026-12-12, el gerente informó inspección visual
del panel: servicio `app.santacatalina.online`, repositorio
`bnicolas94/santa-catalina`, rama `main`, SHA
`0a3463274696d0066f630b7b9371ee4da7a24f5a`, **Auto deploy habilitado** y
**Wait for CI deshabilitado**. Se registra esa confirmación aportada, sin afirmar
una inspección adicional del agente. Cualquier push/merge a main puede iniciar
inmediatamente un despliegue, incluso sin esperar CI.

No se modificó Railway. Sigue pendiente revisar las variables (incluidos los
flags de Voz), sin cambiarlas, cuando se autorice. Se conservan MP, Sheets,
Stock y Excel. La ventana propuesta es sábado 12 de diciembre de 2026,
21:30–23:30 Argentina; su inicio efectivo debe ser confirmado expresamente
antes de solicitar las cuatro autorizaciones operativas.

## Checklist histórico previo a la ventana (sustituido por el cierre operativo siguiente)

| Requisito | Estado | Evidencia o pendiente |
|---|---|---|
| SHA productivo identificado | APROBADO | Confirmación del gerente; reconfirmar antes de operar |
| SHA candidato final | APROBADO al publicar | Commit de esta entrega; revisión independiente requerida |
| Herramientas endurecidas | APROBADO | 13 pruebas de mecanismos y 1 integración atómica |
| Formularios deshabilitados | PENDIENTE | No autorizado/ejecutado; preservar todos los otros valores |
| Respaldo actualizado | PENDIENTE | No generado; necesita autorización y fecha de ventana |
| Recuperación independiente de Windows de la clave real | APROBADO | Copia externa informada por custodio; hashes, RSA y AES-GCM verificados con entrada protegida sin DPAPI |
| Restauración del nuevo respaldo | PENDIENTE | Sólo se restauraron dumps sintéticos de herramientas |
| Única migración productiva pendiente | PENDIENTE | Verificador preparado; no se consultó producción |
| Variables Railway confirmadas | PENDIENTE | No se accedió a Railway |
| Autodeploy identificado | APROBADO | Inspección visual informada por gerente: habilitado, sin Wait for CI |
| Plan de reversión | APROBADO | Runbook 6.4.3.1 y ensayos Windows/Linux anteriores, sin repetir |
| Fecha definitiva y autorización operativa | BLOQUEANTE | Propuesta 12/12/2026 21:30–23:30 Argentina; inicio y permisos aún no confirmados |

**DETENCIÓN antes de producción.** No hay autorización para los cuatro pasos
operativos siguientes, y deben solicitarse expresamente: consulta actualizada
de metadatos, apagado temporal de formularios, nuevo respaldo y restauración
local aislada. El responsable debe confirmar el inicio efectivo de la ventana
y el permiso de inspección de Railway de sólo lectura. La custodia de la clave
ya está verificada; la del nuevo respaldo completo sigue pendiente de generarlo.

Esas autorizaciones no incluyen merge, despliegue ni modificar variables.
Aunque se completen los pasos operativos, se volverá a presentar este checklist
con el SHA final y se detendrá antes de una autorización independiente de
despliegue. Ante cualquier discrepancia no explicada: NO-GO, conservar evidencia
y no alterar migraciones ni registros para forzar una aprobación.

## Cierre de las operaciones autorizadas — 12/12/2026

El gerente confirmó expresamente el inicio de ventana y autorizó metadatos de
sólo lectura, apagado temporal de formularios, backup cifrado, restauración local
e inspección de variables Railway. Esto sustituye los pendientes de autorización
de las secciones históricas anteriores. No autorizó merge ni despliegue.

### Formularios y metadatos

Se guardó la configuración anterior fuera del repositorio, en el directorio
protegido de respaldos. Mediante sesión ADMIN real en el panel productivo se
desmarcaron exclusivamente los dos formularios y se guardó. Tras recargar, el
panel y PostgreSQL confirmaron versión 6 y ambos flags false. El cambio quedó
auditado con actor. Las solicitudes anónimas a contexto libre y vinculado
devolvieron 503; no se crearon opiniones de prueba.

El guardado normal materializó ocho defaults antes implícitos: muestraMinima,
seguimientoDias, reincidenciaDias, accionesProximasDias, plazosPrioridadHoras,
aspectosDisconformidad, recurrenciaDimensiones y frecuenciaDeteccionMinutos.
La comparación confirmó que todos los valores previamente configurados y la
configuración efectiva restante se conservaron. No se corrigió nada por SQL.

El verificador productivo de sólo lectura confirmó GO del historial, una única
migración pendiente `20261210200000_voz_enlaces_generales`, sin checksums
modificados, fallos abiertos, finalizaciones desconocidas ni duplicadas; los dos
intentos CRM revertidos siguen siendo los ya explicados. No se ejecutó deploy.

### Respaldo y restauración efectiva

Archivo fuera del repositorio, en `C:\Backups\SantaCatalina\VozCliente\`:

`voz-produccion-2026-12-12T14-07-05-434Z.dump.aes256gcm`

- Tamaño cifrado: 20.971.113 bytes; marcador COMPLETE presente.
- SHA-256: `1656224ea596683cead571dff142b4f4271fcbe9cb767f1afa8ebb6c4d9fb370`.
- SHA recalculado con Get-FileHash coincidente; autenticación AES-256-GCM correcta.
- Recuperación RSA-OAEP mediante privada cifrada descargada de custodia externa,
  contraseña ingresada por ventana protegida; sin DPAPI ni secretos en Git.
- pg_dump completo en formato custom, consistente; cifrado por streaming sin
  volcado plano intermedio. Los cuatro archivos del conjunto están presentes.
- Operación backup/verificación/restauración: 81,6 segundos, según registro local.
- Directorio con ACL exclusiva del usuario y aproximadamente 218,5 GiB libres
  antes de comenzar; conservar al menos hasta 11/01/2027 y hasta puesta en
  producción satisfactoria, lo que suceda después.

Se confirmó Docker `desktop-linux`, contenedor existente
`codex-voz-stage621-pg`, puerto enlazado a `127.0.0.1:55433`. El destino no existía:
se creó únicamente `voz_stage6432_restore` y se restauró con
`--exit-on-error --single-transaction`, autenticando el archivo antes de restaurar.
No se arrancó ninguna aplicación sobre esta copia: ningún trabajador ni
comunicación externa fue iniciado. No se modificó la base manual del gerente.

La copia contiene 126 tablas public y 12 crm, 219 claves foráneas, ninguna sin
validar. Los nueve diagnósticos existentes dieron cero: opiniones duplicadas,
invitaciones activas duplicadas, pedidos huérfanos, casos huérfanos, vínculos
inconsistentes, estados inconsistentes, ciclos de consolidación, consumo
inconsistente y eventos de oportunidad huérfanos. Se consultaron sólo agregados
de producción, stock, préstamos, pedidos, asistencia, caja, usuarios, roles,
permisos y diario; los resultados completos permanecen locales. La configuración
restaurada conserva versión 6 y ambos formularios false; la migración adicional
continúa pendiente también en la copia. No se aplicaron migraciones locales aquí.

Se ejecutó literalmente el SELECT de los nueve diagnósticos mediante pg y
transacción READ ONLY sobre el destino autorizado, sin cambiar la whitelist del
runner anterior. Dos consultas auxiliares requirieron corregir nombres físicos:
`voz_configuracion` y `fichadas_empleados`; no implicaron escrituras. No se
repitieron auditorías, suites, builds ni ensayos de reversión. La restauración
atómica y las verificaciones acreditan recuperación; no se afirma una comparación
fila por fila contra producción en otro instante, cuyas automatizaciones siguen
operativas.

### Railway: inspección real sin cambios

Sesión iniciada manualmente por el gerente; servicio santa-catalina,
`app.santacatalina.online`, entorno production. El panel muestra despliegue
activo satisfactorio con mensaje `fix(voz-cliente): corregir recurrencias y
medición N/D`, Node 22.23.5, EU West, una réplica. main remoto sigue en
`0a3463274696d0066f630b7b9371ee4da7a24f5a`, coherente con el SHA productivo
confirmado por el gerente. Candidata antes de esta actualización documental:
`e3f329ce1376107a03c0049da4fb4f76e1c2c761`, coincidente con su remoto.

La pestaña Variables muestra siete variables de servicio: DATABASE_URL,
GOOGLE_MAPS_API_KEY, MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET, NEXTAUTH_SECRET,
PRODUCCION_PEDIDOS_EXCEL_URL y TZ. Sus valores secretos permanecieron ocultos.
No se añadieron, editaron ni eliminaron variables.

| Variable necesaria | Observado | Comportamiento de la candidata y decisión |
|---|---|---|
| VOZ_URL_PUBLICA | Ausente | Sin base válida, urlPublicaVoz devuelve null; pendiente fijar https://app.santacatalina.online |
| VOZ_LOCAL_QR | Ausente | Modo local exige true explícito y además no-production; pendiente false explícito |
| VOZ_RECURRENCIAS_AUTO | Ausente | Candidata exige true explícito para iniciar; pendiente false explícito. La versión anterior tenía otro default |
| VOZ_WHATSAPP_MANUAL | Ausente | Teléfono manual requiere true explícito y controles administrativos; pendiente false explícito |

La confirmación anterior de Auto deploy habilitado y Wait for CI deshabilitado
continúa vigente; no se alteró. Tampoco se cambiaron Mercado Pago, Sheets Caja,
Sheets Stock ni Pedidos Online Excel, sus credenciales o su configuración en DB.
No se copiaron flags de laboratorio a producción. La ausencia de las variables
VOZ impide dar por cumplida la matriz explícita prevista para el despliegue.

### Checklist final y detención

| Comprobación | Resultado |
|---|---|
| Autorización de ventana y cuatro operaciones | COMPLETADA, autorización expresa del gerente |
| Formularios temporalmente deshabilitados | APROBADO, panel/DB y contextos HTTP 503 |
| Única migración pendiente | APROBADO, metadatos de sólo lectura |
| Backup cifrado, COMPLETE y SHA-256 | APROBADO |
| Recuperación con privada de custodia externa y GCM | APROBADO |
| Restauración local atómica e integridad | APROBADO |
| Copia sin aplicación ni trabajadores externos | APROBADO, no se inició aplicación |
| Variables Railway inspeccionadas | COMPLETADO, cuatro variables VOZ ausentes |
| Matriz explícita de variables prevista | PENDIENTE; requiere autorización separada para cambios |
| Custodia externa del respaldo nuevo completo | PENDIENTE, no se subieron archivos a cuentas externas |
| Automatizaciones ERP existentes | PRESERVADAS, sin cambios de variables/configuración |
| Merge, despliegue o migración productiva | NO EJECUTADOS |

**NO-GO para desplegar.** Las operaciones autorizadas terminaron correctamente,
pero faltan la matriz explícita VOZ y la custodia externa del conjunto nuevo.
El gerente debe copiar manualmente a su ubicación externa restringida el archivo
cifrado y sus tres auxiliares `.key.rsa.json`, `.sha256`, `.complete.json`, luego
descargarlos en una carpeta distinta y comprobar el SHA contra el indicado.
La privada cifrada mantiene su custodia separada y la contraseña sigue sólo en
el gestor. No enviar contraseña por chat. No se afirmó que el respaldo nuevo
estuviera ya subido ni se hizo una subida sin autorización.

Las variables sólo podrán modificarse tras una autorización independiente que
contemple el comportamiento de Railway al aplicarlas. Mantener ambos formularios
apagados y el detector automático sin habilitar. Detención antes de merge/main,
despliegue y migraciones productivas. Esta conclusión no autoriza ninguna de
esas acciones ni la restauración automática de datos ante una falla de aplicación.
