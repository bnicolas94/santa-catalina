# 💰 Módulo de Caja

## 1. 📌 Descripción general

El módulo de **Caja** es el núcleo financiero del sistema. Su objetivo principal es controlar, registrar y auditar todos los flujos de dinero físico y digital interno de la empresa. 

Resuelve el problema de la trazabilidad del dinero mediante la separación del capital en múltiples "cajas" (Caja Madre, Caja Chica, Local, Mercado Pago, Mercado Pago Juani) y centraliza las entradas por ventas, salidas por gastos, transferencias internas y la conciliación (rendición) del dinero que ingresan los choferes de logística tras finalizar sus rutas.

---

## 2. 🧩 Componentes principales

### Frontend (`app/(dashboard)/caja`)
*   **`page.tsx`**: Es la interfaz concentradora (dashboard) de caja. Permite:
    *   Visualizar los saldos actuales de cada caja (dependiendo de la ubicación/rol del usuario).
    *   Listar y filtrar movimientos diarios (`MovimientoCaja`).
    *   Registrar, editar y eliminar ingresos/egresos manuales.
    *   Cargar transferencias entre distintas cajas.
    *   Controlar las "Rendiciones Pendientes", una función clave para cobrarle a los choferes lo recaudado en el día.
    *   Configurar conceptos de caja (`ConceptoCaja`).

### Backend (`app/api/caja`)
*   **`route.ts`**: Gestiona el CRUD principal de `MovimientoCaja`. Maneja validaciones estrictas de permisos por ubicación y Rol (ADMIN, FABRICA, LOCAL), asegurando que un cajero del local no pueda tocar la Caja Madre. 
    *   *Nota técnica:* Contiene lógica robusta para revertir saldos en las operaciones PUT y DELETE.
*   **`transferir/route.ts`**: Crea dos movimientos simultáneos (un egreso y un ingreso) en una transacción para mover fondos internamente.
*   **`rendiciones/route.ts`**: 
    *   `GET`: Cruza datos del módulo de _Rutas_ y _Pedidos_. Calcula automáticamente cuánto dinero en efectivo debe tener cada chofer en base a los pedidos cobrados.
    *   `POST`: Confirma la recepción del dinero, actualiza la caja chica y liquida la cuenta del chofer en `RendicionChofer`.
*   **`saldos/route.ts`** & **`conceptos/route.ts`**: APIs de soporte para gestionar categorías monetarias y permitir a administradores forzar/ajustar saldos globales.

---

## 3. 🔄 Flujo de funcionamiento

1. **Ingreso/Egreso Manual:** 
   El usuario abre el modal -> Selecciona tipo, origen (Ej. Local), concepto, monto y medio de pago -> El backend valida la ubicación del usuario -> Se inserta el `MovimientoCaja` -> Se actualiza el agregado en `SaldoCaja` a través de un `increment` o `decrement`.
2. **Conciliación Logística (Rendición):**
   *   El sistema (`GET /api/caja/rendiciones`) busca las `Rutas` de hoy y filtra los `Pedidos` de esa ruta cuyo estado sea "entregado" y el pago "efectivo". 
   *   Suma estos valores y los presenta en pantalla como expectativa ("Monto Esperado").
   *   El supervisor de caja cuenta los billetes del chofer y presiona "Controlado".
   *   El backend (`POST`) registra una `RendicionChofer` documentando el dinero esperado vs real (Diferencia) y crea automáticamente el `MovimientoCaja` enviando el dinero a "Caja Chica".
3. **Transferencia de Fondos (Ej. Local a Caja Madre):**
   El usuario llena el formulario de transferencia -> El backend ejecuta una Tx de base de datos -> Resta al origen -> Suma al destino -> Crea referencias para el historial.
4. **Depósito de un local:**
   Al informarlo, el importe sale de la Caja Chica y entra inmediatamente en la caja activa de la misma sede marcada como `recibeDepositos` (Caja Fuerte). El sobre queda pendiente de validación dentro de esa Caja Fuerte. El local no puede declarar un importe mayor al disponible en Caja Chica; la excepción exige el email y la contraseña de un ADMIN activo y deja una auditoría con el saldo, el monto y el administrador que autorizó. Al validar el sobre, cualquier diferencia se registra con contrapartidas en Caja Chica y Caja Fuerte. El administrador puede transferir el monto real desde la Caja Fuerte hacia otra caja o dejarlo allí; en este último caso no se crea otra transferencia ni se suma un segundo ingreso. Los depósitos históricos sin caja de recepción conservan su conciliación anterior y sólo pueden validarse con el destino anterior.

Los indicadores diarios de la pantalla de Caja muestran únicamente ingresos y egresos externos. Las transferencias internas y todos los movimientos vinculados a depósitos se conservan en el historial y modifican las cajas correspondientes, pero no inflan esos indicadores.
   Los usuarios que no son ADMIN pueden consultar el saldo y los movimientos de la Caja Fuerte, pero no crear, editar, anular, ajustar ni transferir movimientos manuales en ella. Su única operación sobre esa caja es `Depositar`, que usa el circuito controlado anterior.

---

## 4. 🔌 Interfaces y dependencias

Este módulo es un "hub" al que confluyen otros procesos de negocio:

*   **Pedidos (`Pedido`, `DetallePedido`):** Los movimientos de caja pueden estar atados a un `pedidoId` cuando un pedido de retiro en local se abona.
*   **Logística (`Ruta`, `Entrega`):** Dependencia estricta para calcular las rendiciones de manera automática sin ingreso manual (evita fraude).
*   **Empleados / Auth:** Dependencia fuerte para el control de accesos (Session del usuario, roles, y su atributo `ubicacionTipo`: FABRICA vs LOCAL).
    ADMIN puede activar una lista explícita de cajas por tipo de empleado. Mientras está desactivada, cada usuario conserva el alcance habitual de su sede. Al activarla, sólo puede consultar y operar las cajas seleccionadas —también en la imputación de facturas de Compras— aunque estén en otra sede. Esta selección no habilita el módulo Caja o Compras por sí sola y las Cajas Fuertes mantienen sus restricciones operativas.
*   **Mercado Pago (`MovimientoMercadoPago`):** Integración indirecta, los webhooks y operaciones digitales replican data en el sistema para que la caja muestre los ingresos virtuales en tiempo real junto al efectivo.

### Sincronización de egresos de Mercado Pago

El servidor solicita y descarga reportes settlement directamente de la API de la cuenta conectada. `npm start` inicia Next y activa el worker de `instrumentation.ts`; no se ejecuta durante el build ni en el CRM. Requiere un servidor Node persistente (Railway, sin suspensión por inactividad). `MP_REPORTES_AUTO=false` pausa el worker. No requiere mantener Caja abierta ni configurar otro cron; el endpoint cron autenticado puede usarse como respaldo.

El estado se guarda en `ConfiguracionGlobal` bajo claves `mp:reportes:auto:v1:<cuenta>`, incluyendo período pendiente, avance por fila y pendientes de revisión. Un lease mediante compare-and-swap coordina réplicas, botón y cron y vence en dos minutos. El primer recorrido recupera siete días; los siguientes avanzan hasta cinco minutos antes de la consulta con 48 horas de solapamiento. El avance persiste entre reinicios. Se consulta un reporte pendiente cada cinco minutos y se solicita nuevamente después de una hora si sigue sin aparecer; tras completar el período actual, se espera 15 minutos para el próximo. La demora real depende de la generación de MP. El worker procesa una fila por paso de 15 segundos, con llamadas HTTP acotadas.

Se verifica la cuenta mediante /users/me y se seleccionan archivos de esa cuenta y del período exacto. Se preservan las opciones existentes del reporte y se agregan columnas requeridas e inclusión de retiros cuando falta. HTTP 203, fallas de acceso o reportes malformados son errores visibles, nunca una actualización vacía exitosa. Los reportes admiten hasta 2 MB; los sin egresos también completan el período. La cola admite hasta 1000 pendientes y se detiene con error si requiere revisión.

Sólo SETTLEMENT negativos verificados por pago directo como approved, ARS y account_money se incorporan. Se exige ID, importe total pagado y fecha coincidentes; faltas de payer/collector se admiten por la evidencia del reporte, pero las contradicciones bloquean. No se usa el neto recibido por el destinatario. Cada creación de MP, movimiento, saldo y auditoría es atómica, Serializable y con bloqueo por mpId. La auditoría automática tiene actor nulo (sistema) y conserva ID y hash SHA256 del reporte.

Los candidatos manuales del mismo importe en mercado_pago dentro de ±3 días, registros MP sin vínculo, eventos repetidos, tipos no soportados y diferencias quedan pendientes sin descuento. Este criterio no detecta pagos agrupados ni cargados en otras cajas o fechas más alejadas. La automatización no concilia el saldo total de la billetera, ni revierte devoluciones, ni administra MP Juani.

Caja consulta el estado cada 15 segundos: última consulta, período revisado, incorporados y pendientes. **Revisar pendientes automáticos** abre una preview verificada de hasta 30 operaciones del mismo reporte. Se puede vincular una carga sugerida sin otro descuento; las decisiones requieren confirmación. **Conciliar reporte MP** conserva la importación manual de CSV de hasta 30 egresos para otros períodos. Ambas previews se firman por usuario/cuenta y vencen en 15 minutos; confirmar vuelve a validar el pago y las coincidencias dentro de la transacción.

---

## 5. 🗄️ Interacción con la base de datos

Todas las operaciones mutables están fuertemente protegidas bajo colecciones de `prisma.$transaction`.

**Tablas Principales:**
*   `MovimientoCaja`: (INSERT, UPDATE, DELETE). Historial nominal.
*   `SaldoCaja`: (UPDATE continuo). Caché o totalizador del estado financiero. Funciona con `increment` / `decrement`.
*   `RendicionChofer`: (INSERT, SELECT). Relaciona al empleado (chofer) con la desviación de fondos (dinero faltante o sobrante en su turno).
*   `ConceptoCaja`: (SELECT, INSERT). Tipificación (Gastos varios, Pago de sueldos, Venta mostrador, etc).

---

## 6. ⚠️ Consideraciones importantes

*   **Manejo de Fechas (Timezones):** Es un punto hiper-crítico de este módulo. Existe lógica en `route.ts` que determina:
    *   Si la transacción es *en el día de hoy*, usa `new Date()` (para registrar la hora exacta).
    *   Si la transacción indica *fecha pasada* (ej. cargar un gasto de ayer), fuerza la hora a mediodía UTC (`T12:00:00Z`). Esto previene el clásico bug donde, por desfases de zona horaria del servidor vs cliente, un movimiento insertado para el 5 de Mayo termina registrándose a las 23:00 del 4 de Mayo.
*   **Persistencia Doble (Movimiento vs Saldo):** Por diseño, la base de datos guarda un historial fila por fila y a la vez suma/resta en una tabla maestra `SaldoCaja`. Si se hace un CRUD sobre el movimiento sin tocar el saldo (o si la tx falla en el medio), la caja perderá coherencia.
*   **Restricciones de Ubicación:** Un usuario de `FABRICA` nunca verá la caja del `LOCAL` a menos que sea `ADMIN`. 

---

## 7. 🧪 Casos de prueba sugeridos

Al realizar modificaciones, verificar obligatoriamente:

1.  **Edición de Origen (Borde crítico):** Editar un movimiento y cambiar su origen de "Caja Madre" a "Local". Comprobar que en base de datos la caja madre *recupere* su dinero y el local *pierda o gane* en consonancia.
2.  **Eliminación (Reversión):** Eliminar el registro de una transferencia y validar que se deshizo la resta en la caja origen y la suma en el destino.
3.  **Seguridad Base:** Intentar disparar una petición POST simulando ser gerente del Local, pero mandando un payload de transferencia con `origen: caja_madre` (debería retornar 403 Forbidden).
4.  **Fecha histórica:** Crear un ingreso seleccionando fecha de hace 3 días. Comprobar en base que `fecha` coincida cronológicamente con aquel día (ignorando la hora actual).

---

## 8. 🚀 Posibles mejoras

*   ✅ **~~Refactorización de Lógica de Saldos:~~** IMPLEMENTADO. Se creó `lib/services/caja.service.ts` que centraliza toda la lógica de creación/edición/eliminación de movimientos y su impacto en `SaldoCaja`. Todos los módulos que interactúan con la caja (stock, liquidaciones, webhooks, flota, pedidos) ahora usan `CajaService.createMovimientoEnTx()` en lugar de duplicar la lógica manualmente.
*   **Modelo de Partida Doble (Asientos contables):** Para un sistema a gran escala empresarial, reemplazar la técnica de un solo movimiento + sumador de saldo por Asientos Contables estrictos (Debe/Haber por cada cuenta y cada transacción). Requiere migración de esquema y datos históricos.

---

### 🧠 Notas para futuras IAs o desarrolladores

*   **¡PELIGRO AL BORRAR / EDITAR!**: El proceso de `PUT` y `DELETE` ejecuta una reversión matemática del movimiento original antes de aplicar el nuevo. **Nunca toques esta sección del código (`app/api/caja/route.ts`) sin escribir pruebas o entender al 100% que revertir un ingreso implica un `decrement` y revertir un egreso implica un `increment`.**
*   **Agregar una nueva Caja**: Se hace desde `/cajas`. La caja comienza en cero, queda vinculada a una sede y aparece dinámicamente en Caja y Compras; no se agregan claves a listas del frontend.
*   **Mercado Pago**: Las cajas rotuladas como "MP" y "MP Juani" son virtuales. Cualquier ajuste o sincronización con estas debe tratar a las APIs como principal fuente de verdad, la sección de caja actúa aquí en modo espejo/visor.
*   **Fechas UTC vs Local**: **NO MODIFIQUES** la función anónima `(() => { if (!fecha) return new Date()... })()` en la creación de movimientos. Fue ajustada específicamente para solucionar un bug molesto de desfase horario. 

## Integración de ventas desde Google Sheets

ADMIN configura la integración en `/cajas/google-sheets`. Cada valor de la columna `Ubicación` se vincula con una sede y tiene destinos independientes para `Efectivo` y `Transferencia`. La configuración inicial reconoce `Local 1` como Local Gutierrez y `Villa Elisa` como Local Villa Elisa; la transferencia de Villa Elisa apunta a MP Juani. Las cajas que todavía no se definieron quedan pendientes y no alteran saldos.

El worker consulta `Pedidos_comunes` y `Pedidos_online` cada dos minutos. Lee `ID`, `Fecha/Hora`, `Fecha Entrega`, `Precio`, `Pago`, `Modalidad`, `Ubicación` y `Estado`. Sólo crea un ingreso cuando el estado normalizado es `entregado`, el medio es efectivo o transferencia, el importe y la fecha son válidos y existe una caja activa configurada. Para Delivery, `Fecha Entrega` es obligatoria y determina la fecha del ingreso en Caja y del filtro de la integración; `Fecha/Hora` sigue determinando si el pedido es posterior a la activación. La activación guarda su hora de inicio y no incorpora filas históricas anteriores. Un pedido nuevo que ya aparezca entregado después de esa hora sí se incorpora.

`MovimientoSheetCaja` conserva la identidad `spreadsheetId + hoja + externalId`, el estado observado, la huella financiera y el movimiento generado. Esa restricción y el bloqueo transaccional evitan duplicados entre worker, botón manual y réplicas. La creación del movimiento, la actualización del saldo, la auditoría de Caja y el vínculo externo se confirman en una misma transacción. Si precio, pago, ubicación, estado o fecha de entrega cambian después del registro, no se revierte dinero automáticamente: queda `REQUIERE_REVISION`. El Sheet se consulta en modo de sólo lectura y debe permitir lectura mediante enlace. Las fechas históricas de Delivery se regularizan con `scripts/regularizar_fechas_delivery_sheet.ts` tras un respaldo; la operación sólo modifica fechas verificadas y deja auditoría, sin crear ingresos ni cambiar saldos.
