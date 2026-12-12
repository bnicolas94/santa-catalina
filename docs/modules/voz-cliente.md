# Voz del cliente — Etapas 1, 2 y 3

Estado operativo vigente al 12/12/2026: el cierre productivo 6.4.x fue desplegado satisfactoriamente. Railway muestra el servicio `santa-catalina` activo y el despliegue de `main` exitoso; `/voz-cliente` carga correctamente en producción. Se verificaron con los valores previstos `VOZ_URL_PUBLICA`, `VOZ_LOCAL_QR`, `VOZ_RECURRENCIAS_AUTO` y `VOZ_WHATSAPP_MANUAL`. No quedan bloqueantes productivos de esas etapas.

Los informes de `docs/auditorias/voz-cliente-*.md` conservan el estado, las restricciones y las decisiones vigentes al momento de cada auditoría. Sus NO-GO, ventanas y prohibiciones de merge históricas no se trasladan a cambios actuales ni a otros módulos. Para trabajos ajenos a Voz del cliente no corresponde reabrir esas auditorías; siguen aplicando las protecciones generales ante operaciones destructivas, migraciones, pérdida de datos y credenciales.

## Alcance actual

El dominio vive en el ERP y usa PostgreSQL mediante Prisma. El CRM y el PDV no se modifican. La Etapa 2 agrega un formulario público sin sesión, Google Reviews ni envío de WhatsApp. La Etapa 3 agrega el panel administrativo. Los formularios libre y vinculado permanecen deshabilitados en la configuración inicial.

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

Rutas sin sesión: `/opinion` para reseña libre, `/opinion/i/[token]` para invitación individual y `/opinion/e/[codigo]` para un enlace de sede que también puede codificarse como QR. `POST /api/voz-cliente/publico/contexto` entrega únicamente preguntas y categorías activas de la versión fijada, sedes configuradas y contexto del pedido sin nombre ni teléfono. `POST /api/voz-cliente/publico/enviar` valida y guarda la opinión. El formulario tiene cuatro pasos, conserva respuestas sólo en memoria mientras está abierto y no usa almacenamiento persistente del navegador.

En el primer paso libre se elige la modalidad antes de la sucursal: Retiro muestra los locales habilitados y la opción «No recuerdo»; Delivery omite la sucursal y guarda `ubicacionId=null`. Una invitación vinculada conserva la fotografía del pedido aunque no pida seleccionar sucursal. La confirmación favorable depende de la calificación general (4 o 5 estrellas); mencionar mejoras no la vuelve desfavorable ni elimina esas categorías o la prioridad de atención.

El servidor comprueba habilitación, vencimiento, revocación, unicidad y versión. La invitación conserva la versión fijada al crearla; una reseña libre usa la versión publicada que cargó el servidor. Ni versión ni pedido se aceptan del navegador. La escritura de opinión, respuestas, categorías, auditoría y consumo de invitación es atómica. Una clave aleatoria de envío, guardada sólo como hash, permite reintentar tras una desconexión sin duplicar reseñas. El rate limiting usa el contador compartido por hora de la Etapa 1 y un HMAC de la IP; no persiste la IP en claro. Su eficacia depende de que el proxy entregue una cabecera IP confiable.

La migración independiente `20261208180000_voz_cliente_formulario_publico` agrega `VozOpinion.modalidad` y `envioClaveHash` (único, nullable). Son necesarios para conservar la modalidad de reseñas libres y deduplicar reintentos concurrentes. Se probó en PostgreSQL local y se aplicó a la base configurada el 2026-12-09, con autorización, después de verificar respaldos JSON y `pg_dump` completos de `public` y `crm`. Se comprobaron la aplicación, ambas columnas y el índice único. Los formularios parten apagados por configuración; ADMIN puede habilitarlos expresamente. Este documento no presupone el estado actual de producción.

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

## Etapa 3: panel administrativo

`/voz-cliente` utiliza el layout del ERP. El menú se muestra a quien posee al menos uno de los seis permisos. Las pestañas visibles dependen del permiso correspondiente; la API comprueba de nuevo cada permiso. Resumen exige `permisoVozEstadisticas`; reseñas exige `permisoVozVer` o `permisoVozCasos`; los detalles personales y mutaciones de casos exigen `permisoVozCasos`. Sólo se entregan nombre/teléfono cuando `deseaContacto` es verdadero; el contacto fotografiado del pedido se usa únicamente si `usarContactoPedido` también es verdadero. Los CSV nunca incluyen datos de contacto. Configuración exige `permisoVozConfiguracion`. Oportunidades e Invitaciones muestran su estado pendiente, sin crear oportunidades, invitaciones ni envíos.

Los filtros se conservan en la URL entre Resumen y Reseñas. Los períodos son días civiles de `America/Argentina/Buenos_Aires`, con semanas lunes a domingo y máximo de 366 días. Las estadísticas consultan todos los registros filtrados, sin depender de la paginación de la bandeja. La bandeja pagina en servidor (20 por página, máximo configurable de 100) y permite orden por fecha, calificación y prioridad. La búsqueda por nombre se habilita sólo para Gestión de casos; otros permisos pueden buscar referencia, comentario y categoría.

Promedio general = suma de estrellas / opiniones. Satisfechos, insatisfechos y neutrales usan como denominador todas las opiniones del filtro; recompra usa sólo respuestas `SI`, `TAL_VEZ` o `NO`. Casos resueltos usa como denominador los casos de las opiniones filtradas; tiempo de resolución usa sólo casos resueltos con fecha de resolución. Cada indicador expone `n` y el período anterior inmediato de igual duración cuando corresponde. Los aspectos se agrupan por `VozPregunta.codigo` de las versiones almacenadas y aceptan sólo números 1–5; omisión y `NO_APLICA` se excluyen. El gráfico de evolución omite períodos sin datos, en lugar de presentarlos con calificación cero. El Pareto cuenta reseñas por motivo; el porcentaje de reseñas usa como denominador las reseñas con inconvenientes y el acumulado usa las menciones totales. Una reseña puede tener más de un motivo. La sucursal sin vínculo inequívoco a `Ubicacion` se agrupa como «Sucursal no identificada»; no se infiere desde producción ni desde el texto libre de la fotografía.

Los casos usan las transiciones de `lib/voz-cliente/panel-casos.ts`: Nueva → Revisada/Pendiente de contacto/En gestión/Cerrada sin intervención; Revisada → Pendiente de contacto/En gestión/Resuelta/Cerrada; Pendiente de contacto → En gestión/Resuelta/Cerrada; En gestión → Pendiente de contacto/Resuelta/Cerrada; Resuelta o Cerrada → En gestión con justificación. Resolver requiere documentar una solución y cerrar sin intervención requiere motivo. Cambiar prioridad requiere justificación. El contacto no resuelve automáticamente el caso y exige consentimiento. Cada cambio incrementa `VozCaso.version` y escribe `VozEventoCaso` en una transacción; una versión anterior recibe HTTP 409. Las respuestas originales no se editan. Las compensaciones son informativas y no producen movimientos de Caja, vales ni cambios en PDV.

La migración independiente `20261209120000_voz_cliente_panel_casos` agrega campos de seguimiento y versión a `voz_casos`, y la tabla `voz_compensaciones` con FK, índices y comprobaciones. Se aplicó a la base configurada el 2026-12-09, con autorización, después de verificar un respaldo JSON consistente de 131 tablas y 298.059 registros y un `pg_dump` completo de `public` y `crm` (catálogo y descompresión comprobados con `pg_restore`). La consulta posterior confirmó el registro de migración y la tabla. Para otras bases existentes, verificar un respaldo completo nuevo antes de aplicar. El despliegue del código se registra por separado.

### Verificación de la Etapa 3

`prisma validate`, `prisma generate` y `tsc --noEmit` pasaron. La migración se aplicó únicamente a `voz_cliente_test` en PostgreSQL local; `prisma migrate diff` no detectó diferencias con el esquema. Las pruebas dirigidas de Voz del cliente y permisos pasaron (57), al igual que la integración local de concurrencia, auditoría, compensaciones y estadísticas. La suite completa registró 650 pruebas correctas y una falla ajena al módulo en `lib/reportes/capacidad-productiva.test.ts` (incidencia «Nota libre»). El lint de los archivos modificados pasó; el lint general conserva 609 errores y 129 advertencias previos en otros archivos. `npm run build -- --webpack` pasó; el build predeterminado con Turbopack falló en Windows al resolver la unión de `@prisma/client`. Se comprobó por HTTP el inicio de sesión local y la API de resumen. No se obtuvieron capturas visuales: la herramienta de navegador no pudo conectarse a localhost y la inspección de una ventana aislada agotó el tiempo de espera. La interfaz requiere revisión visual antes de su publicación.

### APIs de la Etapa 3

- `GET /api/voz-cliente/resumen`: KPI y gráficos agregados, permiso Estadísticas.
- `GET /api/voz-cliente/opiniones` y `GET /api/voz-cliente/opiniones/[id]`: bandeja y detalle, permiso Ver o Casos.
- `POST /api/voz-cliente/opiniones/[id]/revision`: marcar revisada, permiso Casos.
- `GET/POST /api/voz-cliente/casos`, `PATCH /api/voz-cliente/casos/[id]`, `POST /api/voz-cliente/casos/[id]/compensaciones`: alertas, gestión y compensaciones, permiso Casos.
- `GET /api/voz-cliente/metadatos`: filtros, sin datos personales para usuarios sin permiso Casos.
- `GET /api/voz-cliente/exportar?tipo=...`: CSV de reseñas, aspectos, sucursales, motivos y casos; permiso Ver, Estadísticas o Casos según el tipo. Límite de 10.000 registros en exportaciones de opiniones; campos de clientes se neutralizan ante fórmulas.

## Pendientes

Etapa 4: recurrencias, oportunidades y vinculación confirmada con Diario de errores. Las etapas posteriores incorporarán lectura de pedidos para generar invitaciones, gestión de enlaces/QR y envíos. La política de conservación de datos personales sigue pendiente; no hay purga automática.

## Etapa 3.1: auditoría y consolidación

- **Formulario público:** la consulta de contexto pasa a `POST` para que los tokens de invitación no viajen en la URL de la API. El servidor entrega una firma HMAC ligada al acceso y a la versión, válida 24 horas. El envío comprueba la firma y usa esa versión. La página y las respuestas usan `no-referrer` y `no-store`. Retiro habilita el selector de sucursal; envío lo oculta. La confirmación favorable depende de 4 o 5 estrellas generales, aun si se señalaron mejoras.
- **Publicación:** se rechazan tipos, obligatoriedades, opciones y condiciones que la interfaz pública no puede representar. Las seis preguntas estructurales deben permanecer activas; sólo se admiten aspectos opcionales adicionales. Las categorías activas no pueden depender de padres desactivados. Las publicaciones crean versiones nuevas sin modificar respuestas anteriores.
- **Casos:** un gestor autorizado puede crear un caso sobre cualquier opinión, incluida una nota general alta con un aspecto bajo, comentario o intención de no volver. La bandeja de pendientes señala aspectos de 1 o 2 estrellas, intención negativa, comentarios pendientes de clasificación y posible riesgo alimentario incluso sin caso. Esas señales solicitan revisión humana: la prioridad no confirma un error ni atribuye culpabilidad. El riesgo alimentario se distingue de prioridades críticas configurables de otra índole.
- **Privacidad:** la búsqueda por nombre exige consentimiento de contacto y, para el nombre del pedido, autorización de usarlo. El detalle usa una selección explícita y no entrega hashes ni identificadores internos de envío. Los datos de contacto se revelan sólo a Gestión de casos y bajo consentimiento. Los errores inesperados no imprimen objetos con datos personales en logs.
- **Exposición residual del enlace:** `/opinion/i/[token]` conserva el token en el tramo de la URL para abrir la invitación; el servidor no lo imprime, pero una capa de acceso HTTP o el historial del navegador puede registrar esa URL. La política `no-referrer` evita enviarla como referencia a otros sitios y `no-store` evita caché de la página. Revisar retención y acceso a logs de proxy antes de ampliar la emisión de invitaciones; una revisión futura podría transportar el secreto en el fragmento del navegador.
- **Estadísticas:** el resumen indica si el período está en curso, el tramo anterior usado y los días de cada tramo; advierte si sus duraciones difieren. Los aspectos se agrupan por código y versión de formulario; la variación sólo compara la misma versión. Las sucursales activas sin opiniones figuran con cero y promedio sin dato. Las exportaciones de aspectos incluyen versión. Los denominadores de recompra y resolución se mantienen explícitos.
- **Rate limiting:** en Railway se toma `X-Real-IP` del proxy y se ignora `X-Forwarded-For`, que puede contener entradas del cliente. En desarrollo local se admite la última IP de `X-Forwarded-For` para pruebas. Si falta una IP válida se agrupa como `desconocida`, que limita de manera conservadora. La cabecera y la topología (incluido un posible CDN delante de Railway) deben comprobarse en el despliegue antes de atribuirla a una persona. Railway [documenta `X-Real-IP`](https://docs.railway.com/networking/public-networking/specs-and-limits).
- **Rendimiento:** `calcularEstadisticas` dejó de copiar arreglos completos al agregar cada opinión. `scripts/benchmark_voz_cliente.ts` mide CPU y memoria con 1.000, 10.000 y 50.000 opiniones sintéticas; el CSV se limita a 10.000 como la API. Esto no mide consultas reales ni paginación SQL: repetir en una base de pruebas con esos volúmenes y `EXPLAIN ANALYZE` antes de prometer capacidad de producción. La API todavía carga todas las opiniones del período para estadísticas y puede consumir memoria significativa con respuestas y categorías grandes.

### Política de datos personales propuesta, pendiente de aprobación

Definir con asesoría legal el plazo aplicable por finalidad. Propuesta operativa: limitar acceso al contacto a Gestión de casos, registrar acceso administrativo sensible, anonimizar nombre y teléfono al vencer el plazo aprobado salvo casos o reclamos abiertos, y conservar métricas agregadas y trazas mínimas sin identificadores personales. No ejecutar borrados ni purgas hasta acordar plazos, excepciones, respaldo y procedimiento de restauración. Las invitaciones y ventanas expiradas del rate limiting requieren una tarea de mantenimiento con lote y antigüedad configurables; no se eliminan en esta etapa.

### Verificaciones y deuda externa

No se creó ni aplicó migración en esta etapa. La medición sintética local dio 26–43/94–220/417–548 ms para estadísticas con 1.000/10.000/50.000 opiniones en dos ejecuciones; CSV de 1.000/10.000 filas, 4–6/25–41 ms. La consulta SQL con 50.000 opiniones requiere una base local de pruebas. La revisión visual inicial se bloqueó por falta de sesión administrativa; después se realizó con una sesión local. El historial de migraciones antiguas no arranca limpio en `20260728190000_trazabilidad_prestamos`; la prueba de capacidad productiva, el lint general y Turbopack en Windows conservan los problemas ajenos al módulo registrados en las etapas previas. No se silenciaron esas fallas.

La sesión administrativa local permitió inspeccionar resumen, filtros, bandeja y detalle en el navegador. En 390 px el cajón de detalle quedaba demasiado estrecho; `page.module.css` fija su ancho al viewport y evita que el grid móvil imponga anchos mínimos. Se verificó visualmente el detalle corregido. La única reseña disponible carece de caso y compensaciones, por lo que esos formularios y sus estados reales aún no pudieron inspeccionarse sin crear datos de prueba.

## Etapa 4: mejora continua

La migración independiente `20261210120000_voz_cliente_mejora_continua` amplía oportunidades con versión optimista, origen, dimensión, causa, reincidencia y riesgo alimentario. Agrega acciones, evaluaciones de efectividad, eventos cronológicos, ejecuciones del detector y vínculo de varios errores confirmados por oportunidad. `VozCaso.productoAfectado` permite una dimensión de producto sólo cuando un gestor lo identificó expresamente; nunca se atribuyen automáticamente todos los productos del pedido. Se aplicó a la base configurada el 2026-12-10 tras verificar respaldos completos JSON y `pg_dump` de `public` y `crm`.

El detector (`lib/voz-cliente/recurrencias.ts`) lee reseñas en PostgreSQL dentro de una ventana móvil configurable (3 opiniones distintas en 7 días por defecto). Considera categorías distintas de `ninguno`, aspectos de 1–2 estrellas y el inconveniente clasificado por un gestor en un caso; deja el origen de la señal en el evento. Una categoría conserva su referencia original y se agrupa entre versiones mediante identidad semántica explícita o combinación normalizada de jerarquía, código y nombre. Un cambio de significado no se fusiona por compartir código. La clave SHA-256 de señal, dimensión y valor cuenta cada opinión una vez. `claveActiva` única y bloqueo asesor transaccional PostgreSQL evitan duplicados concurrentes. Una cerrada no se reabre automáticamente; nuevas opiniones posteriores deben volver a cumplir el umbral dentro de la ventana de reincidencia. Las incidencias nuevas se vinculan a una oportunidad activa aunque estén por debajo del umbral.

`instrumentation.ts` inicia un worker cada cinco minutos para comprobar si transcurrió la frecuencia configurada; `VOZ_RECURRENCIAS_AUTO=false` lo desactiva. La ejecución manual y la consulta de las últimas veinte corridas están en `/api/voz-cliente/recurrencias`. Cada corrida guarda inicio, fin, origen, estado, error y conteos. No se ejecuta desde el formulario público ni desde cada lectura del panel.

La pestaña Oportunidades expone indicadores globales, filtros, paginación SQL, creación manual, detalle sin datos de contacto, evidencias, análisis de causa, múltiples acciones, evaluación, vínculo con Diario e historial. Los cambios usan `version` y eventos dentro de transacciones. La evaluación compara períodos definidos por el gestor con denominadores de opiniones del mismo alcance, calcula incidencias por cada 100 opiniones, puntos y variación relativa sólo cuando la tasa inicial no es cero. Exige muestra mínima y períodos de igual duración para resultados distintos de evidencia insuficiente; nunca cierra automáticamente. La desvinculación de una opinión conserva su respuesta original.

Las alertas de `/api/voz-cliente/casos` se separaron del período estadístico: incluyen categorías de disconformidad aunque la calificación general sea positiva, reseñas sin revisar, riesgo alimentario y casos pendientes antiguos. Devuelven total real además de la página y conteos de seguimiento, plazo y asignación. `/api/voz-cliente/oportunidades/resumen` devuelve vencimientos y obligaciones globales. Las exportaciones CSV de oportunidades, acciones y efectividad usan el escape de fórmulas existente, filtros y permiso de Oportunidades; no incluyen datos de contacto.

Endpoints nuevos: `GET/POST /api/voz-cliente/oportunidades`, `GET/PATCH /api/voz-cliente/oportunidades/[id]`, `POST /api/voz-cliente/oportunidades/[id]/acciones`, `/evidencias`, `/evaluaciones` y `/diario`, `GET /api/voz-cliente/oportunidades/resumen`, `/exportar`, `GET/POST /api/voz-cliente/recurrencias`. El vínculo con Diario exige `permisoVozOportunidades` y `permisoDiarioErrores`, confirmación expresa y validación del registro existente o nuevo. Las demás rutas exigen `permisoVozOportunidades`; casos conserva `permisoVozCasos`. ADMIN mantiene acceso total; no se conceden permisos nuevos.

Antes de desplegar: verificar un respaldo completo reciente de la base de destino y aplicar allí la migración con autorización. No activar el worker contra un esquema anterior. La etapa 5 y las invitaciones continúan fuera de este cambio.
Para oportunidades detectadas por producto, no existe denominador confiable de todas las opiniones sobre ese producto: la evaluación queda en `EVIDENCIA_INSUFICIENTE` hasta incorporar una fuente explícita y comparable. No se divide por ventas ni se infiere el producto a partir de la fotografía completa del pedido.

### Verificación de esta entrega

`prisma validate`, `prisma generate`, `tsc --noEmit`, lint dirigido y `npm run build -- --webpack` pasaron. La suite completa dio 662/663; falla la prueba preexistente `lib/reportes/capacidad-productiva.test.ts` sobre «Nota libre», ajena a Voz del cliente. Las pruebas dirigidas de Voz del cliente y permisos dieron 17/17.

Docker Desktop funcionó con la autorización de ejecución local. En PostgreSQL 17 aislado (`127.0.0.1:55433`, base `voz_stage4_baseline`) se construyó el esquema anterior y se aplicó sólo la migración nueva con `prisma db execute`; `prisma migrate diff` confirmó que no quedaron diferencias estructurales. La integración `scripts/verificar_voz_stage4.ts` pasó con reseñas ficticias: umbral, detección concurrente, deduplicación, reincidencia posterior al cierre, creación manual, acción, auditoría y conflicto de versión. El historial completo de migraciones del repositorio sigue fallando al partir de una base vacía en `20260728190000_trazabilidad_prestamos` por la tabla `prestamos_empleados`; esto no proviene de la migración de Etapa 4 y debe resolverse antes de prometer instalaciones nuevas desde cero.

Se revisaron en navegador local el panel y el detalle de oportunidades, la bandeja de casos y el diseño de 390 px con datos ficticios en esa base aislada. Capturas: [oportunidades](assets/voz-stage4-oportunidades.jpg), [detalle](assets/voz-stage4-detalle.jpg), [caso](assets/voz-stage4-caso.jpg) y [móvil](assets/voz-stage4-mobile.jpg).

El 2026-12-10 se generó y verificó un respaldo JSON consistente de 132 tablas y 299.281 registros, y un `pg_dump` restaurable de ambos esquemas (catálogo y descompresión íntegra comprobados). `prisma migrate status` mostró sólo la migración de esta etapa pendiente, además de dos entradas históricas de CRM en la tabla del ERP. `npm run db:deploy` aplicó `20261210120000_voz_cliente_mejora_continua` correctamente. El commit `607897f` se publicó en `main`; Railway confirmó el despliegue exitoso del ERP y del CRM y el endpoint nuevo respondió HTTP 401 JSON sin sesión.

## Etapa 4.1: consolidación de mejora continua (lista para revisión)

La revisión estática confirmó que la Etapa 4 medía sólo las opiniones vinculadas a la oportunidad. Ahora cada evaluación aplica una señal semántica reproducible sobre todas las opiniones del período y del alcance, cuenta IDs distintos y conserva el criterio, filtros, muestra mínima, seguimiento y versión en la fila histórica. Oportunidades manuales pueden elegir categoría, aspecto o señal de posible riesgo alimentario; sin criterio verificable se registra evidencia insuficiente. Cambiar la configuración después no reinterpreta evaluaciones guardadas.

El detector agrupa por identidad de señal y conserva una oportunidad principal por señal. Dimensiones de sucursal, modalidad, canal y producto se guardan como dimensiones relacionadas en los eventos y las oportunidades existentes no se borran ni fusionan automáticamente. Un operador puede consolidar manualmente oportunidades abiertas. La consolidación copia evidencias admisibles a la principal, mantiene acciones y evaluaciones de la secundaria, que queda marcada como relacionada, y usa control de versión transaccional.

Una reseña de riesgo alimentario crea una señal `R:INOCUIDAD` con umbral uno y prioridad crítica para atención inmediata. Las otras categorías de esa opinión no heredan esa prioridad. El detector actualiza prioridad y bandera al recibir evidencia crítica posterior. La señal sólo indica que hay que investigar; no declara contaminación, intoxicación, culpabilidad ni lote afectado.

Desvincular una opinión crea una exclusión durable con motivo, actor y fecha. La ejecución automática la respeta; un usuario puede revertirla con motivo, actor y fecha, y el evento original permanece. Una opinión excluida no se vuelve a vincular automáticamente.

El backend impide cerrar con evaluación pendiente, no efectiva o desactualizada, y requiere conclusión vigente y acciones ejecutadas o canceladas justificadamente. Un cierre parcial o por falta de evidencia requiere justificación. Un resultado no efectivo devuelve el caso a análisis. Las acciones y evidencias no se modifican cuando la oportunidad está cerrada; primero debe reabrirse con motivo. Fechas de inicio y vencimiento se validan.

La vinculación al Diario exige ambos permisos y confirmación. El panel permite buscar opiniones sin exponer comentarios a quien no posee permiso de lectura, buscar errores relacionados por fecha, área o texto y seleccionar áreas y registros por nombre. Antes de crear un error el servidor advierte sobre coincidencias; el usuario puede reutilizar una coincidencia o confirmar que se trata de otro incidente. La asociación es transaccional y auditada.

Las ventanas general y de reincidencia se consultan por separado. La segunda puede ser mayor que la primera y sólo incluye opiniones posteriores al cierre previo. La última incidencia refleja la fecha real de evidencia nueva. El resumen excluye acciones abiertas de oportunidades cerradas, usa un horizonte configurable de vencimiento próximo (3 días por defecto), y calcula efectividad sobre la evaluación vigente por oportunidad con denominador de oportunidades. Los filtros de riesgos ofrecen acceso directo sin depender del resto de filtros.

El worker toma el advisory lock dentro de la transacción que consulta y escribe, recupera ejecuciones interrumpidas, evalúa la frecuencia al iniciar y durante el ciclo periódico, y registra errores sin texto de entrada. Varias instancias comparten el lock PostgreSQL; el formulario público no espera al detector.

### Verificación de Etapa 4.1

La migración independiente `20261210180000_voz_cliente_consolidacion` agrega el criterio congelado de medición, identidad de señal, relación principal/secundaria y exclusiones auditadas. Se aplicó a PostgreSQL 17 aislado; `prisma migrate diff` no detectó diferencias. No se aplicó a producción ni se habilitaron formularios.

Pasaron Prisma validate/generate, TypeScript, lint dirigido (una advertencia menor por variable de prueba no usada), build Webpack, 15 pruebas unitarias/permisos y `scripts/verificar_voz_stage41.ts` con casos de señal no vinculada, sucursales, inocuidad, exclusiones/reversas, ventanas distintas, cierres, candidatos del Diario y consolidación concurrente. La prueba simultánea incluye un rechazo por serialización que es esperado: sólo una fusión gana. La suite general no se repitió en esta etapa.

La migración y el código quedan listos para revisar. Antes de aplicar a producción, generar y verificar un respaldo completo reciente y obtener autorización expresa de producción. La Etapa 5 sigue pendiente de aprobación.

### Correcciones puntuales de Etapa 4.1 (10-12-2026)

- `riesgoAlimentario` se crea y actualiza sólo para la señal `R:INOCUIDAD`. Las actualizaciones de categorías/aspectos no propagan ni borran accidentalmente banderas/prioridades preexistentes.
- La detección activa ya no descarta una reseña por tener `createdAt` anterior al de la oportunidad. Acepta clasificaciones tardías dentro de `recurrenciaDias`; para ciclos con cierre previo exige además que la reseña sea posterior a `cerradaAt`, y conserva las exclusiones activas. Las opiniones fuera de las ventanas cargadas no se consideran.
- La prueba de integración reprodujo grupos GENERAL/SUCURSAL/MODALIDAD inicialmente equivalentes, divergencia posterior de sus conjuntos de opiniones y dos ejecuciones repetidas. El conjunto de la oportunidad principal permaneció completo y no se crearon oportunidades duplicadas; no hizo falta cambiar la consolidación.
- `VozEvaluacionOportunidad.medicionDisponible` y la migración aditiva `20261210190000_voz_cliente_medicion_disponible` separan “sin criterio verificable” de una tasa real de cero. La migración usa `DEFAULT true` y marca `false` únicamente las evaluaciones históricas con criterio SQL/JSON nulo; mantiene intactos sus valores, conclusiones y resultados. Las evaluaciones nuevas sin criterio guardan `false`, tasas nulas y se muestran como N/D. Sólo pueden registrarse como `EVIDENCIA_INSUFICIENTE` según la validación existente.

#### Validaciones de esta corrección

`prisma validate`, `prisma generate`, `tsc --noEmit`, lint dirigido y las 15 pruebas unitarias de recurrencias/oportunidades pasaron. `scripts/verificar_voz_stage41.ts` pasó sobre PostgreSQL 17 aislado: cubre creación y actualización del indicador de riesgo, clasificación tardía dentro de ventana, exclusión por cierre anterior, grupos consolidados estables, N/D frente a cero medible, y conserva los demás casos de Etapa 4.1. La prueba concurrente registra un rechazo serializable esperado para que sólo una consolidación gane.

La suite general se ejecutó completa: 670/671 pruebas pasaron. La única falla fue la existente `lib/reportes/capacidad-productiva.test.ts`, prueba “cuenta sólo el bloque válido tras una nota libre y deja incidencia” (no encuentra la incidencia «Nota libre»); no pertenece a Voz del cliente ni se modificó.

La migración aditiva se ejecutó manualmente únicamente contra `127.0.0.1:55433/voz_stage4_baseline`, que contenía el esquema previo y no tenía la columna nueva. Esa base de pruebas no tiene un historial `_prisma_migrations` alineado (Prisma informa las migraciones del repositorio como pendientes); por eso se ejecutó y verificó sólo el SQL aditivo y no `migrate deploy`, que intentaría aplicar la cadena histórica completa. No se aplicó a producción ni se desplegó. La rama de trabajo sigue siendo `codex/voz-cliente-etapa-4-1`; esta entrega no avanza a Etapa 5.

## Etapa 5.1 — Lectura de pedidos externos

Se reutilizan `descargarHoja` y las configuraciones que consume el reporte conjunto. La consulta de Voz del cliente mantiene una caché por fuente de dos minutos y comparte las descargas simultáneas dentro de la misma instancia. Google entrega CSV completos. Los filtros y la paginación se aplican localmente, con 31 días como máximo y hasta 100 resultados por página.

| Hoja | Configuración | Campos leídos |
|---|---|---|
| Pedidos_comunes | Integración de Caja, hoja configurada por nombre (gid predeterminado 0) | ID, Fecha/Hora, Fecha Entrega, Ubicación, Modalidad, Estado, Nombre o Cliente. Apellido, Teléfono, Producto, Cantidad y Canal si el encabezado existe. |
| Pedidos_online | Configuración Pedidos Online Excel (gid predeterminado 312758352) | ID, Fecha/Hora, Fecha Entrega, Nombre, Apellido, Teléfono, Producto, Cantidad, Ubicación, Modalidad y Estado. Canal sólo si figura explícitamente. |

La lectura se basa en los encabezados y consumidores existentes en el repositorio. El contrato exige un único encabezado ID y Fecha/Hora. Dirección, precio, pago, observaciones, chofer y turno quedan fuera de la consulta. No se infiere un canal por el nombre de la hoja ni se considera entregado un pedido por su fecha prevista. Ubicación representa el texto de origen, puede indicar una fábrica o un local y no identifica por sí sola sede comercial, de retiro o de producción. El filtro de sucursal opera sobre ese texto. Cantidad conserva el total numérico de origen y los paquetes se desglosan si el intérprete existente los puede reconciliar.

La identidad persistida es spreadsheet + hoja lógica + ID textual. El número de fila se omite. Cualquier ID repetido en el conjunto de fuentes se bloquea de forma conservadora, aunque las filas parezcan iguales. Las filas sin ID se cuentan y se excluyen. Una fecha de compra inválida impide capturar. No existe una clave común confirmada para detectar el mismo pedido con IDs diferentes, ni una garantía contra la reutilización de IDs en origen.

**Contrato para 5.2.** `POST /api/voz-cliente/invitaciones/pedidos`, con sesión y permiso Gestión de invitaciones. JSON con `desde` y `hasta` (YYYY-MM-DD), opcionalmente `campoFecha` (compra por defecto o entrega), `sucursal`, `referencia` exacta, `canal`, `modalidad` (RETIRO o DELIVERY), `contacto`, `pagina` y `limite`. Se permite búsqueda de contacto a gestores de invitaciones y el resultado no devuelve nombre ni teléfono. La respuesta incluye `pedidos`, `total`, `pagina`, `limite`, `parcial` y `fuentes` con disponibilidad y contador de filas sin ID. Cero resultados con ambas fuentes disponibles es un éxito. Una sola fuente disponible devuelve resultados parciales con `vinculable: false`. Si ambas fallan, devuelve 503.

La consulta no escribe en PostgreSQL. El servicio interno de fotografía recupera primero la copia existente. Para crear una, relee ambas fuentes y guarda la referencia, fechas locales, ubicación de origen, modalidad, canal, productos y cantidades, estado, huella y momento de captura en `VozPedidoExterno`. La clave única y el upsert sin actualización preservan la primera captura. No se copian datos de contacto ni se requiere una entrada Pedido del ERP. No se necesita migración.

El CSV de efectividad muestra N/D para incidencias, tasas y variaciones cuando no hay medición. El CSV de acciones incorpora acciones de secundarias consolidadas, identifica su oportunidad de origen y deduplica por ID de acción.

La etapa 5.2 deberá conectar la selección con la emisión autorizada de invitaciones y validar allí el estado explícito del pedido y el uso de contacto. Las pruebas de esta etapa usan CSV ficticios y persistencia simulada.

Validación local: TypeScript y lint dirigido aprobados. Las 50 pruebas del módulo Voz del cliente pasaron.

## Etapa 5.2 — Invitaciones individuales

La consulta separa fallas de configuración y lectura. Devuelve bloqueo por fuente indisponible, ID ambiguo, fecha inválida, cancelación o estado pendiente/no reconocido. El servidor vuelve a leer ambas hojas antes de emitir. La versión es un HMAC de los datos relevantes y el contacto, usando VOZ_PEDIDOS_SECRET o NEXTAUTH_SECRET. Una modificación exige volver a consultar. No hay garantía de detectar IDs reutilizados ni el mismo pedido con IDs distintos.

La correspondencia de Caja con un local activo permite asociar la sede operativa al pedido. El texto original se conserva y no se convierte por inferencia en sede de producción o retiro. Si no hay una asociación confirmada, el formulario vinculado y los reportes admiten ubicación sin ID.

GET /api/voz-cliente/invitaciones lista las últimas 100 invitaciones. POST en esa ruta recibe la referencia, versión, confirmación de entrega y opción explícita de reemitir. PATCH recibe id y REVOCAR (con motivo) o MARCAR_ENVIADA. Las tres operaciones requieren sesión y Gestión de invitaciones. La pestaña incluye filtros, revisión, mensaje editable y copia manual. WhatsApp se ofrece sólo a ADMIN con VOZ_WHATSAPP_MANUAL=true, confirmación explícita de autorización para ese contacto y número móvil argentino internacional válido. La opción permanece apagada por defecto.

Sólo Entregado es evidencia positiva de la fuente. Para un estado ausente o explícitamente desconocido se exige confirmación auditada. Se comprueba que haya formulario publicado y que esté habilitada la modalidad vinculada. La fotografía y la invitación se escriben juntas. Un bloqueo de fila y la transacción serializable controlan duplicados. El enlace contiene un token aleatorio de 256 bits y la base sólo guarda su hash. Se muestra al crear. Si se pierde, revocar y reemitir es la recuperación manual, siempre que el pedido no tenga respuesta. La vigencia usa la configuración existente (7 días por defecto). Copiar o abrir WhatsApp no registra envío. El formulario y su consumo atómico usan PostgreSQL, independiente de Sheets. La fecha de respuesta queda en la invitación. No se requiere migración.

La integración aislada usa pedidos sintéticos y verifica generación concurrente, hash, fotografía, vencimiento, reemisión y consumo concurrente del formulario. No se dispone de capturas autenticadas de esta etapa.

Validaciones locales: 51 pruebas de Voz del cliente, lint dirigido, TypeScript, build Webpack e integración PostgreSQL aislada.

### Cierre de observaciones de la etapa 5.2

La reemisión compara, dentro de la transacción, la huella existente y los datos de la primera fotografía contra el pedido revalidado. Si la huella falta o hay diferencias en fechas, ubicación, canal, modalidad, estado o productos, devuelve HTTP 409 con FOTOGRAFIA_NO_COINCIDE y solicita revisión administrativa. La fotografía y el enlace anterior conservan su estado. Un ID reutilizado con diferencias observables se bloquea. Si la fuente reutiliza un ID con los mismos datos comparados, no hay forma de distinguirlo; la fotografía no conserva datos de contacto.

La asociación de Caja se usa únicamente cuando hay una correspondencia exacta con un local activo. Si hay cero o más de una, el ID de ubicación queda vacío. El texto original no se usa para inferir la sede comercial, de retiro ni de producción.

El panel asocia enlace, mensaje editable y teléfono autorizado al ID de invitación. Limpia el conjunto al revocarla o vencer y lo reemplaza al emitir otro enlace. Al recuperar el foco, comprueba el estado de la invitación y retira el conjunto si ya no figura vigente.

Lint dirigido y las 54 pruebas del módulo pasaron. La integración PostgreSQL aislada verificó reemisión bloqueada por cambios, fotografía intacta, confirmación manual auditada, revocación administrativa y rechazo 410 del token revocado, además de emisión y consumo concurrentes. Los conflictos de serialización de las pruebas concurrentes fueron manejados por el flujo existente. No se requiere migración.

TypeScript (tsc --noEmit) y build de producción con Webpack completados correctamente.

## Etapa 5.3 — Enlaces generales y QR

La pestaña Invitaciones separa las invitaciones individuales de los enlaces reutilizables. GET y POST /api/voz-cliente/invitaciones/enlaces listan y guardan; GET /api/voz-cliente/invitaciones/enlaces/qr genera PNG o SVG por ID. Las tres operaciones exigen sesión y Gestión de invitaciones. POST edita con ID y versión, y requiere motivo al cambiar el estado. Las escrituras y los eventos de auditoría son transaccionales.

VozEnlaceGeneral conserva el código de 256 bits, estado, vencimiento, sede, creador y fecha. La migración 20261210200000_voz_enlaces_generales añade nombre, descripción, origen, campaña y versión para concurrencia. Los registros anteriores reciben nombre y origen predeterminados. Código, sucursal, origen y campaña son inmutables para preservar atribución; un cambio requiere un enlace nuevo. Desactivar conserva el registro y sus opiniones. El vencimiento por fecha opera al terminar el día argentino.

El formulario /opinion/e/[codigo] sigue usando la versión vigente publicada al abrir y la versión firmada al enviar. Revalida estado, vencimiento y sede habilitada; toma un bloqueo compartido de fila al guardar. Conserva rate limiting e idempotencia. Cada respuesta queda como LIBRE con su enlace y sin referencia a pedidos. Una sede fija debe ser un local activo y habilitado en el formulario; sin sede fija se aplica la selección vigente.

VOZ_URL_PUBLICA debe contener el origen HTTPS canónico del ERP, sin ruta ni credenciales. Si falta, la administración informa el problema y no genera QR. La descarga no usa encabezados de la solicitud para determinar el dominio. Se agregó qrcode porque el proyecto carecía de generador local. Produce PNG de 1200 px y SVG con margen de cuatro módulos y corrección M. jsqr y pngjs se usan sólo para decodificar el archivo en pruebas. El panel permite previsualizar, copiar, descargar e imprimir formatos de mostrador y packaging con logo y colores del ERP.

La migración se comprobó con su SQL únicamente en PostgreSQL aislado. Se usaron códigos y opiniones ficticios. No se obtuvieron capturas autenticadas en esta entrega.

Validación aprobada: TypeScript, lint dirigido, 56/56 pruebas del módulo, decodificación real del PNG a su URL original, integración PostgreSQL aislada (enlaces generales e invitaciones individuales) y build Webpack.

## Etapa 5.4 — Gestión y estadísticas

La bandeja y sus CSV se consultan en GET /api/voz-cliente/invitaciones/gestion. GET /api/voz-cliente/invitaciones/[id] devuelve estado efectivo y eventos auditados sin recuperar el token. La bandeja usa páginas de 25 y filtros por fechas argentinas (hasta 366 días), sede, estado, hoja, canal, modalidad, referencia, generador, envío y vencimiento. Los filtros rápidos incluyen próximos tres días. GET de enlaces generales también pagina de a 25 y filtra por nombre, sede, origen y estado. Todos requieren Gestión de invitaciones y las respuestas exitosas usan private, no-store.

La cohorte se define por generación dentro del período y por los filtros de la bandeja. Tasa sobre generadas = respondidas de la cohorte / generadas. Tasa sobre enviadas = respondidas con envío confirmado / total con envío confirmado de la cohorte. Un denominador cero se presenta como N/D. Una respuesta no confirma el envío. Se cuentan reemisiones por auditoría y pedidos únicos por referencia persistida. Los estados efectivos se consultan a la fecha actual; algunos indicadores se superponen. La actividad global cuenta por separado los eventos ocurridos en el período, aunque provengan de otras cohortes. Promedios y medianas usan segundos en API/CSV y horas en el panel. Cada reloj excluye cronologías inválidas y muestra su muestra.

El rendimiento de enlaces incluye los que no recibieron opiniones. La evolución diaria y los grupos por sede, atribución, origen y campaña se calculan en PostgreSQL. Se distinguen libres sin enlace, libres por enlace e invitaciones vinculadas. Las estadísticas de opiniones usan fecha y sede, y los filtros propios de una invitación no se aplican a opiniones generales. El panel muestra hasta 100 grupos y 100 enlaces ordenados por participación; los CSV admiten hasta 10.000 filas y protegen contra fórmulas. No estiman conversión ni alcance de QR. No se agregaron índices ni migraciones.

VOZ_URL_PUBLICA se exige antes de emitir una invitación individual. Copiar el mensaje o abrir WhatsApp consulta vigencia por ID. La copia, descarga e impresión de QR vuelven a comprobar disponibilidad en servidor. La vista administrativa muestra motivos aun cuando no se puede distribuir. La recepción bloquea y comprueba configuración y sede en la transacción. En invitaciones se conserva la sede fotografiada si sigue siendo un local activo.

Validación: 58 pruebas del módulo aprobadas. Suite general: 683/684; persiste la falla ajena en capacidad-productiva.test.ts (Nota libre). Integraciones 5.4, 5.3 y 5.2 aprobadas en PostgreSQL aislado con datos ficticios. No hubo captura autenticada disponible. Etapa 6 queda fuera de esta entrega.

TypeScript, lint dirigido y build Webpack completos, con 236 páginas estáticas generadas.

### Cierre de observaciones 5.4

Período de generación, sede fotografiada, fuente, canal y modalidad se aplican a cohorte y bandeja. Referencia, generador, estado, envío confirmado y vencimiento sólo filtran bandeja y su CSV. El total de bandeja es independiente del total de cohorte. La actividad es global por fecha de evento y respeta sólo el período.

La comparación por sucursal y su CSV usan la sede histórica del pedido para métricas de invitaciones y la sede registrada en la opinión para opiniones por enlace. Incluyen locales habilitados sin actividad y el grupo sin identificación. El total se calcula directamente sobre la cohorte mediante GROUPING SETS, con pedidos distintos y tasas sobre sus denominadores propios. Los informes de opiniones usan fecha de respuesta y sede registrada. El rendimiento de un enlace distingue sede fija y sede registrada, incluso en enlaces institucionales que reciben respuestas de varios locales. Los resultados limitados muestran cantidad visible, total de grupos y total de opiniones previo al límite. Los CSV conservan su límite general de 10.000 filas.

El historial muestra motivo, invitación anterior y confirmación administrativa cuando están registrados, junto con actor y fecha.

Validación del cierre: TypeScript, lint dirigido, 58/58 pruebas del módulo, integración aislada con 102 grupos ficticios y build Webpack aprobados.

### Auditoría 6.1

Las APIs verifican empleado activo y limitan los cuerpos JSON por bytes. El CSV de sucursales presenta N/D y los CSV agrupados omiten totales globales repetidos. Ver docs/auditorias/voz-cliente-etapa-6-1.md.

### Auditoría 6.2

Las escrituras con cuerpo requieren JSON acotado y comprueban Origin cuando está presente contra NEXTAUTH_URL y VOZ_URL_PUBLICA. Las APIs recalculan permisos desde la base y rechazan si no pueden verificarlos. Los resultados locales y sus límites están en docs/auditorias/voz-cliente-etapa-6-2.md.

### Rendimiento 6.2.1

La consulta de cohortes deduplica las reemisiones antes de unirlas. El CSV de invitaciones sólo ejecuta el listado acotado. La vista previa del QR usa SVG y mantiene la validación de disponibilidad. Ver docs/auditorias/voz-cliente-etapa-6-2-1.md.

La API de gestión admite seccion para cargar bandeja, resumen, sucursales, estadísticas o sedes en forma independiente. Las colas limitan el trabajo y la espera por proceso. Ver docs/auditorias/voz-cliente-etapa-6-2-2.md.

### Validación operativa 6.2.3

Refresco por sección, sólo con pestaña visible. La bandeja usa un minuto y las estadísticas cinco minutos. Actualizar y Reintentar actúan sobre su sección. Ver docs/auditorias/voz-cliente-etapa-6-2-3.md.

### Incidencias 6.2.4

La recepción vinculada aplica espera progresiva ante serialización. Las consultas de clasificación usan SET LOCAL jit=off. Ver docs/auditorias/voz-cliente-etapa-6-2-4.md.

### Cierre de seguridad 6.2.5

La autorización de Voz del cliente centraliza la consulta de permisos vigentes y devuelve 503 ante una falla de esa consulta. La integridad se comprobó en una base local limpia. Las simulaciones de fuentes externas bloquean nuevas capturas cuando no se puede verificar el pedido y conservan las lecturas disponibles. Ver docs/auditorias/voz-cliente-etapa-6-2-5.md.

### Experiencia de usuario 6.3

La validación visual local usa PostgreSQL aislado (`voz_stage63_local`) y datos sintéticos. Se conservaron las 15 preguntas y 19 categorías del formulario inicial, con modalidad antes de sucursal: Retiro permite elegir local y Delivery no muestra selector de sucursal. El formulario y el panel mantienen foco visible, tipografía de identidad con alternativas seguras y comportamiento responsive; en móvil los botones de modalidad y textos largos se ajustan al ancho disponible.

La corrección 6.3.1 agrega viewport móvil explícito, nombres diferenciados para archivos QR de prueba, sanitización del conflicto de serialización público y un preparador local que no imprime secretos. La captura anterior del desborde se conserva como evidencia; el cierre visual queda pendiente hasta repetir capturas y mediciones con navegador real. Ver `docs/auditorias/voz-cliente-etapa-6-3-1.md`.

La etapa 6.3.2 validó Docker/PostgreSQL local, consumo real, reejecución idempotente, estados expirado/revocado, configuración manual y nueve diagnósticos de integridad. El cierre UX-004/005 sigue bloqueado porque el navegador del agente no pudo alcanzar localhost y Edge headless no produjo capturas. Ver `docs/auditorias/voz-cliente-etapa-6-3-2.md`.

Los enlaces generales pueden generar en desarrollo un QR de prueba con `VOZ_LOCAL_QR=true` únicamente para localhost o redes privadas. La URL y el material imprimible muestran `PRUEBA — NO DISTRIBUIR`; producción continúa exigiendo el origen HTTPS canónico. No se enviaron invitaciones ni comunicaciones reales. Las capturas y el detalle de validación están en `docs/auditorias/voz-cliente-etapa-6-3.md`.
### Preparación técnica 6.4.1

La candidata se trabaja en `codex/voz-cliente-etapa-6-4`, a partir del cierre 6.3.2. La corrección UX-014 conserva el `viewBox` original dentro de un SVG anidado de 1200×1200, mantiene el banner `PRUEBA — NO DISTRIBUIR` y fue rasterizada y decodificada correctamente en pruebas. No se habilita producción ni se modifican variables de Railway. La auditoría técnica y sus limitaciones están en `docs/auditorias/voz-cliente-etapa-6-4-1.md`.
### Cierre técnico 6.4.1.1

`pngjs` es dependencia de ejecución porque el endpoint genera PNG local; `jsqr` continúa reservado a pruebas. El detector automático requiere `VOZ_RECURRENCIAS_AUTO=true`; producción debe usar `false` explícito y la ejecución manual mantiene su permiso. El build Webpack y la matriz HTTP aislada de permisos se aprobaron en la candidata. Ver `docs/auditorias/voz-cliente-etapa-6-4-1.md`.
### Historial de preparación y simulación productiva 6.4.x

Los párrafos siguientes son una cronología histórica y deben leerse en el contexto de su fecha. Sus restricciones temporales quedaron superadas por el despliegue productivo verificado el 12/12/2026; se mantienen para trazabilidad y no constituyen bloqueantes operativos vigentes.

Custodia real verificada en la continuación 6.4.3.2: el gerente informó copia externa y descarga; ambas claves coincidieron por SHA-256 y la privada cifrada recuperó un desafío RSA-OAEP/AES-GCM con entrada protegida, sin DPAPI. Se aprobó la recuperación de la clave, no la del nuevo respaldo productivo todavía inexistente. Esperar inicio de ventana y autorizaciones operativas. Ver `docs/auditorias/voz-cliente-etapa-6-4-3-2.md` y su evidencia sanitizada.

Continuación operativa 6.4.3.2: confirmado por inspección visual del gerente el autodeploy de main habilitado y Wait for CI deshabilitado. No hacer push/merge a main durante la preparación. La ventana propuesta del 12/12/2026 21:30–23:30 Argentina requiere confirmación de inicio y autorizaciones operativas; la custodia local/externa se prepara antes, con contraseña protegida y sin subir archivos automáticamente. Ver el checklist actualizado en `docs/auditorias/voz-cliente-etapa-6-4-3-2.md`.

La etapa 6.4.3.2 endurece sólo herramientas: valida host/puerto/base antes de conectar, detecta historial finalizado desconocido/duplicado y tabla ausente, verifica correspondencia de claves y exige marcador COMPLETE. La restauración pg_restore es atómica y pasó una prueba sintética de error post-data sin tablas residuales y otra positiva. No modifica el ERP ni opera producción. Custodia real, fecha, autodeploy y autorización operativa están pendientes; merge y despliegue requieren autorización independiente. Ver `docs/auditorias/voz-cliente-etapa-6-4-3-2.md`.

La preparación 6.4.3.1 comprobó recepción HTTP anónima (sin cookies) y bloqueo de emisión por caídas parcial/total para un pedido válido que no tenía invitación ni snapshot. No cambió código funcional ni se ejecutó ninguna operación productiva. El preflight incluye chequeo de migraciones exclusivamente de lectura y un mecanismo manual de respaldo AES-GCM con recuperación RSA/PKCS#8 cifrada independiente de DPAPI. La clave real, custodia externa, backup nuevo y restauración real siguen sujetos a autorización de ventana. Ver `docs/auditorias/voz-cliente-etapa-6-4-3-1.md`; no habilita avance a 6.4.3.2.

El cierre 6.4.2.5 reemplaza el NO-GO previo de las incidencias específicas: diez carreras HTTP de consolidación terminan 200/409 con bloqueos ordenados; el recorrido de emisión, contexto y recepción se probó mediante controladores reales con fetch simulado sólo en el runner. La consolidación completa es irreversible y requiere confirmación; las reversas de la especificación original corresponden a exclusiones de evidencias. Los CSV ahora usan `informe` para seleccionar el reporte y conservan `tipo=LIBRE/VINCULADA`, admitiendo URLs antiguas. Diez variantes de filtros coinciden con pantalla y estadísticas. Build, TypeScript, lint y suite Voz pasan; se conserva la falla ERP histórica. Ver `docs/auditorias/voz-cliente-etapa-6-4-2-5.md`. No se autoriza despliegue ni avance a 6.4.3 sin auditoría independiente y aprobación del gerente.

El cierre 6.4.2.4 incorpora escrituras HTTP válidas con permisos, privacidad y revocación, carreras concurrentes y cuatro fallos externos con operaciones reales en `voz_stage6423_linux`. Corrige el CSV cuyo `tipo` de informe se confundía con LIBRE/VINCULADA. Build, TypeScript, lint y 63 pruebas Voz pasan; integridad en cero; ERP 688/689 conserva Nota libre histórica. El informe mantiene NO-GO formal por reversa de consolidación ausente, deadlock de consolidaciones opuestas y recorridos HTTP completos pendientes. Ver `docs/auditorias/voz-cliente-etapa-6-4-2-4.md`.

Se verificó un backup cifrado y su restauración en `voz_stage642_restore`. La migración pendiente de enlaces generales se aplicó sólo en esa copia, con integraciones deshabilitadas. El arranque mediante `scripts/start-erp.cjs` respondió correctamente y se detuvo al finalizar. No se modificó producción. Ver `docs/auditorias/voz-cliente-etapa-6-4-2.md`.

La etapa 6.4.2.2 confirmó que el fallo anterior era de credenciales locales (P1000) y validó reversión Windows; ver `docs/auditorias/voz-cliente-etapa-6-4-2-2.md`. La etapa 6.4.2.3 completó instalaciones independientes desde cada lockfile, generación Prisma, builds normales y arranque de ambas versiones en Linux con Node 22.23.5 y OpenSSL 3. Login y consultas funcionaron sobre una base sintética migrada con un enlace existente; PNG y SVG rasterizado decodificaron bajo restricciones productivas. Se conservan caché, dependencias y builds en el contenedor detenido `voz6423-linux`. Las diferencias de infraestructura real de Railway no se certificaron. Ver `docs/auditorias/voz-cliente-etapa-6-4-2-3.md`.
