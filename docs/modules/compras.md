# Módulo de Compras

## Órdenes de compra

`/compras/ordenes` permite emitir una lista de insumos por proveedor, con cantidades
positivas (también decimales), sede de destino y observaciones. Cada renglón puede
solicitar unidades sueltas o cajas/bultos, indicando cuántos bultos y cuántas unidades
contiene cada uno; el servidor calcula y conserva también el total en la unidad del
insumo. Los insumos asociados
al proveedor aparecen como opciones predeterminadas; se puede mostrar todo el catálogo activo.
La API `/api/compras/ordenes` valida proveedor e insumos activos y guarda cabecera y
renglones de forma atómica. Asigna un número correlativo y la fecha local argentina.
El historial es paginado y se puede filtrar por proveedor. La vista individual se
puede imprimir. Cada orden conserva copias de los nombres del proveedor y los
insumos, sus unidades y datos de contacto, incluso si se edita el catálogo después.
Las órdenes emitidas no se editan ni se eliminan. No generan movimientos de stock,
compras, gastos ni pagos; la factura efectiva se registra en el flujo habitual.
Requieren `permisoCompras` o ADMIN en página y API. La migración
`20261127120000_ordenes_compra` crea las dos tablas sin alterar compras anteriores.
La migración aditiva `20261215180000_ordenes_compra_bultos` incorpora dos campos
opcionales en los renglones. No actualiza órdenes históricas: los valores nulos se
interpretan como cantidades unitarias existentes.

## Modelo

`Compra` es la cabecera de una operación con proveedor. Conserva el total, lo
pagado, el estado, la sede y los datos de factura. Cada renglón se clasifica de
manera explícita:

- **Insumo con stock:** genera un `MovimientoStock` de tipo `entrada` y modifica
  las existencias globales y de la ubicación.
- **Gasto o servicio:** genera un `GastoOperativo` con
  `tipoRegistro = concepto_compra`, impacta en Costos y no crea ni modifica
  insumos.

Una misma factura puede combinar ambos tipos.

Los pagos generan un `GastoOperativo` técnico con
`tipoRegistro = pago_proveedor` y uno o más `MovimientoCaja`. Este registro no
vuelve a computarse como costo: el costo del período surge de los movimientos
de stock y de los conceptos de gasto de la factura.

## Invariantes

- El total de una compra es la suma de sus movimientos de stock y conceptos de
  gasto.
- `Compra.montoPagado` es la fuente de verdad del pago. En los movimientos de
  stock se conserva únicamente la parte proporcional que corresponde a esos
  renglones.
- `estadoPago` se deriva de ambos montos: `pendiente`, `a_cuenta` o `pagado`.
- Una factura con varios ítems se paga y elimina como una única compra.
- Crear, editar, pagar o eliminar actualiza stock global y stock por ubicación
  dentro de la misma transacción.
- Eliminar una compra revierte cada movimiento de caja mediante `CajaService`,
  incluyendo pagos divididos y pagos posteriores.
- Editar el costo nunca crea, elimina ni modifica pagos existentes. Si el nuevo
  total fuese menor que lo ya pagado, la edición se rechaza.
- Al final de la carga y edición integral se puede ingresar un descuento en pesos
  y sumar opcionalmente IVA 21%. El descuento se aplica primero y el IVA se calcula
  sobre el neto resultante. Ambos se distribuyen entre los ítems para que la
  cabecera, los costos y el pago conserven el mismo total; si no se activa IVA, los
  importes se toman como valores finales con IVA incluido.
- Cada ítem de stock compara su costo unitario final (después de descuento e IVA)
  con el `precioUnitario` vigente del insumo y muestra el porcentaje de aumento,
  descenso o ausencia de cambio antes de confirmar. Es sólo una vista previa: los
  históricos no se alteran y el valor vigente se actualiza únicamente si permanece
  marcada la opción correspondiente del ítem.
- Un gasto o servicio exige descripción y categoría; nunca crea un `Insumo`.
- Los conceptos de gasto permiten cantidad opcional positiva (también decimal),
  guardada en `GastoOperativo.cantidad`. Es informativa: no afecta stock ni multiplica
  el costo total del renglón. Los históricos sin cantidad siguen sin especificar,
  incluso al abrir su edición.
- El listado de facturas con gastos se muestra en páginas de diez, permite buscar por
  proveedor, número, sede, descripción o categoría y resume los conceptos extensos.
  La paginación es sólo visual y no altera la información ni el orden cronológico.
- El detalle desplegable de la cuenta corriente identifica la sede de destino de cada
  factura. Las facturas históricas del mismo proveedor y número no se agrupan si
  pertenecen a sedes distintas.
- Los insumos inactivos pueden sugerirse como descripción de un gasto para
  conservar nombres habituales. Elegir esa sugerencia no vincula el concepto
  al inventario, no reactiva el insumo y no genera movimientos de stock.

## Migración

La migración `20260811180000_compras_facturas` es estrictamente aditiva. Crea la
tabla y las relaciones opcionales, pero no copia, actualiza ni elimina ninguna
fila histórica. Los movimientos existentes conservan sus campos originales y
se muestran mediante el flujo de compatibilidad; las compras nuevas utilizan
la cabecera `Compra`.

Debe aplicarse antes de desplegar el código con `npm run db:deploy` y con un
backup reciente de la base de datos.

La migración `20260902120000_clasificar_conceptos_compra` agrega únicamente la
columna nullable `tipo_registro` y su índice. No actualiza ni elimina filas
históricas; los registros anteriores quedan con valor nulo.

La migración `20260903120000_cantidad_conceptos_compra` agrega sólo la columna
nullable `cantidad`, sin default, backfill ni cambios de importes o pagos.
Aplicar con respaldo antes de desplegar el código que utiliza este campo.
