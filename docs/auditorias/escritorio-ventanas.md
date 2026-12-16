# Revisión del escritorio del 16/12/2026

Se localizaron las 63 entradas de lib/escritorio.ts en 44 páginas. Las entradas con parámetros se agrupan por página. La tabla registra referencias directas en page.tsx a modal-overlay, etiquetas table y unidades vh. Un guion indica que el patrón no aparece en ese archivo. Los componentes importados pueden agregar otros elementos.

| Página | Entradas | Diálogo común | Tabla | Altura vh |
| --- | ---: | --- | --- | --- |
| /productos | 1 | Sí | Sí | — |
| /insumos | 1 | Sí | Sí | Sí |
| /conteos-insumos | 1 | — | Sí | — |
| /costos/transferencias | 1 | Sí | Sí | Sí |
| /stock-sucursales | 1 | — | — | — |
| /stock-sucursales/central | 1 | — | — | — |
| /compras | 1 | Sí | Sí | — |
| /compras/ordenes | 1 | — | — | — |
| /proveedores | 1 | Sí | Sí | — |
| /costos | 1 | Sí | Sí | — |
| /costos/mermas | 1 | Sí | Sí | — |
| /costos/categorias | 1 | Sí | Sí | — |
| /caja | 1 | Sí | Sí | Sí |
| /pedidos | 1 | Sí | Sí | — |
| /clientes | 1 | Sí | Sí | — |
| /importar | 1 | — | Sí | — |
| /logistica/repartos | 1 | — | Sí | — |
| /logistica/flota | 1 | — | Sí | — |
| /logistica/flota/vehiculos | 1 | — | Sí | — |
| /logistica/flota/asignacion | 1 | — | Sí | — |
| /logistica/flota/gastos | 1 | — | Sí | — |
| /logistica/choferes | 1 | — | Sí | — |
| /produccion | 1 | Sí | Sí | — |
| /produccion/pantalla | 1 | — | Sí | — |
| /produccion/posicionamiento | 1 | Sí | Sí | — |
| /produccion/historial | 1 | — | Sí | — |
| /reportes | 1 | — | — | — |
| /reportes/pedidos-online | 1 | — | — | — |
| /reportes/pedidos-local | 1 | — | Sí | — |
| /reportes/pedidos-conjunto | 1 | — | — | — |
| /reportes/reservas-fiestas | 1 | — | Sí | — |
| /reportes/whatsapp | 1 | — | Sí | — |
| /empleados | 20 | Sí | Sí | Sí |
| /empleados/remotos | 1 | — | — | — |
| /empleados/liquidacion-semanal | 1 | — | — | — |
| /empleados/analytics | 1 | — | — | — |
| /evaluaciones-candidatos | 1 | — | Sí | — |
| /diario-errores | 1 | — | — | — |
| /voz-cliente | 1 | — | Sí | — |
| /sedes | 1 | Sí | Sí | — |
| /cajas | 1 | Sí | Sí | — |
| /cajas/google-sheets | 1 | — | Sí | — |
| /cajas/google-sheets/stock | 1 | — | Sí | — |
| /pedidos-online-excel | 1 | — | Sí | — |

## Verificación en Edge

Pasaron los 19 casos de `node scripts/verificar-ventanas.mjs`. Se probaron tres estructuras de diálogo con tabla ancha, contenido largo y tres acciones en 1250×530, 920×400, 680×500, 430×360, 430×260 y 1440×900. En 430×260 se comprueba que el pie sea alcanzable al desplazarse. También se verificó el desplazamiento de producción en 1000×260.

## Pendiente en el ejecutable con sesión

1. Abrir Caja, Transferencias y Personal en mosaico. Revisar selectores desplegables, mensajes de validación y navegación por teclado sin confirmar operaciones.
2. Probar tablas con datos reales en Compras, Proveedores y Reportes. Comprobar que la última columna sea alcanzable al reducir el ancho.
3. Comprobar los diálogos propios de Personal, las gráficas de Calidad y la pantalla de Producción con zoom de Windows al 125 % y 150 %. Comparar impresión y vista tradicional.

Las mediciones usan HTML de prueba y estilos del proyecto. No acreditan una revisión visual de las páginas autenticadas.
