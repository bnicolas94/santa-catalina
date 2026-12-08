# Voz del cliente — Etapa 1 (fundamentos)

## Alcance actual

El dominio vive en el ERP y usa PostgreSQL mediante Prisma. El CRM y el PDV no se modifican. No hay formulario público, panel administrativo definitivo ni envío de WhatsApp en esta etapa. Los formularios libre y vinculado comienzan deshabilitados en la configuración inicial.

La fuente operativa de pedidos externos sigue siendo `Pedidos_comunes` y `Pedidos_online` del Google Sheet. `VozPedidoExterno` conserva una fotografía propia identificada por `(spreadsheetId, hoja, externalId)`; no tiene relación con `Pedido`. El servicio `crearInvitacionParaPedido` admite únicamente una referencia normalizada recibida desde servidor y exige estado `Entregado` explícito. Todavía no hay endpoint de invitaciones ni lectura nueva de Sheets. Las opiniones futuras no dependerán del Sheet para su consulta.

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

El token de invitación usa 256 bits aleatorios y sólo se guarda su hash SHA-256. La emisión serializa por pedido externo y bloquea duplicados vigentes; todavía no se expone a clientes. `VozLimitePublico` y `exigirLimitePublico` preparan un contador atómico por ventana horaria con HMAC de IP, sin almacenar la IP en claro. Las rutas públicas y sus controles de envío pertenecen a la Etapa 2.

## Pendientes

Etapa 2: formulario móvil, endpoints públicos, validación de respuestas por versión, envío único, aplicación del rate limiting y consentimiento de contacto. Las etapas siguientes incorporarán dashboard, casos, oportunidades, lectura de pedidos para invitaciones, QR y vinculación confirmada con Diario de errores. La política de conservación de datos personales debe fijarse antes de habilitar formularios públicos.
