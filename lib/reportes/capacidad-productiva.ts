import { normalizarTexto } from '@/lib/google-sheets-caja'
import { interpretarLineasPaquetes, interpretarSaboresVentaRapida, type ReportePedidosOnline } from './pedidos-online'
import { interpretarSaboresElegidos } from '@/lib/pedidos-online-excel'
import { rangoProduccionArgentina, type LoteReporteProduccion } from './produccion'

export type UnidadCapacidad = 'gutierrez_estandar' | 'gutierrez_personalizados' | 'villa_elisa'
export type FamiliaCapacidad = '48 Jamón y Queso' | '24 Jamón y Queso' | '48 Clásicos' | '48 Especiales' | 'Elegidos comunes' | 'Personalizados' | 'Premium' | 'Otros o no clasificados'
export type OrigenCapacidad = 'registrado' | 'estimado'
export type FiltrosCapacidad = { desde: string; hasta: string; unidad?: UnidadCapacidad | ''; fabrica?: 'gutierrez' | 'villa_elisa' | ''; familia?: FamiliaCapacidad | ''; origen?: OrigenCapacidad | '' }
export type IncidenciaCapacidad = { origen: string; id: string; fecha: string | null; producto: string; cantidad: string; motivo: string; planchasExcluidas: number | null }
export type LoteCapacidad = LoteReporteProduccion & { ubicacion: { nombre: string; tipo: string } }
export type ProductoCapacidad = { nombre: string; codigoInterno: string; presentaciones: { cantidad: number }[] }
export type VarianteCapacidad = { codigo: string; nombre: string }
export type SedeCapacidad = { clave: string; nombre: string }
type Evento = { fecha: string; unidad: UnidadCapacidad; familia: FamiliaCapacidad; origen: OrigenCapacidad; planchas: number; sandwiches: number; paquetes: number; bruto: number; rechazos: number; estimadoConversion: boolean }

export const unidadesCapacidad: UnidadCapacidad[] = ['gutierrez_estandar', 'gutierrez_personalizados', 'villa_elisa']
export const familiasCapacidad: FamiliaCapacidad[] = ['48 Jamón y Queso', '24 Jamón y Queso', '48 Clásicos', '48 Especiales', 'Elegidos comunes', 'Personalizados', 'Premium', 'Otros o no clasificados']
const etiquetas: Record<UnidadCapacidad, string> = { gutierrez_estandar: 'Gutiérrez estándar', gutierrez_personalizados: 'Gutiérrez personalizados', villa_elisa: 'Villa Elisa' }
const diaMs = 86_400_000
const sumarDia = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * diaMs).toISOString().slice(0, 10)

export function validarFiltrosCapacidad(f: FiltrosCapacidad) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(f.hasta)) throw new Error('Indicá fechas válidas (AAAA-MM-DD).')
    const rango = rangoProduccionArgentina(f.desde, f.hasta)
    if (f.unidad && !unidadesCapacidad.includes(f.unidad)) throw new Error('Unidad productiva inválida.')
    if (f.fabrica && !['gutierrez', 'villa_elisa'].includes(f.fabrica)) throw new Error('Fábrica inválida.')
    if (f.familia && !familiasCapacidad.includes(f.familia)) throw new Error('Familia inválida.')
    if (f.origen && !['registrado', 'estimado'].includes(f.origen)) throw new Error('Origen inválido.')
    return rango
}

function presentacionLote(lote: LoteCapacidad) {
    const distribucion = Array.isArray(lote.distribucion) ? lote.distribucion : []
    const baseId = (distribucion[0] as { presentacionId?: unknown } | undefined)?.presentacionId
    const movimientos = [...new Set(lote.movimientosProducto.map(m => m.presentacionId))]
    const presentaciones = lote.producto.presentaciones
    const exacta = presentaciones.find(p => p.id === baseId)
        ?? (movimientos.length === 1 ? presentaciones.find(p => p.id === movimientos[0]) : undefined)
        ?? (presentaciones.length === 1 ? presentaciones[0] : undefined)
    if (exacta) return { cantidad: exacta.cantidad, estimada: false }
    const fallback = lote.producto.planchasPorPaquete * 8
    return { cantidad: fallback, estimada: true }
}

function familiaEstandar(codigo: string, cantidad: number): FamiliaCapacidad | null {
    if (codigo === 'JQ' && cantidad === 48) return '48 Jamón y Queso'
    if (codigo === 'JQ' && cantidad === 24) return '24 Jamón y Queso'
    if (codigo === 'CLA' && cantidad === 48) return '48 Clásicos'
    if (codigo === 'ESP' && cantidad === 48) return '48 Especiales'
    return null
}

function codigoProducto(nombre: string, cantidad: number, productos: ProductoCapacidad[]): string | null {
    const clave = normalizarTexto(nombre)
    const conocidos: Record<string, string> = {
        'jamon y queso': 'JQ', 'surtido clasico': 'CLA', 'surtidos clasicos': 'CLA',
        'surtido especial': 'ESP', 'surtidos especiales': 'ESP',
    }
    const coincidencias = productos.filter(p => p.presentaciones.some(x => x.cantidad === cantidad) &&
        (normalizarTexto(p.nombre) === clave || normalizarTexto(p.codigoInterno) === clave || p.codigoInterno === conocidos[clave]))
    return coincidencias.length === 1 ? coincidencias[0].codigoInterno : null
}

function lineasPedidoCapacidad(producto: string, cantidad: string) {
    const directas = interpretarLineasPaquetes(producto, cantidad)
    if (directas) return { lineas: directas, notaLibre: false }
    // Pedidos_comunes antepone «Turno: …» a algunas ventas rápidas. Sólo se
    // quita esa línea cuando el bloque de sabores sigue inmediatamente.
    const sinTurno = producto.replace(/^turno:[^\r\n]*\r?\n(?:\s*\r?\n)*/i, '')
    if (sinTurno !== producto && /^=+\s*sabores personalizados\s*=+/i.test(normalizarTexto(sinTurno))) {
        const lineas = interpretarLineasPaquetes(sinTurno, cantidad)
        if (lineas) return { lineas, notaLibre: false }
    }
    // Operación confirmó que el bloque validado representa los sándwiches
    // aunque exista una nota libre anterior sobre preparación, pago u otro producto.
    const inicioBloque = producto.search(/=+\s*sabores personalizados\s*=+/i)
    if (inicioBloque < 0) return null
    const lineas = interpretarLineasPaquetes(producto.slice(inicioBloque), cantidad)
    return lineas ? { lineas, notaLibre: true } : null
}

function percentil(valores: number[], porcentaje: number) {
    if (!valores.length) return null
    const ordenados = [...valores].sort((a, b) => a - b)
    const indice = (ordenados.length - 1) * porcentaje
    const inferior = Math.floor(indice)
    return ordenados[inferior] + (ordenados[Math.ceil(indice)] - ordenados[inferior]) * (indice - inferior)
}

export function calcularCapacidadProductiva(input: {
    filtros: FiltrosCapacidad; lotes: LoteCapacidad[]; pedidos: ReportePedidosOnline;
    productos: ProductoCapacidad[]; sedes: SedeCapacidad[]; variantes: VarianteCapacidad[]; actualizado: string;
    errorFuentePedidos?: string
}) {
    const { filtros, lotes, pedidos, productos, sedes, variantes, actualizado, errorFuentePedidos } = input
    const rango = validarFiltrosCapacidad(filtros)
    const incidencias: IncidenciaCapacidad[] = []
    const eventos: Evento[] = []
    const incidencia = (origen: string, id: string, fecha: string | null, producto: string, cantidad: string, motivo: string,
        planchasExcluidas: number | null = null, contexto: { unidad?: UnidadCapacidad; familia?: FamiliaCapacidad; dato?: OrigenCapacidad } = {}) => {
        if (filtros.unidad && contexto.unidad && contexto.unidad !== filtros.unidad) return
        if (filtros.fabrica && contexto.unidad && (contexto.unidad === 'villa_elisa' ? 'villa_elisa' : 'gutierrez') !== filtros.fabrica) return
        if (filtros.familia && contexto.familia && contexto.familia !== filtros.familia) return
        if (filtros.origen && contexto.dato && contexto.dato !== filtros.origen) return
        incidencias.push({ origen, id, fecha, producto, cantidad, motivo, planchasExcluidas })
    }
    if (errorFuentePedidos) incidencia('Pedidos_comunes / Pedidos_online', 'FUENTE', null, '', '', errorFuentePedidos)
    const agregar = (evento: Evento) => {
        if (filtros.unidad && evento.unidad !== filtros.unidad) return
        if (filtros.fabrica && (evento.unidad === 'villa_elisa' ? 'villa_elisa' : 'gutierrez') !== filtros.fabrica) return
        if (filtros.familia && evento.familia !== filtros.familia) return
        if (filtros.origen && evento.origen !== filtros.origen) return
        eventos.push(evento)
    }

    for (const lote of lotes) {
        if (lote.estado === 'cancelado' || lote.estado === 'en_produccion') continue
        const fecha = lote.fechaProduccion.toISOString().slice(0, 10)
        if (fecha < filtros.desde || fecha > filtros.hasta) continue
        const nombreFabrica = normalizarTexto(lote.ubicacion.nombre)
        if (!['gutierrez', 'central', 'villa elisa'].some(x => nombreFabrica.includes(x)) || lote.ubicacion.tipo !== 'FABRICA') {
            incidencia('ERP lotes', lote.id, fecha, lote.producto.nombre, String(lote.unidadesProducidas), 'Lote fuera de la unidad estándar de Gutiérrez')
            continue
        }
        const bruto = lote.unidadesProducidas, rechazos = lote.unidadesRechazadas
        if (!Number.isSafeInteger(bruto) || bruto <= 0 || !Number.isSafeInteger(rechazos) || rechazos < 0 || rechazos > bruto) {
            incidencia('ERP lotes', lote.id, fecha, lote.producto.nombre, String(bruto), 'Cantidades brutas o rechazadas inválidas', null, { unidad: 'gutierrez_estandar', dato: 'registrado' })
            continue
        }
        const presentacion = presentacionLote(lote)
        if (!Number.isSafeInteger(presentacion.cantidad) || presentacion.cantidad <= 0 || presentacion.cantidad % 8 !== 0) {
            incidencia('ERP lotes', lote.id, fecha, lote.producto.nombre, String(bruto), 'Presentación no determinable o incompatible con planchas de ocho', null, { unidad: 'gutierrez_estandar', dato: 'registrado' })
            continue
        }
        const familia = familiaEstandar(lote.producto.codigoInterno, presentacion.cantidad)
        if (!familia) {
            incidencia('ERP lotes', lote.id, fecha, lote.producto.nombre, String(bruto), 'Producto fuera de las cuatro presentaciones estándar',
                (bruto - rechazos) * presentacion.cantidad / 8, { unidad: 'gutierrez_estandar', dato: 'registrado' })
            continue
        }
        if (nombreFabrica.includes('villa elisa')) incidencia('ERP lotes', lote.id, fecha, lote.producto.nombre, String(bruto),
            'Sede administrativa Villa Elisa; producción atribuida a Gutiérrez según validación operativa', null,
            { unidad: 'gutierrez_estandar', familia, dato: 'registrado' })
        if (presentacion.estimada) incidencia('ERP lotes', lote.id, fecha, lote.producto.nombre, String(bruto), 'Conversión estimada desde planchasPorPaquete', null, { unidad: 'gutierrez_estandar', familia, dato: 'registrado' })
        const aptos = bruto - rechazos
        agregar({ fecha, unidad: 'gutierrez_estandar', familia, origen: 'registrado', planchas: aptos * presentacion.cantidad / 8,
            sandwiches: aptos * presentacion.cantidad, paquetes: aptos, bruto: bruto * presentacion.cantidad / 8,
            rechazos: rechazos * presentacion.cantidad / 8, estimadoConversion: presentacion.estimada })
    }

    const sedesPorClave = new Map<string, Set<string>>()
    for (const sede of sedes) {
        const clave = normalizarTexto(sede.clave)
        const nombres = sedesPorClave.get(clave) ?? new Set<string>()
        nombres.add(normalizarTexto(sede.nombre))
        sedesPorClave.set(clave, nombres)
    }
    // Clasificación confirmada por operación el 02/12/2026. Las demás
    // variantes activas del catálogo corresponden a sabores comunes.
    const premiumConfirmados = new Set(['salame', 'anana', 'beren', 'morron', 'palmito', 'panceta', 'crudo', 'pollo', 'roque', 'atun'])
    const codigosCatalogo = new Set(variantes.map(v => v.codigo))
    const premium = new Set([...premiumConfirmados].filter(c => codigosCatalogo.has(c)))
    const comunes = new Set([...codigosCatalogo].filter(c => !premium.has(c)))
    const referenciaJq24 = { paquetes: 0, planchas: 0, sandwiches: 0 }
    for (const pedido of pedidos.registrosSinFechaEntrega) {
        if (normalizarTexto(pedido.estado) === 'entregado') incidencia(pedido.origen, pedido.id, null, pedido.producto, pedido.cantidad, 'Fecha de entrega faltante o inválida')
    }
    for (const pedido of pedidos.registros) {
        if (normalizarTexto(pedido.estado) !== 'entregado') continue
        const fecha = pedido.fechaEntregaDia
        const interpretado = lineasPedidoCapacidad(pedido.producto, pedido.cantidad)
        const lineas = interpretado?.lineas ?? null
        const volumen = lineas?.reduce((n, l) => n + l.sandwiches / 8, 0) ?? null
        if (pedido.duplicado || pedido.conflicto) {
            incidencia(pedido.origen, pedido.id, fecha, pedido.producto, pedido.cantidad, pedido.conflicto ? 'ID ambiguo o contradictorio' : 'Pedido duplicado', volumen)
            continue
        }
        if (!lineas) {
            incidencia(pedido.origen, pedido.id, fecha, pedido.producto, pedido.cantidad, 'Producto o cantidad inválidos; pedido mixto sin detalle suficiente')
            continue
        }
        const modalidad = normalizarTexto(pedido.modalidad)
        let fabrica: 'gutierrez' | 'villa_elisa' | null = null
        if (modalidad === 'delivery' || modalidad === 'envio a domicilio') fabrica = 'gutierrez'
        else if (modalidad === 'retiro' || modalidad === 'entrega/retiro' || modalidad === 'entrega' || modalidad === 'take away') {
            const nombres = sedesPorClave.get(normalizarTexto(pedido.ubicacion))
            if (nombres?.size === 1) {
                const nombre = [...nombres][0]
                if (nombre.includes('gutierrez') || nombre.includes('central')) fabrica = 'gutierrez'
                else if (nombre.includes('villa elisa')) fabrica = 'villa_elisa'
            }
        }
        if (!fabrica) {
            incidencia(pedido.origen, pedido.id, fecha, pedido.producto, pedido.cantidad, modalidad ? 'Sucursal no identificada o modalidad ambigua' : 'Modalidad de entrega faltante', volumen)
            continue
        }
        if (interpretado?.notaLibre) incidencia(pedido.origen, pedido.id, fecha, pedido.producto, pedido.cantidad,
            'Nota libre antes del bloque de sabores; sólo se contó el bloque validado de sándwiches', null,
            { unidad: fabrica === 'villa_elisa' ? 'villa_elisa' : 'gutierrez_personalizados', dato: 'estimado' })
        for (const linea of lineas) {
            if (linea.presentacion % 8 !== 0) {
                incidencia(pedido.origen, pedido.id, fecha, linea.nombre, String(linea.sandwiches), 'Cantidad incompatible con planchas de ocho', linea.sandwiches / 8,
                    { unidad: fabrica === 'villa_elisa' ? 'villa_elisa' : 'gutierrez_personalizados', dato: 'estimado' })
                continue
            }
            const nombre = normalizarTexto(linea.nombre)
            const esElegido = ['surtidos elegidos', 'elegidos', 'personalizado'].includes(nombre)
            const codigo = esElegido ? 'ELE' : codigoProducto(linea.nombre, linea.presentacion, productos)
            const estandar = codigo ? familiaEstandar(codigo, linea.presentacion) : null
            if (!esElegido && !codigo) {
                incidencia(pedido.origen, pedido.id, fecha, linea.nombre, String(linea.sandwiches), 'Producto no reconocido o fuera de las familias definidas', linea.sandwiches / 8,
                    { unidad: fabrica === 'villa_elisa' ? 'villa_elisa' : 'gutierrez_personalizados', dato: 'estimado' })
                continue
            }
            if (fabrica === 'gutierrez' && estandar) {
                // La presentación 24 JQ se arma desde paquetes 48. Su demanda
                // se informa aparte y nunca incrementa el volumen registrado.
                if (estandar === '24 Jamón y Queso' && (!filtros.unidad || filtros.unidad === 'gutierrez_estandar')
                    && (!filtros.fabrica || filtros.fabrica === 'gutierrez')
                    && (!filtros.familia || filtros.familia === estandar)
                    && (!filtros.origen || filtros.origen === 'estimado')) {
                    referenciaJq24.paquetes += linea.paquetes
                    referenciaJq24.planchas += linea.sandwiches / 8
                    referenciaJq24.sandwiches += linea.sandwiches
                }
                continue // Ya se cuenta por los lotes aptos.
            }
            const unidad: UnidadCapacidad = fabrica === 'villa_elisa' ? 'villa_elisa' : 'gutierrez_personalizados'
            const base = { fecha, unidad, origen: 'estimado' as const, bruto: 0, rechazos: 0, estimadoConversion: false }
            if (esElegido) {
                const sabores = interpretarSaboresElegidos(pedido.observaciones, linea.sandwiches)
                    ?? interpretarSaboresVentaRapida(pedido.producto, linea.sandwiches)
                    ?? interpretarSaboresVentaRapida(pedido.observaciones, linea.sandwiches)
                if (sabores?.length && sabores.every(s => premium.has(s.codigo) || comunes.has(s.codigo))) {
                    for (const sabor of sabores) {
                        const sandwiches = sabor.sandwiches
                        agregar({ ...base, familia: premium.has(sabor.codigo) ? 'Premium' : nombre === 'personalizado' ? 'Personalizados' : 'Elegidos comunes',
                            planchas: sandwiches / 8, sandwiches, paquetes: linea.paquetes * sandwiches / linea.sandwiches })
                    }
                } else {
                    // La familia del paquete es segura; la mezcla premium queda pendiente de validación.
                    agregar({ ...base, familia: nombre === 'personalizado' ? 'Personalizados' : 'Otros o no clasificados',
                        planchas: linea.sandwiches / 8, sandwiches: linea.sandwiches, paquetes: linea.paquetes })
                    incidencia(pedido.origen, pedido.id, fecha, linea.nombre, String(linea.sandwiches), 'Sabores o condición premium sin detalle verificable', null,
                        { unidad, familia: nombre === 'personalizado' ? 'Personalizados' : 'Otros o no clasificados', dato: 'estimado' })
                }
            } else {
                agregar({ ...base, familia: estandar ?? (nombre.includes('premium') ? 'Premium' : 'Otros o no clasificados'), planchas: linea.sandwiches / 8,
                    sandwiches: linea.sandwiches, paquetes: linea.paquetes })
            }
        }
    }

    const total = (lista: Evento[]) => ({ planchas: lista.reduce((n, e) => n + e.planchas, 0),
        sandwiches: lista.reduce((n, e) => n + e.sandwiches, 0), paquetes: lista.reduce((n, e) => n + e.paquetes, 0),
        bruto: lista.reduce((n, e) => n + e.bruto, 0), rechazos: lista.reduce((n, e) => n + e.rechazos, 0) })
    const resumen = [...unidadesCapacidad, 'gutierrez', 'empresa'].map(clave => {
        const lista = eventos.filter(e => clave === 'empresa' || (clave === 'gutierrez' ? e.unidad !== 'villa_elisa' : e.unidad === clave))
        const registrado = total(lista.filter(e => e.origen === 'registrado'))
        const estimado = total(lista.filter(e => e.origen === 'estimado'))
        const fechas = new Set(lista.map(e => e.fecha))
        return { clave, nombre: clave === 'empresa' ? 'Santa Catalina' : clave === 'gutierrez' ? 'Total Gutiérrez' : etiquetas[clave as UnidadCapacidad],
            registrado, estimado, total: total(lista), diasConDatos: fechas.size, promedioObservado: fechas.size ? total(lista).planchas / fechas.size : null,
            porcentajeRegistrado: total(lista).planchas ? registrado.planchas / total(lista).planchas * 100 : null }
    })
    const dias = Array.from({ length: rango.dias }, (_, i) => {
        const fecha = sumarDia(filtros.desde, i)
        const valores = Object.fromEntries(unidadesCapacidad.map(u => [u, total(eventos.filter(e => e.fecha === fecha && e.unidad === u))])) as Record<UnidadCapacidad, ReturnType<typeof total>>
        const presentes = unidadesCapacidad.filter(u => eventos.some(e => e.fecha === fecha && e.unidad === u))
        return { fecha, unidades: Object.fromEntries(unidadesCapacidad.map(u => [u, presentes.includes(u) ? valores[u] : null])) as Record<UnidadCapacidad, ReturnType<typeof total> | null>,
            gutierrez: presentes.some(u => u !== 'villa_elisa') ? total(eventos.filter(e => e.fecha === fecha && e.unidad !== 'villa_elisa')) : null,
            empresa: presentes.length ? total(eventos.filter(e => e.fecha === fecha)) : null,
            calidad: presentes.length === 3 ? 'observado' : presentes.length ? 'parcial' : 'sin cobertura verificable' }
    })
    for (const dia of dias) if (dia.calidad !== 'observado') {
        incidencia('Cobertura', dia.fecha, dia.fecha, '', '', dia.calidad === 'parcial'
            ? 'Día con fuentes parciales; las unidades sin registros no se interpretan como cero'
            : 'Día sin cobertura verificable; ausencia de registros no equivale a producción cero')
    }
    const semanas = new Map<string, typeof dias>()
    for (const dia of dias) {
        const lunes = sumarDia(dia.fecha, -((new Date(`${dia.fecha}T00:00:00Z`).getUTCDay() + 6) % 7))
        semanas.set(lunes, [...(semanas.get(lunes) ?? []), dia])
    }
    const semanal = [...semanas].map(([lunes, grupo]) => {
        const semana = eventos.filter(e => e.fecha >= grupo[0].fecha && e.fecha <= grupo.at(-1)!.fecha)
        const registradoUnidades = total(semana.filter(e => e.origen === 'registrado'))
        const estimadoUnidades = total(semana.filter(e => e.origen === 'estimado'))
        return { desde: grupo[0].fecha, hasta: grupo.at(-1)!.fecha, diasConDatos: grupo.filter(d => d.empresa !== null).length,
            parcial: grupo.length < 7, calidad: grupo.some(d => d.calidad !== 'observado') ? 'cobertura parcial' : 'observado',
            planchas: total(semana).planchas, registrado: registradoUnidades.planchas,
            estimado: estimadoUnidades.planchas, registradoUnidades, estimadoUnidades, lunes }
    })
    const composicion = unidadesCapacidad.flatMap(unidad => familiasCapacidad.map(familia => ({ unidad, familia,
        ...total(eventos.filter(e => e.unidad === unidad && e.familia === familia)) }))).filter(f => f.planchas > 0)
    const composicionDiaria = dias.flatMap(dia => unidadesCapacidad.flatMap(unidad => familiasCapacidad.map(familia => ({ fecha: dia.fecha, unidad, familia,
        ...total(eventos.filter(e => e.fecha === dia.fecha && e.unidad === unidad && e.familia === familia)) })).filter(f => f.planchas > 0)))
    const observados = dias.filter(d => d.empresa !== null).map(d => d.empresa!.planchas)
    const ordenados = [...observados].sort((a, b) => b - a)
    const mejorTramo = (longitud: number) => {
        const tramos = dias.flatMap((dia, i) => i + longitud <= dias.length && dias.slice(i, i + longitud).every(d => d.calidad === 'observado')
            ? [{ desde: dia.fecha, hasta: dias[i + longitud - 1].fecha, planchas: dias.slice(i, i + longitud).reduce((n, d) => n + d.empresa!.planchas, 0) }] : [])
        return tramos.sort((a, b) => b.planchas - a.planchas)[0] ?? null
    }
    const estadisticas = { observaciones: observados.length, promedioDiario: observados.length ? total(eventos).planchas / observados.length : null,
        mediana: percentil(observados, .5), p75: percentil(observados, .75), p90: percentil(observados, .9),
        maximo: ordenados[0] ?? null, fechaMaximo: dias.find(d => d.empresa?.planchas === ordenados[0])?.fecha ?? null,
        promedioSemanal: semanal.some(s => s.diasConDatos > 0) ? total(eventos).planchas / semanal.filter(s => s.diasConDatos > 0).length : null,
        promedioTop10: ordenados.length ? ordenados.slice(0, 10).reduce((a, b) => a + b, 0) / Math.min(10, ordenados.length) : null,
        mejor3: mejorTramo(3), mejor4: mejorTramo(4), mejor5: mejorTramo(5) }
    return { filtros, actualizado, completo: !errorFuentePedidos, fuentes: ['ERP lotes', ...pedidos.opciones.origenes], referenciaJq24,
        aclaracion: 'Volumen productivo reconstruido: lotes aptos de Gutiérrez estándar y demanda entregada estimada por fecha de entrega. Los días sin registros no prueban producción cero.',
        resumen, dias, semanal, composicion, composicionDiaria, estadisticas, incidencias,
        calidad: { incidencias: incidencias.length, planchasIdentificablesExcluidas: incidencias.reduce((n, i) => n + (i.planchasExcluidas ?? 0), 0),
            diasSinCobertura: dias.filter(d => d.calidad === 'sin cobertura verificable').length, diasParciales: dias.filter(d => d.calidad === 'parcial').length } }
}

export type ReporteCapacidadProductiva = ReturnType<typeof calcularCapacidadProductiva>
