# Voz del cliente — Etapas 1 y 2

## Alcance actual

El dominio vive en el ERP y usa PostgreSQL mediante Prisma. El CRM y el PDV no se modifican. La Etapa 2 agrega un formulario público independiente del panel administrativo, sin sesión, Google Reviews ni envío de WhatsApp. El panel administrativo sigue pendiente. Los formularios libre y vinculado permanecen deshabilitados en la configuración inicial.

La fuente operativa de pedidos externos sigue siendo `Pedidos_comunes` y `Pedidos_online` del Google Sheet. `VozPedidoExterno` conserva una fotografía propia identificada por `(spreadsheetId, hoja, externalId)`; no tiene relación con `Pedido`. El servicio `crearInvitacionParaPedido` admite únicamente una referencia normalizada recibida desde servidor y exige estado `Entregado` explícito. Todavía no hay endpoint de creación de invitaciones ni lectura nueva de Sheets. El formulario vinculado sólo lee esa fotografía histórica.

## Datos

`VozFormularioVersion`, `VozPregunta` y `VozCategoria` representan versiones inmutables. Las publicaciones nuevas crean una versión entera y auditan la operación; cada invitación fija la versión publicada al emitirse. `VozOpinion` guarda la respuesta original; `VozRespuestaPregunta` y `VozOpinionCategoria` fijan respuestas y categorías de su versión. Una opinión vinculada sólo puede existir una vez por invitación y una vez por pedido externo. `VozEnlaceGeneral` permite atribuir reseñas libres a un enlace o sede. `VozCaso` y `VozEventoCaso` separan gestión e historial. `VozOportunidad` y `VozOportunidadOpinion` preparan recurrencias y acciones. La relación única `VozOpinion.registroErrorId` prepara la creación confirmada en Diario de errores sin duplicados.

La migración `20261208120000_voz_cliente_fundamentos` agrega tablas, índices, claves foráneas y comprobaciones SQL de calificación, origen, recompra y contadores. No modifica migraciones anteriores ni datos existentes. Se aplicó a la base configurada el 2026-12-08 tras verificar un respaldo completo `pg_dump` de los esquemas `public` y `crm`; el catálogo y la descompresión se verificaron con `pg_restore`. Antes de aplicar a otra base existente, verificar su respaldo y validar la migración en un entorno de desarrollo o pruebas. Toda nueva aplicación en producción requiere autorización explícita.

## Inicialización

Después de aplicar la migración, ejecutar `npx tsx scripts/init_voz_cliente.ts`. Es idempotente: inserta formulario versión 1, quince preguntas, categorías/subcategorías y configuración sólo si faltan. `upsert update: {}` y `createMany skipDuplicates` conservan cualquier configuración que ya haya cambiado. No crea opiniones ficticias. Las prioridades y estados están tipados como enums Prisma; el catálogo inicial expone sus etiquetas. Los umbrales iniciales son tres casos en siete días, respuesta a casos en 72 horas y enlace por siete días. Las reglas de prioridad son configurables; no hay sucursales habilitadas inicialmente. El plazo de conservación de datos personales sigue pendiente de decisión y no hay purga automática.

## Permisos

`permisoVozVer`, `permisoVozCasos`, `permisoVozOportunidades`, `permisoVozEstadisticas`, `permisoVozInvitaciones` y `permisoVozConfiguracion` se resuelven desde rol y excepción individual. Todos comienzan en `false` para los roles no ADMIN. `ADMIN` conserva acceso total. Las APIs disponibles vuelven a comprobar el permiso del lado del servidor. La pantalla de administración de roles permite asignar cada permiso; modificar permisos de empleados sigue reservado a ADMIN.

## APIs disponibles

- `GET/PATCH /api/voz-cliente/configuracion`: consulta y actualización con versión optimista y auditoría. Requiere `permisoVozConfiguracion`.
- `GET/POST /api/voz-cliente/formularios`: versión publicada y publicación atómica de una nueva versión. Requiere `permisoVozConfiguracion`.
- `GET /api/voz-cliente/opiniones`: listado básico paginado sin nombre ni teléfono. Requiere `permisoVozVer`.

El token de invitación usa 256 bits aleatorios y sólo se guarda su hash SHA-256. La emisión serializa por pedido externo y bloquea duplicados vigentes; todavía no existe una API administrativa para emitirlas. `VozLimitePublico` y `exigirLimitePublico` proveen un contador atómico por ventana horaria con HMAC de IP, sin almacenar la IP en claro.

## Etapa 2: formulario público

Rutas sin sesión: `/opinion` para reseña libre, `/opinion/i/[token]` para invitación individual y `/opinion/e/[codigo]` para un enlace de sede que también puede codificarse como QR. `GET /api/voz-cliente/publico/contexto` entrega únicamente preguntas y categorías activas de la versión fijada, sedes configuradas y contexto del pedido sin nombre ni teléfono. `POST /api/voz-cliente/publico/enviar` valida y guarda la opinión. El formulario tiene cuatro pasos, conserva respuestas sólo en memoria mientras está abierto y no usa almacenamiento persistente del navegador.

El servidor comprueba habilitación, vencimiento, revocación, unicidad y versión. La invitación conserva la versión fijada al crearla; una reseña libre usa la versión publicada que cargó el servidor. Ni versión ni pedido se aceptan del navegador. La escritura de opinión, respuestas, categorías, auditoría y consumo de invitación es atómica. Una clave aleatoria de envío, guardada sólo como hash, permite reintentar tras una desconexión sin duplicar reseñas. El rate limiting usa el contador compartido por hora de la Etapa 1 y un HMAC de la IP; no persiste la IP en claro. Su eficacia depende de que el proxy entregue una cabecera IP confiable.

La migración independiente `20261208180000_voz_cliente_formulario_publico` agrega `VozOpinion.modalidad` y `envioClaveHash` (único, nullable). Son necesarios para conservar la modalidad de reseñas libres y deduplicar reintentos concurrentes. Se aplicó y probó **sólo** en PostgreSQL local; no se aplicó en producción. Antes de desplegar esta etapa en producción se requiere autorización, un respaldo nuevo verificado y la aplicación de la migración antes de publicar código que la use. La configuración productiva permanece apagada.

Las sucursales visibles provienen de `Ubicacion` activas de tipo `LOCAL` incluidas en `sucursalesHabilitadas`. La lista vacía no habilita ninguna. En reseñas vinculadas se muestra la sede, modalidad, canal, fecha y referencia fotografiados cuando están disponibles; nunca se revela el nombre o teléfono del pedido. El consentimiento para usar esos datos se solicita expresamente. La prioridad alimentaria reutiliza las reglas configuradas de la Etapa 1.

### Prueba local sin producción

Usar una base PostgreSQL local vacía llamada `voz_cliente_test`. En PowerShell, fijar `DATABASE_URL` a esa base antes de ejecutar cualquier comando:

```powershell
$env:DATABASE_URL='postgresql://postgres@127.0.0.1:55433/voz_cliente_test?schema=public'
$env:NEXTAUTH_SECRET=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npx prisma db push
npx tsx scripts/preview_voz_cliente_local.ts
npm run dev -- --hostname 127.0.0.1 --port 3000
```

`preview_voz_cliente_local.ts` se niega a operar fuera de `localhost` y de la base `voz_cliente_test`. Crea sedes, configuración habilitada y un pedido e invitación **ficticios locales**, sin consultar Sheets. Imprime las URL libre, vinculada y de sede/QR. La configuración inicial de producción no cambia. En otra terminal con la misma `DATABASE_URL` local y el servidor en ejecución, `npx tsx scripts/test_voz_cliente_local.ts` ejecuta las pruebas HTTP y de concurrencia. El historial completo de migraciones antiguas no arranca en una base vacía (falla en `20260728190000_trazabilidad_prestamos`); para esta prueba aislada se usó `prisma db push` del esquema de Etapa 1 y después la migración SQL de Etapa 2. Esto no equivale a validar todo el historial en una base nueva.

### Verificaciones de esta entrega

- Prisma validate y generate: correctos. La migración SQL aplicada a una base PostgreSQL 17 local sobre el esquema de Etapa 1 no dejó diferencias con `schema.prisma` (`prisma migrate diff`: sin diferencias).
- Pruebas dirigidas de Voz del cliente y permisos: 69/69. Pruebas HTTP locales: 11 escenarios aprobados, incluidos envío único concurrente, vencimiento, revocación, consentimiento, prioridad alimentaria y rate limiting. Prueba de navegador: navegación, regreso sin perder respuestas y recuperación después de desconexión correctas.
- Build de Next.js con base local: correcto. ESLint de los archivos nuevos y modificados de la Etapa 2: sin errores ni advertencias.
- Suite general: 644 aprobadas y una falla preexistente en `lib/reportes/capacidad-productiva.test.ts` (nota libre). ESLint del código ERP: 615 errores y 129 advertencias en archivos ajenos a esta etapa; los archivos nuevos no aparecen entre los hallazgos. `npm run lint` sin alcance recorrió material temporal del workspace y no terminó en un tiempo razonable; se ejecutó el alcance explícito `app components lib scripts middleware.ts` para obtener ese resultado.

### Capturas verificadas

Pasos móviles: [1](../screenshots/voz-cliente-etapa-2/paso-1-390.png), [2](../screenshots/voz-cliente-etapa-2/paso-2-390.png), [3](../screenshots/voz-cliente-etapa-2/paso-3-390.png), [4](../screenshots/voz-cliente-etapa-2/paso-4-390.png). Confirmaciones: [positiva](../screenshots/voz-cliente-etapa-2/confirmacion-positiva-390.png), [desfavorable](../screenshots/voz-cliente-etapa-2/confirmacion-desfavorable-390.png). Estados: [inválido](../screenshots/voz-cliente-etapa-2/estado-invalido-390.png), [vencido](../screenshots/voz-cliente-etapa-2/estado-vencido-390.png), [revocado](../screenshots/voz-cliente-etapa-2/estado-revocado-390.png), [ya enviado](../screenshots/voz-cliente-etapa-2/estado-enviado-390.png), [deshabilitado](../screenshots/voz-cliente-etapa-2/estado-deshabilitado-390.png), [sin conexión](../screenshots/voz-cliente-etapa-2/estado-conexion-390.png) y [error del servidor](../screenshots/voz-cliente-etapa-2/estado-servidor-390.png). También se revisaron [320](../screenshots/voz-cliente-etapa-2/paso-1-320.png), [375](../screenshots/voz-cliente-etapa-2/paso-1-375.png), [430](../screenshots/voz-cliente-etapa-2/paso-1-430.png) píxeles y [escritorio](../screenshots/voz-cliente-etapa-2/paso-1-escritorio.png), sin desbordamiento horizontal.

## Pendientes

Etapa 3: panel de reseñas, gestión de casos y activación operativa controlada. Las etapas posteriores incorporarán oportunidades, lectura de pedidos para generar invitaciones, gestión de enlaces/QR y vinculación confirmada con Diario de errores. La política de conservación de datos personales sigue pendiente; no hay purga automática.
