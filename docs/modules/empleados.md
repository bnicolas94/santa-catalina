# 👥 Módulo: Empleados, Asistencia y Liquidaciones

## 1. 📌 Descripción general

El módulo de **Empleados** es el núcleo de la gestión de recursos humanos del sistema. Su propósito es centralizar la información de los colaboradores, automatizar el control de asistencia mediante relojes biométricos y simplificar el proceso de liquidación de sueldos y haberes.

### Problemas que resuelve:
* **Digitalización del Legajo**: Sustituye el seguimiento manual de datos personales, bancarios y contractuales.
* **Automatización de Asistencia**: Procesa fichadas reales para calcular tardanzas, ausencias y horas extras sin intervención humana constante.
* **Integración Financiera**: Vincula el pago de sueldos directamente con el flujo de caja (`MovimientoCaja`), manteniendo la integridad contable.
* **Cálculos Complejos**: Automatiza el cálculo de SAC (Aguinaldo), vacaciones y liquidaciones finales según la LCT (Ley de Contrato de Trabajo) argentina.

---

## 2. 🧩 Componentes principales

El módulo está estructurado en una arquitectura de servicios desacoplados:

### 📄 Archivos y Responsabilidades

| Archivo | Responsabilidad |
| :--- | :--- |
| `empleado.service.ts` | Gestión CRUD de empleados. Maneja validaciones de unicidad (DNI, Email, Código Biométrico) y estados (Activo/Inactivo). |
| `asistencia.service.ts` | Motor de procesamiento de fichadas. Importa datos de relojes, normaliza IDs y detecta tardanzas y ausencias automáticamente. |
| `payroll.service.ts` | Lógica de negocio para liquidaciones periódicas (Semanales/Mensuales). Calcula haberes, horas extras compensadas, feriados y descuentos de préstamos. |
| `liquidacion-final.service.ts` | Especializado en cálculos de desvinculación (Renuncia, Despido). Proyecta indemnizaciones, SAC proporcional y vacaciones no gozadas. |
| `EmpleadoDialog.tsx` | Componente de UI para edición y creación, integrando la lógica de validación frontal. |
| `WeeklyPayrollModal.tsx` | Interfaz interactiva para revisar y confirmar liquidaciones antes de impactar en caja. |

---

## 3. 🔄 Flujo de funcionamiento

### A. Gestión de Legajos
1. Se crea el empleado asignándole un **Rol** y un **Turno**.
2. La configuración salarial sigue una **cascada de prioridad**:
   `Empleado (Config Específica) -> Rol (Valores por Defecto) -> Saldo Base Global`.
3. El rol define accesos independientes por módulo. `ADMIN` puede configurar excepciones por empleado desde **Accesos individuales** con tres estados: heredar, permitir o denegar. La sesión resuelve rol → excepción individual → regla operativa obligatoria y aplica el resultado tanto a la página como a sus APIs. `ADMIN` conserva acceso total y el personal de una sede `LOCAL` conserva Caja aunque exista una denegación individual.
4. En **Tipos de empleado**, ADMIN puede limitar las cajas de un rol mediante una lista explícita. Sin límite se conserva el alcance por sede; con límite sólo se exponen las cajas elegidas en Caja y en los pagos de Compras. La lista complementa los permisos de módulo: no los reemplaza ni habilita operaciones reservadas sobre Caja Fuerte.
4. El rol guarda una jornada diaria esperada como plantilla. Desde Tipos de empleado, `ADMIN` puede aplicarla masivamente a todas las fichas vinculadas; la operación no modifica liquidaciones ya pagadas y las altas futuras toman ese valor al elegir el rol.
5. La lista y la ficha individual permiten imprimir una carátula A4 del legajo con identificación, asignación laboral, control documental y observaciones. Desde la lista se pueden seleccionar varios empleados y emitir una tanda con una hoja por persona. La carátula omite importes salariales.

### B. Ciclo de Asistencia Diaria
El fichado de home office se habilita por empleado desde la pestaña Reloj de su ficha. Requiere una cuenta activa con email y contraseña. En `/mi-fichado`, el propio empleado registra entrada, inicio y fin de descanso, y salida; la API usa la sesión y el reloj del servidor, rechaza acciones fuera de orden y muestra los movimientos del día argentino. El comienzo de un descanso se conserva como `salida` y su fin como `entrada`, ambos con un `origen` remoto identificable. Así el tiempo de descanso no se suma en la liquidación. La pantalla muestra en vivo el trabajo efectivo (incluido el tramo abierto como estimación), los descansos acumulados y lo que falta para la jornada prevista. Usa el reloj del servidor como referencia y refresca las marcas periódicamente, al volver a la pestaña y al restaurar la app. El refresco continúa después de errores de red y una jornada anterior se oculta al comenzar el día argentino siguiente; sólo los tramos cerrados se confirman para liquidación. Si vence la sesión, se ofrece volver a ingresar. `/empleados/remotos` reúne a los empleados activos habilitados, con estado según su última fichada, trabajo efectivo, descansos y jornada prevista del día. La API `/api/empleados/remotos` consulta las marcas en lote y requiere `permisoPersonal` o ADMIN; la vista refresca cada 30 segundos y al volver a la pestaña. El estado no mide conexión a la aplicación. Una jornada finalizada no se reabre desde el portal; RR. HH. corrige errores desde sus herramientas habituales. La habilitación está desactivada por defecto.

1. El empleado ficha en el reloj biométrico.
2. Los registros se importan vía `AsistenciaService.importarFichadas`.
3. El sistema normaliza el código (ej. `00012` -> `12`) y busca el `empleadoId`.
4. Si hay tardanza (superando la tolerancia del turno), se genera automáticamente un registro en `Inasistencia` con tipo `TARDANZA`.
5. Las fichadas e inasistencias sólo alimentan el historial de asistencia: nunca crean sanciones. Toda sanción o apercibimiento requiere una emisión manual desde RR. HH.; las sanciones automáticas antiguas se conservan como historial.

### C. Ciclo de Liquidación (Semanal/Mensual)
1. El administrador inicia el proceso desde el Dashboard.
2. `PayrollService.calcularSueldoSemanal` genera una vista previa basada en fichadas reales.
3. Se restan automáticamente las cuotas de **Préstamos Activos**.
4. Al confirmar, se crea una `LiquidacionSueldo`, se marcan las cuotas como pagadas y se genera un **Egreso de Caja**.

---

## 4. 🔌 Interfaces y dependencias

* **Base de Datos (Prisma)**: Interactúa con más de 10 modelos (ver sección 5).
* **Módulo de Caja**: Dependencia crítica. Usa `CajaService` para registrar los egresos por pagos de sueldos.
* **Event Bus**: Emite eventos (`empleado:created`, `liquidacion:created`) para que otros módulos (ej. Reportes o Alertas) reaccionen.
* **Librerías Externas**:
    * `bcryptjs`: Seguridad de contraseñas.
    * `utils/horas.ts`: Utilidades core para manipulación de rangos horarios y redondeo.

---

## 5. 🗄️ Interacción con la base de datos

### Tablas Involucradas

* **`Empleado`**: Datos maestros, configuración salarial y relaciones jerárquicas.
* **`PermisoEmpleado`**: Excepciones de acceso por usuario. Guarda módulo, decisión permitir/denegar, fecha y administrador que realizó el cambio; la ausencia de registro significa heredar del rol. El acceso general a Personal puede refinarse en Legajos, Asistencia y horarios, Liquidaciones y recibos, Préstamos, Sanciones y Selección de personal. El permiso general heredado habilita todos los submódulos; una excepción interna modifica sólo su función. Ropa de trabajo conserva acceso exclusivo de ADMIN.
* **`FichadaEmpleado`**: Logs de entrada/salida (`reloj` vs `manual`).
* **`Inasistencia`**: Registro de ausencias, tardanzas y licencias.
* **`Sancion`**: Documento disciplinario emitido exclusivamente de forma manual. `alertaId` permanece sólo para identificar registros automáticos históricos.
* **`PrestamoEmpleado` / `CuotaPrestamo`**: Gestión de adelantos y préstamos con descuento automático en liquidación.
* **`LiquidacionSueldo`**: Registro histórico de haberes pagados.
* **`LiquidacionFinal`**: Registro de desvinculaciones.
* **`HistorialSalarial`**: Auditoría inmutable de cambios efectivos de sueldo y valor de hora extra, tanto individuales como heredados por tipo de empleado.

### Operaciones Críticas
* **`SELECT`**: Consultas pesadas en `PayrollService` que incluyen `fichadas`, `inasistencias` y `prestamos` en un solo periodo.
* **`UPDATE` (Soft Delete)**: La desactivación de un empleado cambia el flag `activo` pero **nunca** borra el registro para preservar el historial de liquidaciones.
* **`TRANSACTION`**: El proceso de liquidación final y periódica usa transacciones de Prisma para asegurar que el pago en caja y la marca de cuotas pagadas ocurra de forma atómica.
* **Cambios salariales**: La actualización del valor y la creación de su registro de historial ocurren en una misma transacción. El historial no reescribe liquidaciones anteriores.

---

## 6. ⚠️ Consideraciones importantes

* **Idempotencia**: El importador de fichadas verifica `empleadoId + fechaHora + tipo` para evitar duplicar registros si se carga el mismo archivo dos veces.
* **Timezones**: Las comparaciones de horas para tardanzas deben ser precisas. El sistema normaliza a la fecha local del servidor para comparar con los strings de "HH:mm" de los turnos.
* **Horas Extras**: El excedente sobre la jornada esperada se liquida al minuto real. La actualización masiva por rol cambia la referencia futura de cada ficha, no los snapshots históricos.
* **Feriados**: El sistema busca en la tabla `Feriado` para aplicar el recargo (habitualmente 100%) sobre las horas trabajadas.
* **Recibos semanales**: Los modelos A y B identifican empleado, DNI, fecha de ingreso y rango exacto liquidado, con una constancia narrativa de recepción que no implica renuncia de derechos. Los feriados y las licencias pagas por enfermedad se informan desde cada jornada histórica, con fecha, unidad y valor, separándolos del sueldo regular para no duplicar importes. El Modelo A los integra en su leyenda clásica y el Modelo B los expone en la tabla detallada.
* **Confirmación semanal selectiva**: La previsualización permite elegir uno, varios o todos los empleados. Los totales, alertas, cajas y egresos se limitan a la selección; quienes no se confirman permanecen disponibles para liquidar después dentro del mismo período. Los seguimientos mensuales mixtos siguen siendo informativos y no pueden seleccionarse como pagos semanales.
* **Pantalla de liquidación semanal**: El flujo completo se abre en `/empleados/liquidacion-semanal` dentro del layout de Personal. No usa overlay ni se cierra por clic externo; aprovecha todo el ancho disponible y mantiene encabezado y acciones visibles durante la revisión.
* **Recibos de liquidación final**: Todos los motivos y ambos modelos de impresión identifican expresamente la fecha de inicio de la relación laboral. Cuando está disponible también muestran la fecha de egreso; los históricos sin fecha de ingreso informada no inventan ese dato.
* **Anulación de liquidaciones finales**: Sólo `ADMIN` puede anularlas desde Reporte de Pagos y debe indicar un motivo. La operación conserva el comprobante como anulado, genera un ingreso compensatorio en la misma caja, restaura las cuotas identificadas y reactiva al empleado si no existe otra liquidación final vigente. Las liquidaciones históricas con descuentos sin cuotas vinculadas se bloquean para revisión manual; nunca se infieren cuotas por monto o fecha.
* **Reporte de pagos**: La grilla, la impresión de recibos seleccionados y la planilla resumen se ordenan alfabéticamente por nombre completo, de A a Z, con comparación en español que ignora diferencias de acentos y mayúsculas.
  El mismo reporte agrupa el dinero efectivamente pagado por `MovimientoCaja.cajaOrigen`, usando sólo egresos vigentes vinculados a cada liquidación. La caja reasignada por una corrección auditada se refleja inmediatamente. Los históricos positivos sin movimiento vinculado se muestran como **Sin caja registrada** y nunca se atribuyen por descripción o por sede. La planilla impresa incluye el mismo resumen por caja.
* **Orden del personal**: El padrón se ordena por apellido y luego por nombres, ignorando mayúsculas y acentos, y se presenta como `Apellido, Nombres`. Los registros históricos sin apellido quedan al final sin inventar ese dato.
* **Participación en nómina**: `Empleado.incluidoNomina` separa el acceso al sistema de la participación salarial. Desmarcarlo conserva el estado activo, las credenciales, el rol y los permisos, pero excluye a la persona de liquidaciones semanales, masivas y Express, cierres mixtos, SAC, vacaciones, horas extras y feriados adeudados. El historial ya generado se conserva.
* **Recibo semanal Modelo B**: incorpora un cuadro compacto de las jornadas efectivamente trabajadas con fecha, primera entrada, última salida, horas liquidadas y horas extras de cada día. El detalle se toma del desglose diario congelado en la liquidación; imprimir o reimprimir no consulta ni recalcula fichadas posteriores. Los días sin horas trabajadas no ocupan renglones y las licencias o feriados continúan identificándose en los conceptos del recibo.
* **Despido durante el período de prueba**: Para relaciones iniciadas desde el 09/07/2024, el despido sin causa anterior al aniversario de seis meses se identifica como período de prueba. En egresos desde el 06/03/2026 no se calculan indemnización por antigüedad, preaviso ni integración del mes; se mantienen los conceptos devengados, como días trabajados, SAC proporcional y vacaciones no gozadas. El recibo identifica las fechas, el artículo 92 bis y deja claro que la firma acredita el pago sin renunciar a derechos. Los egresos históricos anteriores conservan la regla de preaviso vigente en su fecha.
* **Vacaciones no gozadas en una liquidación final**: El proporcional del artículo 156 se calcula únicamente sobre la fracción del año comprendida por la relación laboral: desde la fecha de ingreso o el 1 de enero, lo que resulte posterior, hasta el egreso inclusive. Se usa la escala anual por antigüedad, el divisor real de 365/366 días y el valor vacacional `sueldo / 25`; nunca se computa tiempo anterior al ingreso.

---

## 7. 🧪 Casos de prueba sugeridos

1. **Importación Biométrica**: Cargar un archivo con códigos de empleados inexistentes y verificar que se reporten los errores sin abortar el proceso.
2. **Compensación de Tardanzas**: Un empleado llega 30 min tarde un día y hace 1 hora extra otro. Verificar que la liquidación refleje 0.5hs extras netas.
3. **Préstamos Concurrentes**: Un empleado con 2 préstamos activos. Verificar que se descuente la cuota de ambos en la misma liquidación.
4. **Liquidación Express**: Realizar una liquidación manual (sin fichadas) y verificar que el impacto en caja sea correcto.

---

## Ropa de trabajo

El stock de remeras y buzos es general y se identifica por prenda y talle. Sólo `ADMIN` accede a sus pantallas y APIs. Cada ingreso o ajuste requiere un motivo y produce un `MovimientoUniforme` con responsable y saldo posterior.

Una entrega registra al empleado, la fecha local de Argentina, el administrador y el detalle de prendas y talles. En una transacción se comprueba el saldo, se descuentan las unidades y se escriben los movimientos. La anulación conserva la entrega, exige motivo y restituye únicamente las unidades de las entregas creadas con el nuevo circuito. Las entregas anteriores permanecen sin talle histórico ni impacto retroactivo sobre el stock.

La constancia imprimible sigue los campos del Anexo I de la Resolución SRT 299/11: una hoja por trabajador con renglones de entrega y firma manuscrita por renglón. Razón social y CUIT, domicilio por sede y EPP necesarios por puesto se configuran en el módulo. Modelo, marca y certificación se configuran por prenda/talle y se fotografían al entregar. La impresión es de sólo lectura y se bloquea cuando faltan datos exigidos. Las entregas anteriores sin detalle permanecen en el historial y no se inventan como renglones de la nueva constancia.

Fuente oficial: https://www.argentina.gob.ar/normativa/nacional/norma-180669/texto

## 8. 🚀 Posibles mejoras

* **Notificaciones Push/Email**: Avisar al administrador cuando un documento de empleado (ej. Carnet de conducir) esté por vencer.
* **Portal del Empleado**: Interfaz para que cada colaborador pueda ver sus recibos y solicitar préstamos.
* **Integración con AFIP**: Generación automática de archivos para el Libro de Sueldos Digital.
* **Reconocimiento Facial**: Reemplazar la importación manual de archivos por una API que conecte directamente con relojes biométricos inteligentes.

---

### 🧠 Notas para futuras IAs o desarrolladores

> [!IMPORTANT]
> **Regla de Oro**: Nunca uses `.delete()` sobre el modelo `Empleado`. Siempre usa `softDelete` (marcar `activo: false`). El borrado físico romperá la integridad referencial de años de liquidaciones y movimientos de caja.

* **Dependencia Crítica**: Si modificas `PayrollService.calcularSueldoSemanal`, asegúrate de no romper la lógica de compensación de tardanzas, ya que es una regla de negocio sensible aceptada por el gremio/empresa.
* **Cuidado con las Fichadas**: El campo `origen` es vital para auditoría. Las fichadas `reloj` tienen prioridad de veracidad sobre las `manual`.
* **Préstamos**: El sistema está diseñado para que una cuota "vuelva a pendiente" si se revierte una liquidación. Ten cuidado con las funciones que manipulan el estado de las cuotas fuera de las transacciones oficiales.

---
**Documentación generada por:** Antigravity AI  
**Fecha:** 15 de Mayo de 2026  
**Módulo:** `empleados`
