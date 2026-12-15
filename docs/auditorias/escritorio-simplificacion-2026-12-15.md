# Auditoría de simplificación del escritorio

Revisión del 15 de diciembre de 2026 sobre `codex/escritorio-2`, commit `83cc87f`. Abarca el panel del ERP y Personal. No incluye las páginas públicas, el portal individual de fichado ni el CRM independiente.

## Decisión recomendada

Simplificar primero los recorridos de Logística y Reportes. Conservar las rutas, los permisos y los registros históricos. Revisar Producción V2 con los responsables de fábrica antes de retirarla. La revisión se basó en código y pruebas de catálogo. No se consultaron registros de uso, movimientos, datos de empleados ni producción. La ausencia de un enlace interno no prueba que una pantalla esté en desuso.

## Inventario verificado

Se cruzaron los archivos `page.tsx` versionados bajo `app/(dashboard)` y `app/empleados` con `modulos`, `disponibles` y `moduloPara` de [lib/escritorio.ts](../../lib/escritorio.ts). Para probar el alcance completo del catálogo se usó el perfil ADMIN de sede LOCAL y se reemplazaron los identificadores dinámicos por valores ficticios.

| Cobertura | Cantidad | Interpretación |
|---|---:|---|
| Entradas del catálogo | 61 | 42 rutas distintas y 19 acciones de Personal con el parámetro `open` |
| Páginas en los dos directorios | 56 | 42 directas, 8 secundarias reconocidas y 6 fuera de las ventanas |
| Secundarias reconocidas | 8 | Fichas de órdenes, productos, proveedores, empleados y vehículos, más listado de vehículos, asignaciones y gastos |
| Fuera de ventanas | 6 | Panel raíz, Choferes, redirección histórica de Rutas, Producción V2 y dos rutas de impresión de uniformes |

Las entradas se distribuyen entre Personal (25), Reportes (6), Inventario (5), Sistema (5), Compras (4), Finanzas (4), Producción (4), Ventas (3), Logística (3) y Calidad (2). El número visible depende del usuario y la sede. La lista de Personal comprende seis páginas y 19 acciones. Por eso reducir el número de accesos por sí solo sería una mala medida de simplificación.

## Cambios propuestos por prioridad

| Prioridad | Hallazgo y evidencia | Recomendación | Comprobación antes de cerrar |
|---|---|---|---|
| 1 | [Logística](../../app/(dashboard)/logistica/page.tsx) ofrece enlaces a Repartos, Asignaciones, Flota y Choferes. Los dos primeros niveles repiten el nombre Logística. | Mostrar los destinos directamente en la categoría. Mantener `/logistica` para marcadores y navegación anterior. | Probar perfiles con sólo Logística, sólo Flota, ambos, Personal y ADMIN. Mantener los enlaces de vuelta. |
| 1 | [Choferes](../../app/(dashboard)/logistica/choferes/page.tsx) sale del escritorio. La portada condiciona el enlace a Personal dentro de Flota, mientras [Flota](../../app/(dashboard)/logistica/flota/page.tsx) enlaza desde alertas. La ruta y la consulta se rigen por Logística en [control de acceso](../../lib/access-control.ts). | Resolver por separado quién debe consultar choferes y quién debe administrar licencias antes de promover el acceso. Conservar el criterio más restrictivo del menú actual hasta esa decisión. | Revisar la página, la API y los permisos de documentos. No ampliar permisos al quitar la portada. |
| 2 | [Reportes generales](../../app/(dashboard)/reportes/page.tsx) tiene consultas y configuración propias. También enlaza a los cinco reportes ya disponibles en el menú. | Agrupar Local, Online y Conjunto bajo «Pedidos» dentro de Reportes. Conservar enlaces profundos, filtros y exportaciones. | Contrastar totales y archivos CSV con las mismas fechas y permisos en las tres vistas. |
| 2 | En [Sistema](../../lib/escritorio.ts) aparecen cajas, conexión con Sheets, entregas y stock, y Excel. | Agrupar las tres integraciones bajo «Integraciones» y dejar Sedes y Cajas por sede visibles. Conservar cada configuración y su acceso ADMIN. | Verificar enlaces cruzados sin activar procesos ni modificar destinos de dinero o stock. |
| 3 | [Producción V2](../../app/(dashboard)/produccion-v2/page.tsx) y [Producción](../../app/(dashboard)/produccion/page.tsx) comparten `useProduccionData`. V2 tiene operaciones sobre planificación y lotes y comentarios pendientes en transferencias. No se encontraron enlaces de navegación hacia V2 en el código activo. | Mantener V2 fuera del menú. Comprobar accesos directos y comparar lotes, mermas, planificación, transferencias y descuentos. Si se confirma paridad y falta de uso, sustituir primero la página por una redirección reversible. | Validar en una base aislada con fábrica. Revisar importaciones compartidas antes de retirar componentes. |
| 3 | [Postulaciones](../../app/api/postulaciones/route.ts) usa PruebaPostulante y [Evaluaciones](../../app/api/evaluaciones-candidatos/route.ts) usa CandidatoEvaluacion e invitaciones independientes. | Mantener ambos bajo Selección. Si se elige un único flujo para altas nuevas, preservar consultas, intentos e invitaciones vigentes del anterior. | Definir cuál recibe candidatos nuevos y verificar continuidad de enlaces individuales. |

## Elementos que deben conservarse

- [Rutas históricas](../../app/(dashboard)/logistica/rutas/page.tsx) ya redirige a Repartos. [La API](../../app/api/rutas/route.ts) mantiene lectura y responde 410 a creación y eliminación. [Rendiciones](../../app/api/caja/rendiciones/route.ts) y [reportes de desempeño](../../lib/services/reportes-performance.ts) todavía consultan Ruta.
- Las dos URL de impresión de uniformes conservan compatibilidad con comprobantes anteriores. El [middleware](../../middleware.ts) redirige la variante por entrega. Las impresiones se mantienen fuera de las ventanas operativas.
- El panel raíz conserva indicadores propios. El selector de modo, el menú compacto y el ingreso independiente de empleados permiten seguir usando las pantallas fuera del escritorio.

## Rendimiento y validación propuesta

[Escritorio](../../components/layout/Escritorio.tsx) mantiene los marcos montados al minimizar para conservar las cargas. Ocultar una ventana no garantiza que sus consultas se detengan. El riesgo aumenta al duplicar módulos.

| Pantalla | Intervalo configurado | Consultas por ciclo ordinario |
|---|---:|---:|
| [Producción](../../components/produccion/hooks/useProduccionData.ts) | 15 s | 7 |
| [Caja](../../app/(dashboard)/caja/page.tsx) | 15 s | 6 |
| [Panel](../../app/(dashboard)/page.tsx) | 15 s | 2 |
| [Pedidos online a Excel](../../app/(dashboard)/pedidos-online-excel/page.tsx) | 10 s | 1 |

Si todos completaran cada ciclo sin pausas, una instancia de cada uno sumaría 66 solicitudes por minuto. Es una estimación estática de esas cuatro consultas periódicas. No incluye apertura, reintentos, otras secciones, caché ni actualizaciones por foco.

1. Medir dos minutos con esas pantallas visibles y después minimizadas. Registrar cantidad de solicitudes, memoria y tiempo hasta recuperar datos al restaurar. Usar datos sintéticos.
2. Enviar a cada marco su estado visible o minimizado. Suspender sólo refrescos de lectura no críticos. Mantener guardados, vencimientos, relojes de jornada y procesos de servidor.
3. Al restaurar, actualizar los datos una vez sin borrar filtros ni formularios. Verificar dos ventanas del mismo módulo y errores de conexión. Revalidar saldo y stock en el servidor al confirmar.
4. Comparar las mediciones con el mismo escenario. Revertir la optimización si se pierden cargas o se permite operar sobre datos vencidos.

## Alcance de esta revisión

Este informe no cambia código operativo, permisos, esquema ni datos. El primer cambio recomendado es de navegación. La baja definitiva de funcionalidades requiere identificar responsables y verificar uso real. Cualquier cambio de datos o estructura debe respetar el respaldo y la validación establecidos en AGENTS.md.
