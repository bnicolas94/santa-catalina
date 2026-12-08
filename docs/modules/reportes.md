# Especificaciones Técnicas: Módulo de Reportes

## Reservas de fiestas — demanda por Fecha Entrega

`/reportes/reservas-fiestas` muestra del 21 al 31 de diciembre los pedidos no cancelados de `Pedidos_online` marcados `RESERVA FIESTAS` en Observaciones, con filtros de fecha, modalidad, ubicación, estado y tipo. `GET /api/reportes/reservas-fiestas` requiere `permisoReportes` y reutiliza la lectura cacheada del Sheet. Los paquetes estándar se agrupan por presentación; Elegidos y `Box Premium (N)` se cuentan como paquetes y se desglosan en planchas de ocho por sabor común o Premium. La tabla «Planchas por sabor elegido» agrupa por sabor y despliega fechas de entrega; «Paquetes por presentación» agrupa cada presentación y despliega paquetes y planchas por fecha y ubicación dentro del rango filtrado. Ambas tablas muestran los totales de Villa Elisa y Gutiérrez; las ubicaciones desconocidas quedan visibles como sin clasificar. Los sabores del Box se leen de la línea siguiente a `Box Surtidos Premium (N u.)` en Observaciones. Un paquete puede contener ambos tipos. Las planchas sin sabores verificables y los IDs duplicados, contradictorios o con producto/cantidad no interpretables se informan como incidencias. No usa precios ni fichas técnicas para contar volumen, no modifica stock y aún no concilia con el panel privado de fiestas.

## CAP-004A — Planificación exploratoria de fiestas

`/reportes` → **Capacidad productiva → Planificación de fiestas** permite configurar la campaña de diciembre, dotación y horarios por fecha, y demanda manual por retiro, sucursal, familia y presentación. `POST /api/reportes/planificacion-fiestas` requiere `permisoReportes` y un snapshot CAP-003 propio con Gutiérrez separado. El servicio recupera los parámetros y fuentes fotografiados del escenario, sustituye sus jornadas por las del calendario y llama al motor `calcularProyeccion`. La capacidad comprometible ya incorpora el margen de seguridad; CAP-004 no lo aplica de nuevo. La carga equivalente de cada plancha usa el factor de la familia, mientras el cupo comercial se conserva en planchas físicas. `GET/POST /api/reportes/planificacion-fiestas/planes` lista, consulta y crea versiones inmutables del plan en `PlanificacionFiestas`: copia parámetros y fuentes CAP-003, configuración, resultado, autor, fecha y motivo de nueva versión. Guardar no aprueba ni publica el plan. La nueva migración de Prisma requiere respaldo y despliegue normal antes de usar persistencia; no se aplicó durante el desarrollo.

El motor puro `lib/reportes/planificacion-fiestas.ts` divide la capacidad diaria en hitos de finalización distribuidos dentro del horario hábil y excluye pausas. Cada propuesta o reserva conocida sólo puede asignarse al equipo de su fábrica, antes del retiro y dentro de la ventana exacta de 72 horas (o menor si se configura). Procesa primero reservas conocidas, luego propuestas; las reservas sustituyen planchas físicas del cupo propuesto de la misma fecha y actualizan la carga según el producto real. Intenta reasignar planchas entre franjas cuando compiten por capacidad. Si la búsqueda discreta falla, calcula un flujo máximo **optimista** que permite completar toda la capacidad de una jornada en cualquier momento de su horario. Sólo un déficit en este flujo prueba inviabilidad de capacidad y ventanas; si alcanza, informa «solución no encontrada» sin declarar inviable el plan. Una solución asignada no reutiliza capacidad. Suma producción terminada y resta retiros por minuto para mostrar el pico simultáneo por fábrica y, si hay una capacidad numérica cargada, alerta por exceso. Aún falta modelar cámaras individuales, stock inicial y descartes, y garantizar el mejor mix de cambios de producto.

El escenario inicial usa las jornadas 7/3/5, producción de 20–23 y 26–30, y retiros de 21–24 y 26–31. La vida útil de 72 horas para cualquier paquete y la elaboración de 08:00 a 20:00 fueron confirmadas por operación el 03/12/2026. Las pausas y los horarios exactos de retiro siguen editables; 24 y 31 se toman conservadoramente hasta 13:00 mientras se valida el horario comercial. El panel externo de fiestas usa **un cupo global de planchas por fecha** que suma ambas sucursales, retiro y envío, y cuenta reservas no canceladas; un campo vacío significa sin límite. CAP-004A exporta una propuesta CSV y presenta ese total diario sólo como cifra exploratoria. No escribe en el panel externo, en pedidos, lotes ni stock del ERP.

El panel externo consultado el 03/12/2026 mostraba cero reservas de fiestas y señala que las nuevas llegarán a Pedidos Online. `GET /api/reportes/planificacion-fiestas/reservas` reutiliza la lectura cacheada de la hoja `Pedidos_online` y devuelve **reservas candidatas** sin datos personales: incluye futuros estados no cancelados, excluye cancelados y duplicados, verifica cantidad y presentación, y separa el esfuerzo de los sabores cuando el detalle es completo. Los pedidos con productos no interpretables se informan como incidencia; los Elegidos sin desglose por paquete usan el factor Premium conservador. La interfaz permite importarlas a la simulación, pero la fuente no se marca como conciliada porque aún falta cotejar pedidos y estados con el panel privado cuando existan reservas reales.

Antes de considerar un cupo aprobable faltan: conciliación de estados y reservas reales con la fuente de Pedidos Online, capacidad y ocupación simultánea de cámaras, tiempos de empaque/enfriamiento, horarios confirmados y restricciones de mix para un cupo global. El backend fuerza esos indicadores a pendientes aunque el cliente los envíe como validados. El formulario de prueba mostraba cierre de Año Nuevo el 27/12; operación confirmó cierre para todas las reservas el 20/12. No se sincroniza automáticamente el cupo publicado.

## CAP-003 — Proyección y simulación de capacidad

`/reportes` → **Capacidad productiva → Proyección y escenarios** incorpora un motor puro en `lib/reportes/proyeccion-capacidad.ts`, una API de fuentes `GET /api/reportes/proyeccion-capacidad` y escenarios propios `GET/POST/DELETE /api/reportes/proyeccion-capacidad/escenarios`. Requieren `permisoReportes`; productividad manual, factor histórico manual y validación de factores distintos de 1 requieren ADMIN. Los escenarios guardados son snapshots en `EscenarioCapacidadProductiva`: parámetros, indicadores agregados de origen, resultado, actor y fecha. Recalcular crea una simulación nueva; no reescribe un snapshot. CAP-003 no modifica stock, pedidos, legajos, fichadas ni horarios reales. La migración debe aplicarse tras el respaldo normal, nunca automáticamente durante el desarrollo.

**Decisión operativa del 03/12/2026:** CAP-002 sólo mide horas de Gutiérrez por fábrica completa. Por eso CAP-003 usa una única productividad histórica para Gutiérrez, que reúne estándar y personalizados. Los equipos separados se pueden simular con dotación 7/3 como referencia editable, pero ambos necesitan productividad manual justificada por ADMIN. Villa Elisa usa productividad indirecta semanal. La dotación 10/5 y el reparto 7/3 son supuestos de escenario, no reconstrucción histórica. Mientras la dotación de CAP-002 no esté validada, el simulador no produce una capacidad histórica numérica automáticamente.

La fórmula base por jornada es `P × (HN + HE × E)`. `E` es eficiencia extra supuesta, no rendimiento medido ni recargo salarial. Para ajustar complejidad, CAP-001 ahora expone `composicionDiaria`; se usa sólo en las observaciones comparables de CAP-002. `factor histórico = Σ(participación histórica × factor familia)` y `capacidad física ajustada = capacidad teórica × factor histórico / factor proyectado`. Si el mix proyectado coincide con el histórico, no hay doble penalización. Si el mix comparable falta o contiene productos sin clasificar, el ajuste queda no disponible salvo factor histórico manual justificado. El factor premium inicial 1,50 es una hipótesis identificada como pendiente; los otros factores comienzan en 1. Las cantidades por paquetes de Elegidos/Personalizados/Premium exigen presentación explícita. Se aplican restricciones validadas y después el margen; el comprometible físico se redondea hacia abajo por jornada. Los límites compartidos se aplican por jornada antes de un margen conservador y no redistribuyen capacidad entre equipos.

Los escenarios iniciales conservador, moderado y optimista usan P25/P50/P75, eficiencia extra 50/75/100 % y margen 20/15/10 % respectivamente. No se consideran confirmados. La simulación permite jornadas y dotación variables, un detalle por persona, mix porcentual o por cantidades, restricciones, comparación, tramos sostenidos de 3/4/5 días y ventanas de 7/14/28 días, exportación Excel y auditoría de supuestos. Los récords basados en ventas son demanda atendida, no máximos productivos demostrados. Una dotación superior a 125 % de la referencia inicial genera advertencia; al superar el doble, la capacidad operativa y comprometible queda no disponible para impedir extrapolación lineal sin evidencia física. CAP-004 deberá resolver calendario de elaboración, conservación, reservas, cámaras y asignación de stock; ninguna de esas reglas se infiere aquí.

## CAP-002 — Productividad laboral histórica

`/reportes` → Capacidad productiva incorpora cinco vistas laborales. `GET /api/reportes/productividad-laboral` requiere `permisoReportes`; `detalle=1` requiere además `permisoPersonalAsistencia`. La respuesta agregada no incluye nombres ni IDs de empleados. `GET/POST/DELETE /api/reportes/productividad-laboral/equipos` está reservado a ADMIN y audita excepciones de sede y confirmaciones del padrón. CAP-002 sólo escribe esas excepciones, su auditoría y la validación de dotación en `ConfiguracionGlobal`; no altera legajos, fichadas, lotes, ventas ni liquidaciones.

**Criterio operativo confirmado el 02/12/2026:** para septiembre–noviembre de 2026, la sede actual del legajo también representa la sede histórica del operario. Se incluyen automáticamente empleados con rol `PRODUCCION` asignados a ubicaciones de tipo `FABRICA`: Central corresponde a Gutiérrez y Villa Elisa a su fábrica. Se excluyen empleados de `Local Gutierrez`, `Local Villa Elisa` y todos los `ADMIN_OPS`, aunque tengan fichadas. `FichadaEmpleado.origen` sólo registra `importado` para el reloj y no identifica la sede. `AsignacionOperario` tenía 0 registros en ese período. ADMIN dispone de un recuadro para seleccionar por empleado quién aporta capacidad a Gutiérrez, Villa Elisa o ninguna fábrica durante el rango elegido. La selección crea una excepción auditada, sin editar legajos ni fichadas; “Según legajo” restaura la regla automática. `AsignacionEquipoProductivo` permite además dividir horas entre fábricas mediante excepciones por ID de empleado, Desde/Hasta inclusivos, porcentaje 1–100 y respaldo auditado. La exclusión `sin_capacidad` siempre ocupa el 100 % y no puede superponerse con otra asignación. La suma de porcentajes simultáneos no puede superar 100. Se respeta `fechaIngreso`; para empleados hoy inactivos sin fecha de baja se acota la atribución automática entre su primera y última jornada registrada. Fuera del período confirmado no se proyecta automáticamente la sede actual: se necesita excepción histórica explícita.

El servicio consulta empleados, asignaciones, fichadas e inasistencias en grupos y reutiliza `obtenerCapacidadProductiva`, sin una nueva lectura independiente del Sheet. Empareja cronológicamente entradas y salidas, atribuye cruces de medianoche al día local de entrada, descarta duplicados exactos y llama a `calcularResumenDia` para los pares válidos. Una entrada repetida, salida huérfana o jornada sin cierre marca la observación incompleta: sus horas no se extrapolan. Una ausencia, incluso paga, no es presencia productiva. Se consultan los horarios históricos explícitos de `PlantillaHorarioEmpleado` y `ExcepcionHorarioEmpleado` como horas programadas verificables; la jornada habitual actual no se usa para reconstruir un horario anterior. Las horas efectivas son **horas de presencia del personal productivo**, no minutos netos de armado: no se descuentan pausas internas sin marca. Las pausas con salida y nueva entrada sí quedan excluidas. Las primeras 8 horas efectivas por empleado/día son normales analíticas; el excedente es extra operativo, sin impacto en nómina.

Para cada **fábrica/día**, `horas-persona = suma de minutos válidos × porcentaje de atribución / 60`. En Gutiérrez el numerador reúne lotes estándar aptos y entregas personalizadas, y el denominador reúne a todos sus operarios productivos: no se divide el personal entre sectores. Sólo se calcula `planchas / horas-persona` cuando ADMIN confirmó el padrón completo de esa fábrica y período, hay volumen verificable, asistencia completa y horas positivas. Si falta parte del equipo o el padrón sigue pendiente, el ratio queda `null` mientras volumen y horas permanecen visibles. La validación guarda período, fábrica, respaldo, actor y una firma de la composición del legajo y excepciones; un cambio posterior vuelve obsoleta esa validación. El consolidado suma únicamente pares comparables de volumen y horas. La cobertura es la proporción de observaciones comparables por fábrica/fecha. Las semanas son lunes–domingo y marcan extremos parciales; las ventanas móviles requieren 7, 14 o 28 días completos. En agregados largos se incluyen horas de días sin venta cuando la asistencia está completa, pues la venta puede reflejar elaboración anterior. Los días sin registros de CAP-001 no prueban volumen cero.

CAP-001 mantiene por separado bruto/rechazos de los lotes estándar y el volumen indirecto de personalizados y Villa Elisa. La entrega puede ocurrir hasta 72 horas después de la elaboración; incluso semanas completas pueden tener desfase en sus extremos. La productividad diaria derivada de ventas es orientativa. El mix proviene de CAP-001 y no se aplican factores de complejidad ni rendimientos marginales de extras. Los filtros de unidad/sector, familia u origen suspenden la productividad laboral porque las horas sólo están disponibles por fábrica completa. Percentiles de productividad diaria válida: interpolación lineal con índice `(n−1) × p`; el promedio general se pondera por horas. El Excel combina las seis hojas CAP-001 con hojas laborales de resumen, evolución, móviles, horas, dotación, cobertura, auditoría y metodología; no expone detalle individual.

Cobertura de fuentes verificada en solo lectura para el 01/09–30/11/2026: 2.700 fichadas, 0 registros de `AsignacionOperario` y 21 empleados actualmente inactivos en la base. El ERP muestra hoy 8 empleados activos `PRODUCCION` en Central y 3 en la fábrica Villa Elisa; la referencia operativa de CAP-002 era 10 y 5. El usuario no confirmó si la dotación cambió, por lo que queda **pendiente de validar** y el reporte no publica ratios laborales históricos hasta que ADMIN confirme el padrón por período y fábrica. La migración de excepciones y auditoría debe aplicarse según el proceso normal de despliegue, previa copia de seguridad; CAP-002 no la aplica automáticamente.

## Capacidad productiva (CAP-001)

La pestaña **Capacidad productiva** de `/reportes` y `GET /api/reportes/capacidad-productiva` requieren `permisoReportes`. El endpoint es de sólo lectura y valida hasta 366 días inclusivos. Si falla la lectura del Sheet, conserva los lotes como dato parcial, marca `completo=false` y agrega la incidencia; la interfaz suspende el total y las estadísticas consolidadas. Si falla la lectura del ERP devuelve `502`, sin presentar un consolidado aparentemente completo. El selector propone inicialmente 01/09/2026–30/11/2026 y permite otros períodos. El Excel contiene Resumen, Evolución diaria, Evolución semanal, Composición productiva, Estadísticas y Auditoría de datos con los mismos filtros que la pantalla.

`lib/services/reportes-capacidad-productiva.ts` lee lotes cerrados del ERP y reutiliza `obtenerReportePedidosConjunto` para `Pedidos_comunes` y `Pedidos_online`, su caché de dos minutos, normalización y detección de IDs repetidos. La capa pura `lib/reportes/capacidad-productiva.ts` calcula los indicadores sin escribir registros. Toma sólo lotes aptos de las presentaciones JQ 48/24, CLA 48 y ESP 48. **Validación operativa del 02/12/2026:** Central es la fábrica Gutiérrez; los lotes históricos con ubicación administrativa Villa Elisa también se elaboraron en Gutiérrez porque los cargó un usuario de Villa Elisa. CAP-001 los atribuye a Gutiérrez y deja incidencia de esa reasignación. Si Villa Elisa comienza a registrar lotes de producción propia, esta regla debe revisarse. Conserva bruto y rechazos aparte; la presentación sigue el orden del reporte de producción: distribución, movimiento inequívoco, presentación única y, si falta, `planchasPorPaquete` marcado como estimado. Se excluyen lotes cancelados, en producción, incoherentes o fuera de esas cuatro presentaciones.

Para Gutiérrez personalizados y Villa Elisa usa componentes clasificables de pedidos **entregados**. Un Delivery corresponde a Gutiérrez aun si la etiqueta comercial indica otra sede. Un retiro se atribuye con `IntegracionSheetSucursal.ubicacionClave` y el nombre de sede vinculado; la denominación `Fábrica` del Sheet se vincula a Central como en los demás reportes. Los componentes estándar vendidos por Gutiérrez se omiten para evitar duplicar sus lotes; los de Villa Elisa cuentan como estimación. Un producto estándar se resuelve contra código interno JQ/CLA/ESP y una presentación existente. Los personalizados y elegidos usan el parser de pedidos conjuntos. CAP-001 admite además ventas rápidas de `Pedidos_comunes` que anteponen una línea `Turno: …` al bloque `=== SABORES PERSONALIZADOS ===`. **Validación operativa del 02/12/2026:** si hay notas libres antes del bloque, sólo se cuentan los sándwiches del bloque cuando sus sabores suman exactamente `Cantidad`, con una incidencia de nota libre; tortas u otros productos mencionados allí no se cuentan. Los bloques incoherentes permanecen excluidos. El volumen no depende de precios de venta, fichas técnicas ni precios de insumos.

La unidad principal es una plancha de ocho sándwiches. Los componentes elegidos se separan por sabor cuando `Observaciones` o la venta rápida dan un desglose consistente. **Clasificación confirmada el 02/12/2026:** son Premium los códigos `salame`, `anana`, `beren`, `morron`, `palmito`, `panceta`, `crudo`, `pollo`, `roque` y `atun`; las demás variantes del catálogo son comunes. Los nombres de `VarianteProducto` no contienen esta clasificación, por lo que la regla explícita vive en el motor y debe revisarse al agregar sabores. Sin desglose verificable se conserva el volumen en **Otros o no clasificados** (o en Personalizados, si el componente ya lo identifica) y se registra una incidencia. Los productos desconocidos, ubicaciones ambiguas, cantidades inválidas e IDs duplicados se excluyen y auditan; sólo se cuantifica volumen excluido cuando puede determinarse.

Los paquetes de **24 Jamón y Queso** de Gutiérrez se arman desde paquetes de 48 y no tienen lotes propios en septiembre–noviembre de 2026. Su volumen entregado se muestra como referencia comercial **no aditiva** en pantalla y Excel; no crea producción adicional ni mueve volumen de un día de lote al día de entrega. La composición registrada conserva la presentación 48 de los lotes. Repartir esos lotes entre presentaciones comerciales requeriría una regla de asignación de stock que no está disponible en CAP-001.

Los lotes usan `fechaProduccion`; los pedidos, `Fecha Entrega` como referencia de demanda atendida, sin inferir el día de elaboración. Un día sin registros se muestra sin dato, nunca como cero confirmado. Los totales de día con alguna fuente y de semana pueden ser parciales, y se etiquetan como tales. La semana corre de lunes a domingo; las semanas cortadas por el rango son parciales. Los percentiles usan interpolación lineal con índice `(n−1)×p` sobre días con volumen observado. Los promedios diarios usan días con registros y el semanal sólo semanas con al menos un día observado. Los mejores tramos de 3, 4 y 5 días exigen que cada día tenga datos de las tres unidades. Las cifras derivadas de entregas son demanda histórica estimada, no capacidad máxima demostrada.

## Pedidos e insumos del Google Sheet

`/reportes/pedidos-conjunto` distingue los métodos de pago de ambas hojas con un selector y una tabla visible de pedidos e ingreso esperado por medio. El filtro se aplica al período, la comparación de fechas, el detalle y la exportación CSV. Los pedidos de la tabla incluyen los estados seleccionados; el ingreso esperado sólo incluye entregados con precio válido y no acredita cobros en Caja.

La sección **Pedidos e insumos** es la entrada predeterminada del Reportes convencional. Consulta `Pedidos_comunes` y `Pedidos_online` mediante la misma fuente y caché de dos minutos del reporte conjunto. Filtra por `Fecha Entrega` local de Argentina, origen, modalidad y sede; para la sede usa los vínculos activos de `IntegracionSheetSucursal` y asocia `Fábrica` a Central. El selector de período ofrece un acceso visible a **Rango de fechas**, con Desde y Hasta basados en Fecha Entrega; la API admite como máximo 366 días inclusivos. Requiere `permisoReportes` en página y API. El detalle de IDs y otros filtros permanece disponible en `/reportes/pedidos-conjunto`. Las secciones históricas de Ventas y Costos se identifican como datos del ERP para distinguir sus fuentes.

En Local Gutiérrez (`Local 1` o `Local Gutierrez` en el ERP) el consumo teórico por venta incluye sólo Elegidos y Personalizados. Los paquetes cerrados vendidos allí no vuelven a consumir insumos porque su elaboración se registra en lotes de fábrica. La exclusión también se aplica con **Todas las Sedes** y en la comparación de períodos de Product Mix. Un pedido mixto conserva el personalizado y reparte el precio por cantidad de sándwiches antes de excluir el cerrado. La sección muestra por separado las ventas totales del Sheet y los paquetes e ingresos incluidos en el cálculo de costos; los reportes generales de ventas conservan todas las ventas.

El consumo estimado se calcula con los paquetes entregados clasificables y la presentación coincidente de `Producto`, las `FichaTecnica` aplicables y `Insumo.precioUnitario` **actual**. Aplica `tipoConsumo` y `merma` con el mismo cálculo de producción. Sólo suma costos de tipos con equivalencia inequívoca, receta y todos los precios válidos; muestra por separado paquetes sin costo y el ingreso que no tiene costo comparable. Los paquetes entregados sin precio válido cuentan en consumo, pero el margen bruto comparable sólo incluye paquetes con precio y costo. Las compras reales de insumos del reporte de Costos siguen siendo un indicador distinto y no se suman al costo teórico de esta sección. Tampoco representa egreso de Caja, stock consumido efectivamente ni cobro confirmado. Si se cambian recetas o precios, las estimaciones de fechas anteriores cambian; no existen snapshots históricos de esos valores en el Sheet.

Para `Surtidos Elegidos` y `Personalizado`, `Producto` aporta la cantidad total de sándwiches y `Observaciones` del Sheet aporta `Sabores (N): ...`. Las ventas rápidas personalizadas usan además `=== SABORES PERSONALIZADOS ===` con líneas como `• Jamón y Queso: 1 plancha (8 sandwiches)`: el formato nuevo lo pone en `Producto`, incluso después de `Turno: ...` o notas libres, mientras que registros anteriores ponen las planchas en `Observaciones` junto con otros datos. El reporte valida que cada plancha equivalga a ocho sándwiches y que la suma coincida con `Cantidad`. Si `Producto` contiene esa lista y el total es una presentación de 8 a 48 sándwiches, cuenta un paquete `Surtidos Elegidos` de esa presentación y usa esos sabores para su receta y Product Mix. Si `Producto` ya indica `Personalizado xN`, conserva esa clasificación y obtiene los sabores desde `Observaciones`. Las filas ambiguas quedan sin clasificar; no se infiere una presentación ni un sabor. Sólo entran en el período los pedidos entregados con `Fecha Entrega` válida dentro del rango, aunque `Fecha/Hora` de registro sea distinta. El Product Mix indica cuántas ventas rápidas personalizadas incluyó. `VarianteProducto` identifica sabores, pero la ficha genérica `FichaTecnica` sólo está vinculada a `Producto` y `Presentacion`, no a la variante. Por eso no puede representar la mezcla específica. El Excel de pedidos es una copia operativa de lo que indica el Sheet, no la fuente de verdad para este análisis.

La ficha de cada sabor personalizado, común o premium, se carga en **Paquetes → Elegidos → Ficha por sabor** y se guarda en `RecetaElegidosInsumo` vinculada a su `VarianteProducto`. El usuario carga los insumos netos para una plancha de ocho sándwiches. `empaque` sigue siendo cantidad neta por paquete de una presentación. La base común creada anteriormente se conserva para revisión y se muestra en el editor, pero deja de participar del costo; la API ya no admite nuevas líneas de base. Cada línea conserva insumo y merma; el costo usa el `precioUnitario` actual. La API exige Stock o Producción y no modifica stock. El reporte lee `Sabores (N)` de Observaciones o las planchas personalizadas de Producto/Observaciones en ventas rápidas, multiplica cada ficha por sus planchas y agrega el empaque. Sólo suma consumo y margen si cada sabor tiene al menos una línea, existe el empaque y las cantidades y precios son válidos; no puede detectar ingredientes omitidos. Los pedidos sin líneas o precios muestran el motivo y no se valoran parcialmente. La ficha genérica `ELE` sigue para la producción anterior y no se copia a estas fichas. La estimación histórica se recalcula si cambian cantidades o precios, no es un snapshot contable.

Para un insumo compartido por algunos sabores, **Agregar un insumo a varios sabores** permite elegir insumo, cantidad y merma por plancha, marcar los sabores y revisar cuántos recibirán una línea nueva. La API hace la carga en una transacción; sabores que ya tienen ese insumo quedan sin cambios y se informa el total creado y omitido. Las cantidades distintas se ajustan luego en cada ficha individual.

La vista y la exportación Excel presentan resumen, consumo identificable por insumo, insumos y planchas por sabor, y desglose por tipo de paquete. La tabla de insumos distingue la cantidad de paquetes con costo completo de la cantidad identificada en sabores válidos de paquetes pendientes; las suma sólo en la columna de consumo identificable. El desglose por sabor excluye el empaque y aparece para toda ficha válida aunque otro componente del pedido falte. El costo parcial no se incorpora al costo completo ni al margen hasta que el paquete esté completo, y no se duplica al completarlo. La tabla por tipo muestra cuántos paquetes tienen costo completo; para Elegidos y Personalizado muestra el costo total de esos paquetes, el costo promedio por paquete completo y el margen sólo de los paquetes que además tienen precio. Los faltantes se explican en la misma fila. Si un pedido mezcla varios tipos personalizados, el costo completo permanece en el resumen pero no se asigna arbitrariamente a una fila por tipo. Tras guardar una ficha de Elegidos, las pestañas abiertas de Reportes actualizan el cálculo al volver a enfocarlas; también existe un botón de actualización manual. Los faltantes muestran todos los motivos de cada pedido; sus cantidades pueden superponerse. No modifican pedidos, recetas, stock, Caja ni el Sheet.

**Product Mix** usa los mismos filtros y el mismo rango por `Fecha Entrega`. La matriz agrupa los paquetes entregados por tipo/presentación y muestra cada insumo teóricamente utilizado, con una fila final de totales por insumo. Para Elegidos toma las planchas de cada sabor del Sheet y agrega el empaque por presentación; cuando un pedido mezcla tipos personalizados sin distribución de sabores por tipo, lo muestra como «Personalizados mixtos». Las fichas y mermas actuales determinan cantidades; un insumo sin precio conserva su cantidad y señala el faltante. Las fichas incompletas muestran sólo consumo identificable. El total no implica descuento real de stock. La exportación añade una matriz `Product Mix` y un `Detalle Product Mix` con cantidades y costos identificables.

La vista **Planchas por sabor** dentro de Product Mix muestra el total de planchas vendidas por cada sabor de Elegidos/Personalizados, sus sándwiches y su participación sobre las planchas con sabor identificado. Usa los mismos filtros de `Fecha Entrega`, origen, modalidad y sede; suma sólo pedidos entregados con ID no ambiguo y detalle de sabores validado. Cuenta planchas aunque falte precio de venta o alguna ficha de insumos. Informa por separado los pedidos personalizados sin sabores válidos; los paquetes cerrados de otros productos no se atribuyen a estos sabores.

**Comparar períodos** dentro de Product Mix toma como principal el rango global de Reportes y permite elegir Desde/Hasta de referencia; inicialmente propone el rango consecutivo anterior de igual cantidad de días. `/api/reportes/product-mix-comparacion` requiere `permisoReportes`, valida ambos rangos (máximo 366 días cada uno) y aplica los mismos filtros de origen, modalidad y sede. Ambos períodos usan `Fecha Entrega` y las mismas recetas y precios vigentes cargados una sola vez para la consulta. La diferencia es principal menos referencia. La vista une los tipos de paquetes y los insumos de ambos rangos, incluso los que tienen cero en uno, y muestra paquetes vendidos, ingreso atribuido, consumo teórico identificado y costo identificado. Si una fila carece de ficha o precio, muestra el consumo conocido y marca el costo parcial; no calcula una diferencia de costo completo engañosa. Los rangos de distinta duración se advierten y se comparan como totales, sin ajuste por día. No representa movimientos reales de stock ni cobros.

En **Pedidos de local y online** y **Pedidos online**, «Fecha principal a comparar» y «Comparar contra» permiten enfrentar dos días elegidos, aunque uno quede fuera del rango principal. El bloque muestra ingreso esperado y paquetes de ambos días, diferencias absolutas y porcentuales. Usa `Fecha Entrega` y los mismos filtros de origen, modalidad, ubicación, estado y búsqueda; incluye sólo IDs entregados sin duplicados ni conflictos. El ingreso requiere Precio válido y los paquetes requieren Producto/Cantidad clasificables, con faltantes informados. Si la referencia es cero, el porcentaje queda sin base. Los indicadores superiores conservan otra comparación: el rango «Entrega desde/hasta» frente al rango consecutivo anterior de igual duración, cuyas fechas se muestran en las tarjetas.

La sección presenta cuatro vistas bajo los mismos filtros: **Product Mix** (predeterminada, con lista de productos y detalle de sus insumos, matriz opcional y totales al pie), **Indicadores**, **Insumos y sabores** y **Datos pendientes**. La navegación evita apilar todas las tablas y explicaciones en una sola página. La matriz y la exportación conservan el desglose completo para quien necesite auditarlo. En **Datos pendientes**, una auditoría por origen/ID relaciona los pedidos con Fecha Entrega inválida, IDs ambiguos, Producto o Cantidad no clasificables, precio inválido y recetas o empaques sin costo calculable. Muestra motivo, estado, sede, producto y fila del Sheet; agrupa los motivos, permite buscar ID/producto, pagina de a diez incidencias y descarga un CSV de los filtros visibles con neutralización de fórmulas. Un pedido puede figurar en varios motivos. Los IDs sin Fecha Entrega válida se muestran aparte de los períodos, sin usar `Fecha/Hora` como sustituto. La auditoría es de sólo lectura y no cambia los totales del reporte.

## 1. 📌 Descripción General

### Qué hace
El módulo de Reportes es el componente de **inteligencia de negocio (BI)** del sistema Santa Catalina. Consolida datos transaccionales de múltiples módulos (ventas, producción, gastos) y los transforma en indicadores clave de rendimiento (KPIs) visualizados a través de gráficos interactivos y tablas resumen.

### Para qué existe
Provee a la gerencia (rol `ADMIN`) una vista mensual consolidada del estado financiero y productivo de la empresa, permitiendo tomar decisiones basadas en datos sin necesidad de extraer información manualmente de cada módulo.

### Problema que resuelve
Sin este módulo, el administrador tendría que cruzar datos de pedidos entregados, fichas técnicas de costos, gastos operativos y lotes de producción de forma manual. Este módulo automatiza todo el pipeline de cálculo y lo presenta en un dashboard visual unificado con dos perspectivas:
1. **Reporte Económico (Rentabilidad):** Estado de resultados simplificado tipo P&L con margen EBITDA.
2. **Reporte de Producción:** Volúmenes producidos, tendencias semanales y desglose por producto.

---

## 2. 🧩 Componentes Principales

El módulo consta de **4 archivos** distribuidos entre el frontend y la capa de API:

### Frontend (UI)

| Archivo | Ruta | Responsabilidad |
|---------|------|-----------------|
| `page.tsx` | `app/(dashboard)/reportes/page.tsx` | Página principal del módulo. Orquesta la navegación por tabs (Económico/Producción), los selectores de periodo (mes/año), el fetching de datos y la visualización del reporte económico con Chart.js. |
| `ProduccionSection.tsx` | `app/(dashboard)/reportes/sections/ProduccionSection.tsx` | Indicadores de producción, evolución del período y desglose por producto. |

### Backend (API Routes)

| Archivo | Ruta | Responsabilidad |
|---------|------|-----------------|
| `route.ts` (rentabilidad) | `app/api/reportes/rentabilidad/route.ts` | Endpoint `GET` que calcula el estado de resultados mensual: ingresos por ventas, costo de mercadería vendida (CMV) vía fichas técnicas, gastos operativos por categoría, y el resultado neto (EBITDA). |
| `route.ts` (producción) | `app/api/reportes/produccion/route.ts` | Endpoint `GET` para estadísticas de lotes de fábrica en el rango elegido, con comparación del período anterior. |

---

## 3. 🔄 Flujo de Funcionamiento

### 3.1 Flujo General (Usuario → Datos → Visualización)

```
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│   Usuario elige  │────▶│  Frontend hace   │────▶│  API Route lee   │
│   Tab + Mes/Año  │     │  fetch al API    │     │  BD y calcula    │
└──────────────────┘     └──────────────────┘     └──────────────────┘
                                                          │
                                                          ▼
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Charts/KPIs se  │◀────│  State se        │◀────│  JSON response   │
│  renderizan      │     │  actualiza       │     │  con resultados  │
└──────────────────┘     └──────────────────┘     └──────────────────┘
```

### 3.2 Flujo del Reporte Económico (Rentabilidad)

**Paso 1 — Cálculo de Ingresos:**
- Se consultan todos los `Pedido` con `estado = 'entregado'` cuya `fechaEntrega` esté en el rango del mes seleccionado.
- Se suman los `totalImporte` de cada pedido para obtener los **Ingresos Brutos**.

**Paso 2 — Cálculo del CMV (Costo de Mercadería Vendida):**
- Para cada línea de detalle de cada pedido entregado, se navega la relación:
  `DetallePedido → Presentacion → Producto → FichaTecnica[] → Insumo`
- Se calcula el costo por sándwich individual sumando `cantidadPorUnidad × precioUnitario` de cada insumo de la ficha técnica.
- Se multiplica: `costoPorSandwich × presentacion.cantidad (unidades por paquete) × det.cantidad (paquetes pedidos)`.
- Se acumula para obtener el **CMV total**.

**Paso 3 — Margen de Contribución:**
- `margenBruto = ingresosTotales - costoMercaderiaVendida`

**Paso 4 — Gastos Operativos:**
- Se consultan todos los `GastoOperativo` del mes, incluyendo su `CategoriaGasto`.
- Se **excluyen** los gastos de la categoría `"Proveedores"` (ya que estos se reflejan en el CMV).
- Se suman los montos restantes para obtener `totalGastos`.
- Se agrupan por nombre de categoría para el gráfico de distribución (pie chart).

**Paso 5 — Resultado Neto:**
- `rentabilidadNeta = margenBruto - totalGastos`
- `margenEbitda = (rentabilidadNeta / ingresosTotales) × 100`

**Paso 6 — Visualización:**
- 4 KPIs cards: Ingresos Brutos, Margen Contribución, Rentabilidad Neta, Margen EBITDA %.
- Gráfico de barras "Cascada de Resultados" (Facturación → CMV → Gastos → EBITDA).
- Gráfico de dona "Distribución de Gastos" por categoría.

### 3.3 Flujo del Reporte de Producción

El servicio `lib/services/reportes-produccion.ts` lee lotes de fábrica en el rango de días locales seleccionado y en el período consecutivo anterior de igual duración. La fecha de producción se guarda a medianoche UTC para representar el día argentino. Sólo incluye lotes cerrados; excluye `en_produccion` y `cancelado`. El filtro puede abarcar hasta 366 días y el detalle de lotes usa la misma regla.

`lib/reportes/produccion.ts` calcula paquetes elaborados brutos, aptos, rechazados y tasa de rechazo; lotes, días activos, promedios por día activo y por lote, día pico y cantidad de productos. La comparación muestra variación de paquetes frente al período anterior. Identifica la presentación base por la primera entrada de `distribucion`, un movimiento de producto inequívoco o la única presentación; sus sándwiches se convierten a planchas con `SANGUCHITOS_POR_PLANCHA`. Si falta una presentación inequívoca, usa `producto.planchasPorPaquete` o el valor global e informa cuántos lotes quedaron estimados. Los lotes con cantidades incoherentes quedan fuera de los totales y se informan.

La evolución cubre todo el rango: diaria hasta 31 días y en tramos de siete días para períodos mayores. El desglose ordena productos por paquetes e incluye aptos, participación, período anterior y variación. El Excel exporta resumen, desglose, tendencia y días activos. Son volúmenes registrados en el ERP; no equivalen a ventas ni a insumos físicos medidos.

### 3.4 Casos Típicos de Uso

1. **Cierre de mes:** El administrador selecciona el mes cerrado y revisa el margen EBITDA para evaluar la rentabilidad.
2. **Detección de desviación de costos:** Si el margen bruto cae, el CMV creció proporcionalmente más que la facturación → revisar precios de insumos o desperdicios.
3. **Seguimiento de producción semanal:** El gráfico de tendencia permite detectar caídas de producción antes de que se conviertan en quiebres de stock.

---

## 4. 🔌 Interfaces y Dependencias

### Módulos que consume (dependencias de lectura)

| Módulo | Modelo/Tabla | Dato que aporta |
|--------|-------------|-----------------|
| **Pedidos** | `Pedido`, `DetallePedido` | Ingresos por ventas (pedidos entregados) |
| **Productos** | `Producto`, `Presentacion` | Estructura de presentaciones y planchas por paquete |
| **Fichas Técnicas** | `FichaTecnica`, `Insumo` | Costo unitario por sándwich (CMV) |
| **Costos/Gastos** | `GastoOperativo`, `CategoriaGasto` | Gastos operativos mensuales |
| **Producción** | `Lote` | Volúmenes de producción y rechazos |

### Módulos que lo consumen

- **Ninguno.** El módulo de reportes es un **consumer puro** (solo lectura). No expone datos ni servicios que otros módulos consuman.

### Bibliotecas externas

| Librería | Versión (aprox.) | Uso |
|----------|-----------------|-----|
| `chart.js` | 4.x | Motor de gráficos |
| `react-chartjs-2` | 5.x | Wrapper React para Chart.js |
| `@prisma/client` | — | ORM para consultas a la BD |
| `next-auth` | — | Autenticación (indirecto, vía middleware) |

### APIs y servicios

- Todos los endpoints son **internos** (Next.js API Routes). No hay dependencias de servicios externos.
- `GET /api/reportes/rentabilidad?mes={N}&anio={YYYY}`
- `GET /api/reportes/produccion?mes={N}&anio={YYYY}`

---

## 5. 🗄️ Interacción con la Base de Datos

### Tablas Involucradas

Este módulo realiza **exclusivamente operaciones de lectura (SELECT)**. No modifica ningún dato.

| Tabla (Prisma Model) | Tabla SQL Real | Operación | Reporte | Descripción |
|----------------------|---------------|-----------|---------|-------------|
| `Pedido` | `pedidos` | `findMany` | Económico | Pedidos entregados en el mes |
| `DetallePedido` | `detalle_pedidos` | via `include` | Económico | Líneas de detalle de cada pedido |
| `Presentacion` | `presentaciones` | via `include` | Económico | Cantidad de unidades por paquete |
| `Producto` | `productos` | via `include` | Ambos | Datos del producto, planchas por paquete |
| `FichaTecnica` | `fichas_tecnicas` | via `include` | Económico | Composición de insumos por producto |
| `Insumo` | `insumos` | via `include` | Económico | Precio unitario del insumo |
| `GastoOperativo` | `gastos_operativos` | `findMany` | Económico | Gastos operativos del mes |
| `CategoriaGasto` | `categorias_gasto` | via `include` | Económico | Categorización de gastos |
| `Lote` | `lotes` | `findMany`, `aggregate` | Producción | Lotes de producción finalizados |

### Estructura de Queries Relevantes

**Query 1 — Pedidos entregados (Rentabilidad):**
```
prisma.pedido.findMany({
  where: { estado: 'entregado', fechaEntrega: { gte, lte } },
  include: { detalles: { include: { presentacion: { include: { producto: { include: { fichasTecnicas: { include: { insumo: true } } } } } } } } }
})
```
> **Nota:** Esta es una query profundamente anidada (4 niveles de include). En meses con alto volumen de pedidos, podría ser costosa.

**Query 2 — Gastos operativos (Rentabilidad):**
```
prisma.gastoOperativo.findMany({
  where: { fecha: { gte, lte } },
  include: { categoria: true }
})
```

**Query 3 — Lotes de producción del período y el anterior:**
```
prisma.lote.findMany({
  where: { fechaProduccion: { gte: inicioAnterior, lt: finExclusivo },
           estado: { notIn: ['en_produccion', 'cancelado'] }, ubicacion: { tipo: 'FABRICA' } },
  select: { producto: true, distribucion: true, movimientosProducto: true }
})
```

La evolución se agrupa en memoria sobre esa lectura, por día o tramo de siete días según la duración del filtro.

---

## 6. ⚠️ Consideraciones Importantes

### Validaciones Clave

- **No hay validación de autenticación explícita** en los endpoints de API. La protección se delega al middleware de NextAuth. Sin embargo, la ruta `/reportes` no está listada en el mapa `routeRoles` del middleware — esto significa que solo el middleware genérico de sesión la protege (cualquier usuario autenticado podría acceder al API directamente). En el sidebar, el acceso está restringido al rol `ADMIN`.
- **Los parámetros `mes` y `anio`** tienen fallback al mes/año actual si no se envían, evitando errores por parámetros faltantes.

### Supuestos del Sistema

1. **Criterio de ingreso por `fechaEntrega`:** Los ingresos se atribuyen al mes de la fecha de entrega, no al de la fecha de pedido. Esto implica que un pedido hecho en marzo pero entregado en abril aparecerá en el reporte de abril.
2. **Solo pedidos `entregado`:** Los pedidos en otros estados (pendiente, en_ruta, cancelado) no se contabilizan como ingreso.
3. **CMV basado en precio actual del insumo:** El costo se calcula con `insumo.precioUnitario` al momento de la consulta, NO con el precio histórico al momento de la compra. Si el precio de un insumo cambió, los reportes de meses pasados reflejarán el costo actual, no el original.
4. **Exclusión de categoría "Proveedores":** Los gastos clasificados como "Proveedores" se excluyen del total de gastos operativos porque se asume que ya están reflejados en el CMV.
5. **Multiplicador de sanguchitos fijo:** `planchas × 8` está hardcodeado. Se asume que cada plancha contiene exactamente 8 sándwiches.
6. **`planchasPorPaquete` default 6:** Si el producto no tiene este campo configurado, el sistema asume 6 planchas por paquete.

### Posibles Puntos de Falla

1. **Performance de la query de rentabilidad:** La query de pedidos con 4 niveles de `include` puede degradar severamente el rendimiento con volúmenes altos (>500 pedidos/mes con muchas líneas de detalle cada uno). No hay paginación ni limitación.
2. **Cálculo de CMV con fichas técnicas incompletas:** Si un producto no tiene ficha técnica definida, su costo será `0`, lo que inflará artificialmente el margen bruto.
3. **Tendencia semanal desalineada:** Los rangos semanales se calculan retroactivamente desde el último día del mes, lo que puede generar solapamiento o gaps si el mes no tiene exactamente 28 días.
4. **No hay caché:** Cada cambio de tab o periodo dispara un nuevo fetch al API sin ningún mecanismo de caché. Recargas frecuentes generan carga innecesaria en la BD.
5. **Error silencioso:** El `catch` del frontend solo hace `console.error` sin mostrar feedback al usuario. Si el API falla, la UI queda en estado de carga indefinido si ya había datos previos, o vacía si no los había.

### Limitaciones Actuales

- **Solo vista mensual:** No hay reportes trimestrales, anuales ni comparativos entre periodos.
- **Sin exportación:** No hay funcionalidad para exportar los reportes a PDF o Excel.
- **Sin drill-down:** Los KPIs no son clicables. No se puede profundizar (ej: ver qué pedidos componen los ingresos).
- **Sin filtro por ubicación:** Los reportes no distinguen entre producción en Fábrica vs. Local.
- **Años limitados:** El selector solo ofrece 2024, 2025 y 2026 (hardcodeado en el frontend).

---

## 7. 🧪 Casos de Prueba Sugeridos

### Casos Normales

| # | Caso | Verificación esperada |
|---|------|----------------------|
| 1 | Cargar reporte económico del mes actual | Se muestran 4 KPIs, gráfico de barras y gráfico de dona con datos reales |
| 2 | Cargar reporte de producción del mes actual | Se muestran 4 KPIs de volumen, gráfico de tendencia y tabla de desglose |
| 3 | Cambiar de mes con el selector | Se dispara un nuevo fetch y los datos se actualizan correctamente |
| 4 | Cambiar de tab de Económico a Producción | Se muestra el componente `ProduccionReport` y se oculta el anterior |
| 5 | Mes con múltiples categorías de gasto | El pie chart muestra correctamente la distribución con colores distintos |

### Casos Borde

| # | Caso | Verificación esperada |
|---|------|----------------------|
| 6 | Mes sin pedidos entregados | Ingresos = $0, CMV = $0, Margen = $0. No debería haber error |
| 7 | Mes sin gastos operativos | Total gastos = $0, pie chart muestra "Sin Gastos" |
| 8 | Mes sin lotes de producción | Todos los KPIs de producción en 0, tabla vacía, gráfico vacío |
| 9 | Producto sin ficha técnica | CMV del producto = $0 (el margen será inflado pero no habrá error) |
| 10 | Insumo con `precioUnitario = 0` | El CMV de ese insumo es $0, no se produce error |
| 11 | Rentabilidad neta negativa | El KPI y la barra EBITDA se muestran en rojo (`#E74C3C`) |
| 12 | Febrero (28/29 días) en tendencia semanal | Verificar que las 4 semanas no generen rangos fuera del mes |

### Casos de Error

| # | Caso | Verificación esperada |
|---|------|----------------------|
| 13 | API de rentabilidad devuelve error 500 | Frontend no rompe, queda en estado de loading o muestra error graceful |
| 14 | API de producción devuelve error 500 | Idem anterior |
| 15 | Base de datos no disponible | Los endpoints retornan `{ error: "Error calculando reporte" }` con status 500 |
| 16 | Parámetros `mes` y `anio` no numéricos | `parseInt` retorna `NaN`, se usa fallback al mes/año actual |
| 17 | Mes = 13 o mes = 0 | La query genera rangos inválidos de fecha, podría retornar datos vacíos o inesperados |

---

## 8. 🚀 Posibles Mejoras

### Refactors Sugeridos

1. **Extraer lógica de cálculo a servicios:** Mover la lógica de cálculo de rentabilidad y producción a `lib/services/reportes.ts`. Los API routes deberían limitarse a parsear params, llamar al servicio y retornar la respuesta. Esto mejoraría la testeabilidad.
2. **Definir interfaces TypeScript compartidas:** Crear un archivo `types/reportes.ts` con las interfaces `RentabilidadResponse` y `ProduccionResponse` compartidas entre frontend y backend. Actualmente, `produccionData` usa tipo `any` en `page.tsx`.
3. **Validar parámetros de entrada:** Agregar validación explícita de `mes` (1-12) y `anio` (rango razonable) con mensajes de error claros.
4. **Agregar protección de acceso en API routes:** Verificar el rol del usuario dentro de los propios endpoints, no depender únicamente del middleware.

### Optimización de Rendimiento

1. **Resolver el N+1 implícito de la tendencia semanal:** Reemplazar los 4 `aggregate` secuenciales por una sola query con `groupBy` por semana, o un `$queryRaw` con `DATE_TRUNC`.
2. **Agregar caché con `revalidate` o `stale-while-revalidate`:** Los datos de reportes de meses cerrados no cambian. Implementar caché por periodo (ej: con Redis o `unstable_cache` de Next.js).
3. **Paginar o limitar la query de pedidos:** Para meses con alto volumen, considerar procesar el cálculo de CMV directamente en SQL en lugar de traer todos los registros a memoria.
4. **Considerar pre-calcular el CMV al momento de la entrega:** Guardar el costo calculado en el `DetallePedido` para evitar recalcularlo cada vez.

### Mejoras de Escalabilidad

1. **Reportes comparativos:** Permitir seleccionar 2 meses y mostrar variación porcentual.
2. **Exportación a PDF/Excel:** Agregar botones para generar reportes descargables.
3. **Drill-down interactivo:** Hacer los KPIs clicables para ver el detalle (ej: lista de pedidos que componen los ingresos).
4. **Filtro por ubicación:** Permitir ver producción de Fábrica vs. Local por separado.
5. **Selector de años dinámico:** Generar las opciones de año basándose en datos reales de la BD.
6. **Reportes de tendencia multi-mes:** Gráfico de líneas con evolución de EBITDA en los últimos 12 meses.

### Reducción de Complejidad

1. **Unificar el patrón de fetching:** Usar un custom hook `useReporteData(tipo, mes, anio)` que encapsule la lógica de fetch, loading, error y caché.
2. **Extraer componente de KPI card:** El patrón de card con título uppercase + valor grande se repite 8 veces. Crear un componente `<KpiCard label={} value={} color={} />`.
3. **Extraer los selectores de periodo:** Los dropdowns de mes/año son reutilizables y deberían ser un componente independiente `<PeriodoSelector />`.

---

## 🧠 Notas para Futuras IAs o Desarrolladores

### Antes de modificar este módulo, tener en cuenta:

1. **El CMV usa precios ACTUALES, no históricos.** Esta es una decisión de diseño (posiblemente una limitación). Si se necesita precisión contable real, hay que implementar un snapshot del precio del insumo al momento de cada venta o producción. Cambiar esto impacta toda la lógica de rentabilidad.

2. **La exclusión de la categoría "Proveedores" en gastos es clave.** Si se cambia el nombre de esa categoría en la BD, todos los gastos de proveedores se sumarán duplicadamente (ya están en el CMV + aparecerán en gastos operativos), destruyendo la validez del reporte económico. La comparación es por string literal `"Proveedores"`.

3. **Los sándwiches por plancha** se leen de `ConfiguracionGlobal` (`SANGUCHITOS_POR_PLANCHA`), con respaldo de ocho.

4. **La query de rentabilidad es la más pesada del sistema.** Con 4 niveles de `include`, trae una cantidad masiva de datos a memoria. Antes de agregar más `include` o procesamiento, medir el impacto. Considerar mover a SQL raw si supera los 2 segundos de respuesta.

5. **No hay tests automatizados.** Todo cambio en la lógica de cálculo debe verificarse manualmente contra datos conocidos. Priorizar la creación de tests unitarios para los servicios de cálculo.

6. **Los endpoints de API no validan autenticación propia.** Un usuario con sesión válida pero sin rol ADMIN podría consumir estos endpoints directamente si conoce la URL. Agregar verificación de rol dentro del handler.

7. **El reporte de producción usa el tipo compartido `ReporteProduccion`** para mantener alineados el cálculo y la pestaña.

### Dependencias Críticas

- **`FichaTecnica` + `Insumo.precioUnitario`:** Si se modifica la estructura de fichas técnicas o se renombra `precioUnitario`, el cálculo de CMV se rompe silenciosamente (retornará 0 en vez de error).
- **`Pedido.estado === 'entregado'`:** Si se renombra o normaliza el enum de estados, los ingresos del reporte serán $0.
- **`CategoriaGasto.nombre === 'Proveedores'`:** Comparación por string literal, frágil ante renombramientos.
- **Estados de `Lote`:** Se excluyen `en_produccion` y `cancelado`. Si se agregan nuevos estados, verificar qué significa un lote cerrado.

### Cosas que NO deberían romperse

- **La fórmula: `EBITDA = Ingresos - CMV - Gastos (sin Proveedores)`**. Es la métrica central del negocio.
- **El orden de los datasets en el gráfico de cascada** (Ventas → CMV → Gastos → EBITDA). La secuencia lógica P&L es intencional.
- **El color semántico del EBITDA:** Verde si es positivo, rojo si es negativo. Verde = rentable, rojo = pérdida.
- **El color del margen EBITDA %:** Verde (≥15%), amarillo (>0% y <15%), rojo (≤0%). Los umbrales son decisiones de negocio.

---

*Última actualización: 2 de abril de 2026*
*Módulo analizado por: Análisis técnico automatizado*

# Costos teóricos de producción de fábrica

La pestaña **Costos de producción** de `/reportes` consulta `GET /api/reportes/costos-produccion` con permiso `permisoReportes`. Filtra por rango inclusivo de `Lote.fechaProduccion` (día de producción guardado a medianoche UTC) y, opcionalmente, por fábrica. Una sede que no sea `FABRICA` se rechaza. El rango máximo es de 366 días. No lee el Sheet de pedidos: la fuente es el registro diario de lotes del ERP.

Incluye lotes confirmados y excluye `en_produccion` y `cancelado`. Para estimar insumos cuenta `unidadesProducidas` brutas, incluidos los paquetes rechazados, conforme al cálculo de consumo de Producción. Informa por separado paquetes buenos y rechazados. Identifica la presentación base con la primera entrada de `distribucion`, o con un movimiento de producción inequívoco, o con la única presentación del producto; si no se puede identificar, marca el lote pendiente. Aplica las `FichaTecnica` vigentes de esa presentación con el mismo motor de cantidad neta, tipo de consumo y merma que Producción, multiplicado por los paquetes brutos; valora con `Insumo.precioUnitario` vigente. La vista y el Excel muestran producción por producto/presentación, detalle y total de cada insumo, evolución diaria y lotes pendientes. El costo se identifica parcialmente cuando falta receta, precio o dato válido, y se señala la cobertura. Este cálculo histórico cambia al editar fichas o precios; no es consumo físico medido, compra, asiento contable, egreso de Caja ni un descuento nuevo de stock.

## Control de insumos entre conteos

La pestaña **Control de insumos** de `/reportes` consulta `GET /api/reportes/conciliacion-insumos` con `permisoReportes`. Se elige una fábrica y dos conteos físicos confirmados de ella; sus fechas y horas exactas forman el período (hasta 366 días). Sólo se comparan insumos presentes en ambos conteos; los faltantes de un extremo se informan aparte. La API consulta `MovimientoStock` de esa sede entre las dos fotos y omite los movimientos vinculados a ajustes de conteo. Separa el consumo neto de lotes (`loteOrigenId`, salidas menos devoluciones) de entradas y otras salidas registradas. Para cada insumo: `stock esperado = stock contado inicial + entradas - otras salidas - consumo por lotes - personalizados estimados`; `diferencia = stock esperado - stock contado final`. Diferencia positiva indica faltante por investigar; negativa, sobrante. Los tipos de movimiento desconocidos se marcan para revisión. La tabla permite buscar, filtrar y navegar de a diez; el detalle muestra la cuenta completa y se puede descargar CSV. No modifica stock ni atribuye automáticamente faltantes a uso excesivo: también pueden surgir de movimientos omitidos, errores de conteo o datos históricos. El valor de faltantes usa el precio actual sólo como estimación. El uso por movimientos de lotes refleja el descuento registrado en su momento y puede diferir del costo teórico recalculado con fichas actuales.

Los paquetes personalizados no se registran como lotes. Para incluirlos en el control, se leen los pedidos entregados de `Pedidos_comunes` y `Pedidos_online` (fuente de verdad), deduplicados por origen/ID, y se reutiliza Product Mix sólo para filas de Elegidos/Personalizados. Cada sabor multiplica su ficha por las planchas indicadas en el Sheet; el empaque se suma por presentación. La cantidad se incluye aunque falte precio; sabores, empaque o cantidades no identificables se marcan como cobertura parcial. Se aplica únicamente cuando existe una fábrica inequívoca. Como el Sheet no registra hora de elaboración, `Fecha Entrega` se toma como día estimado de producción: desde el día siguiente al conteo inicial hasta el día del conteo final, ambos en fecha argentina. Un intervalo entre conteos del mismo día no permite asignar personalizados y se marca parcial. Los días límite pueden no coincidir exactamente con la hora del conteo. La fórmula completa es `stock esperado = stock contado inicial + entradas - otras salidas - consumo por lotes - consumo personalizado estimado`. Los personalizados se muestran en columna separada, no crean movimientos ni descuentos de stock y pueden cambiar retrospectivamente al editar fichas o el Sheet.
