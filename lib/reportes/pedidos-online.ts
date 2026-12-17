import * as XLSX from 'xlsx'
import { normalizarTexto, parsearCsvSheetCaja, rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'
import { interpretarSaboresElegidos, saboresSheetOnline } from '@/lib/pedidos-online-excel'

export type FiltrosPedidosOnline = {
    desde: string; hasta: string; fechaComparacion?: string; fechaReferencia?: string; origen?: string; modalidad?: string; ubicacion?: string; ubicaciones?: string[]; estado?: string; pago?: string; buscar?: string; pagina?: number; todos?: boolean; auditar?: boolean;
    excluirCerradosUbicaciones?: string[]
    proyectarPendientes?: boolean
}

export function validarFiltrosPedidosOnline(f: FiltrosPedidosOnline) {
    const inicio = rangoDiaArgentinaSheet(f.desde).gte
    const fin = rangoDiaArgentinaSheet(f.hasta).lt
    const dias = (fin.getTime() - inicio.getTime()) / 86_400_000
    if (dias <= 0 || dias > 366) throw new Error('Seleccioná un período de hasta 366 días.')
    if (f.buscar && f.buscar.length > 100) throw new Error('La búsqueda es demasiado larga.')
    if (f.pagina !== undefined && (!Number.isSafeInteger(f.pagina) || f.pagina < 1)) throw new Error('La página no es válida.')
    if (f.fechaComparacion) rangoDiaArgentinaSheet(f.fechaComparacion)
    if (f.fechaReferencia !== undefined) rangoDiaArgentinaSheet(f.fechaReferencia)
    return { inicio, fin, dias }
}

export type LineaPaquetePedido = { clave: string; nombre: string; presentacion: number; paquetes: number; sandwiches: number }

const esVentaRapidaPersonalizada = (producto: string) => /=+\s*sabores personalizados\s*=+/i.test(normalizarTexto(producto))

export function interpretarSaboresVentaRapida(producto: string, cantidadEsperada: number): ReturnType<typeof interpretarSaboresElegidos> {
    const seccion = normalizarTexto(producto).split(/=+\s*sabores personalizados\s*=+/)[1]
    if (!seccion) return null
    const lineas = [...seccion.matchAll(/•\s*([^:•]+?)\s*:\s*(\d+)\s*planchas?\s*\(\s*(\d+)\s*sandwich(?:es|s)?\s*\)/g)]
    if (!lineas.length || lineas.length !== [...seccion.matchAll(/•/g)].length) return null
    const sabores = new Map<string, { codigo: string; nombre: string; sandwiches: number }>()
    let total = 0
    for (const match of lineas) {
        const codigo = saboresSheetOnline[match[1].trim()]
        const planchas = Number(match[2])
        const sandwiches = Number(match[3])
        if (!codigo || !Number.isSafeInteger(planchas) || planchas < 1 || sandwiches !== planchas * 8) return null
        const actual = sabores.get(codigo) ?? { codigo, nombre: match[1].trim().replace(/\b\w/g, letra => letra.toUpperCase()), sandwiches: 0 }
        actual.sandwiches += sandwiches
        sabores.set(codigo, actual)
        total += sandwiches
    }
    return total === cantidadEsperada ? [...sabores.values()] : null
}

// Cantidad expresa sándwiches; Producto indica la presentación y el número de paquetes.
export function interpretarLineasPaquetes(producto: string, cantidadTexto: string): LineaPaquetePedido[] | null {
    if (esVentaRapidaPersonalizada(producto)) {
        const cantidad = Number(cantidadTexto.trim())
        if (![8, 16, 24, 32, 40, 48].includes(cantidad) || !interpretarSaboresVentaRapida(producto, cantidad)) return null
        return [{ clave: `${cantidad}:surtidos elegidos`, nombre: 'Surtidos Elegidos',
            presentacion: cantidad, paquetes: 1, sandwiches: cantidad }]
    }
    const partes = producto.trim().split(/\s*\+\s*/)
    if (!partes.length || !cantidadTexto.trim()) return null
    const lineas: LineaPaquetePedido[] = []
    let sandwiches = 0
    for (const parte of partes) {
        const personalizado = normalizarTexto(parte).match(/^personalizad[oa]\s*x\s*(\d+)\s*\(\s*(\d+)\s*planchas?\s*\)$/)
        if (personalizado) {
            const presentacion = Number(personalizado[1])
            if (![8, 16, 24, 32, 40, 48].includes(presentacion) || Number(personalizado[2]) !== presentacion / 8) return null
            sandwiches += presentacion
            lineas.push({ clave: `${presentacion}:personalizado`, nombre: 'Personalizado', presentacion, paquetes: 1, sandwiches: presentacion })
            continue
        }
        const match = parte.trim().match(/^(?:(\d+)\s*x\s*)?(\d+)\s+(.+)$/i)
        if (!match || !match[3].trim()) return null
        const numero = Number(match[1] ?? 1)
        const presentacion = Number(match[2])
        if (!Number.isSafeInteger(numero) || numero < 1 || numero > 100 || ![8, 16, 24, 32, 40, 48].includes(presentacion)) return null
        sandwiches += numero * presentacion
        const nombre = match[3].trim()
        lineas.push({ clave: `${presentacion}:${normalizarTexto(nombre)}`, nombre, presentacion,
            paquetes: numero, sandwiches: numero * presentacion })
    }
    const cantidad = Number(cantidadTexto.trim())
    return Number.isSafeInteger(cantidad) && cantidad === sandwiches ? lineas : null
}

export function contarPaquetesPedido(producto: string, cantidadTexto: string): number | null {
    const lineas = interpretarLineasPaquetes(producto, cantidadTexto)
    return lineas ? lineas.reduce((total, linea) => total + linea.paquetes, 0) : null
}

// Redondeo en centavos con restos mayores: la suma atribuida es exactamente el precio del pedido.
export function distribuirImportePaquetes(lineas: LineaPaquetePedido[], centavos: number): number[] {
    const sandwiches = lineas.reduce((total, linea) => total + linea.sandwiches, 0)
    if (!sandwiches || !Number.isSafeInteger(centavos) || centavos < 0) return lineas.map(() => 0)
    const cuotas = lineas.map(linea => centavos * linea.sandwiches / sandwiches)
    const asignados = cuotas.map(Math.floor)
    let resto = centavos - asignados.reduce((total, importe) => total + importe, 0)
    const orden = cuotas.map((cuota, i) => i).sort((a, b) => (cuotas[b] - asignados[b]) - (cuotas[a] - asignados[a]) || a - b)
    for (const i of orden) {
        if (resto === 0) break
        asignados[i]++
        resto--
    }
    return asignados
}

function moverDia(fecha: string, dias: number) {
    const [anio, mes, dia] = fecha.split('-').map(Number)
    return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10)
}

export function fechaEntregaIso(valor: string): string | null {
    const texto = valor.trim()
    const partes = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/)
        ?? texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/)
    if (!partes) return null
    const iso = texto.includes('/')
        ? `${partes[3]}-${partes[2].padStart(2, '0')}-${partes[1].padStart(2, '0')}`
        : `${partes[1]}-${partes[2].padStart(2, '0')}-${partes[3].padStart(2, '0')}`
    try { rangoDiaArgentinaSheet(iso); return iso } catch { return null }
}

type Fuente = { origen: string; csv: string }

function detallesOpcionales(csv: string) {
    const libro = XLSX.read(csv, { type: 'string', raw: true })
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[libro.SheetNames[0]], { header: 1, defval: '', raw: true })
    const clave = (valor: unknown) => normalizarTexto(valor).replace(/[^a-z0-9]/g, '')
    const indices = new Map((matriz[0] ?? []).map((valor, i) => [clave(valor), i]))
    const observaciones = (matriz[0] ?? []).flatMap((valor, i) => /^(observacion|observaciones|comentario|comentarios|notas)/.test(clave(valor)) ? [i] : [])
    const detalles = new Map<string, { nombre: string; apellido: string; telefono: string; direccion: string; producto: string; modalidad: string; fechaEntrega: string; observaciones: string; cantidad: string }>()
    for (const fila of matriz.slice(1)) {
        const obtener = (campo: string) => String(fila[indices.get(campo) ?? -1] ?? '').trim()
        const id = obtener('id')
        if (!id || detalles.has(id)) continue
        detalles.set(id, { nombre: obtener('nombre'), apellido: obtener('apellido'), telefono: obtener('telefono'),
            direccion: obtener('direccion'), producto: obtener('producto'), modalidad: obtener('modalidad'),
            fechaEntrega: obtener('fechaentrega'), cantidad: obtener('cantidad'),
            observaciones: observaciones.map(i => String(fila[i] ?? '').trim()).filter(Boolean).join('\n') })
    }
    return detalles
}

export function calcularReportePedidosFuentes(fuentes: Fuente[], f: FiltrosPedidosOnline) {
    const { dias } = validarFiltrosPedidosOnline(f)
    const grupos = new Map<string, { origen: string; filas: ReturnType<typeof parsearCsvSheetCaja>; detalle: ReturnType<typeof detallesOpcionales> extends Map<string, infer T> ? T | undefined : never }>()
    const modalidades = new Set<string>(), ubicaciones = new Set<string>(), estados = new Set<string>(), pagos = new Set<string>()
    for (const fuente of fuentes) {
        const financieras = parsearCsvSheetCaja(fuente.csv)
        const detalles = detallesOpcionales(fuente.csv)
        for (const detalle of detalles.values()) if (detalle.modalidad) modalidades.add(detalle.modalidad)
        for (const fila of financieras) {
            if (fila.ubicacion) ubicaciones.add(fila.ubicacion)
            if (fila.estado) estados.add(fila.estado)
            pagos.add(fila.pago || 'Sin medio')
            const clave = JSON.stringify([fuente.origen, fila.externalId])
            const anterior = grupos.get(clave)
            grupos.set(clave, { origen: fuente.origen, filas: [...(anterior?.filas ?? []), fila], detalle: detalles.get(fila.externalId) })
        }
    }
    const opciones = {
        origenes: fuentes.map(x => x.origen), modalidades: [...modalidades].sort(),
        ubicaciones: [...ubicaciones].sort(), estados: [...estados].sort(), pagos: [...pagos].sort(),
    }
    const registros = [] as Array<{
        origen: string; id: string; fecha: string; fechaEntrega: string; fechaEntregaDia: string; nombre: string; apellido: string; telefono: string;
        direccion: string; producto: string; observaciones: string; modalidad: string; ubicacion: string;
        estado: string; pago: string; precio: number | null; duplicado: boolean; conflicto: boolean; fila: number; cantidad: string; paquetes: number | null
    }>
    const registrosSinFechaEntrega: Array<{ origen: string; id: string; fila: number; fecha: string;
        fechaEntrega: string; estado: string; producto: string; cantidad: string; ubicacion: string }> = []
    const calidad = { duplicados: 0, conflictos: 0, sinFechaEntrega: 0, sinPrecio: 0,
        sinPaquetes: 0, sinSaboresElegidos: 0, ventasRapidasPersonalizadas: 0 }
    let anteriorPedidos = 0, anteriorCentavos = 0
    const anteriorInicio = moverDia(f.desde, -dias)
    const porDia = new Map<string, { nombre: string; pedidos: number; centavos: number }>()
    const porModalidad = new Map<string, { nombre: string; pedidos: number; centavos: number }>()
    const porUbicacion = new Map<string, { nombre: string; pedidos: number; centavos: number }>()
    const porEstado = new Map<string, { nombre: string; pedidos: number; centavos: number }>()
    const porPago = new Map<string, { nombre: string; pedidos: number; centavos: number }>()
    const porOrigen = new Map<string, { nombre: string; pedidos: number; centavos: number }>()
    const paquetesPorFecha = new Map<string, { paquetes: number; sinClasificar: number }>()
    const ingresosPorFecha = new Map<string, { centavos: number; pedidos: number; sinPrecio: number }>()
    const saboresElegidos = new Map<string, { codigo: string; nombre: string; sandwiches: number }>()
    const pedidosElegidos: Array<{ periodo: 'actual' | 'anterior'; origen: string; id: string;
        presentaciones: { clave: string; cantidad: number; paquetes: number }[];
        sabores: ReturnType<typeof interpretarSaboresElegidos>;
        ingresoAtribuido: number; precioValido: boolean }> = []
    type TotalTipo = { clave: string; nombre: string; presentacion: number; paquetes: number; paquetesConPrecio: number; centavos: number }
    const tiposActual = new Map<string, TotalTipo>()
    const tiposAnterior = new Map<string, TotalTipo>()
    const agregarTipos = (destino: Map<string, TotalTipo>, lineas: LineaPaquetePedido[], importe: number, precioValido: boolean,
        excluirCerrados: boolean, periodo: 'actual' | 'anterior') => {
        const importes = precioValido ? distribuirImportePaquetes(lineas, importe) : lineas.map(() => 0)
        lineas.forEach((linea, i) => {
            if (excluirCerrados && !['surtidos elegidos', 'personalizado', 'elegidos'].includes(normalizarTexto(linea.nombre))) {
                if (periodo === 'actual') {
                    paquetesExcluidos += linea.paquetes
                    ingresoExcluidoCentavos += importes[i]
                }
                return
            }
            const total = destino.get(linea.clave) ?? { clave: linea.clave, nombre: linea.nombre,
                presentacion: linea.presentacion, paquetes: 0, paquetesConPrecio: 0, centavos: 0 }
            total.paquetes += linea.paquetes
            if (precioValido) total.paquetesConPrecio += linea.paquetes
            total.centavos += importes[i]
            destino.set(linea.clave, total)
        })
    }
    const agregar = (mapa: Map<string, { nombre: string; pedidos: number; centavos: number }>, nombre: string, importe: number) => {
        const actual = mapa.get(nombre) ?? { nombre, pedidos: 0, centavos: 0 }
        actual.pedidos++
        actual.centavos += importe
        mapa.set(nombre, actual)
    }
    let entregados = 0, pendientes = 0, cancelados = 0, centavos = 0, potencialCentavos = 0, conPrecio = 0, paquetesVendidos = 0, conPaquetes = 0
    let pedidosProyectados = 0
    let paquetesExcluidos = 0, ingresoExcluidoCentavos = 0
    const buscar = normalizarTexto(f.buscar)
    for (const { origen, filas: grupo, detalle } of grupos.values()) {
        const fila = grupo[0]
        const id = fila.externalId
        const duplicado = grupo.length > 1
        const conflicto = new Set(grupo.map(x => `${x.huellaFinanciera}|${x.estadoClave}`)).size > 1
        if (f.origen && origen !== f.origen) continue
        if (f.modalidad && normalizarTexto(detalle?.modalidad) !== normalizarTexto(f.modalidad)) continue
        if (f.ubicacion && fila.ubicacionClave !== normalizarTexto(f.ubicacion)) continue
        if (f.ubicaciones && !f.ubicaciones.includes(fila.ubicacionClave)) continue
        if (f.estado && fila.estadoClave !== normalizarTexto(f.estado)) continue
        if (f.proyectarPendientes && !['entregado', 'pendiente', 'preparando'].includes(fila.estadoClave)) continue
        if (f.pago && normalizarTexto(fila.pago || 'Sin medio') !== normalizarTexto(f.pago)) continue
        if (buscar && !normalizarTexto([id, detalle?.nombre, detalle?.apellido, detalle?.telefono, detalle?.direccion, detalle?.producto].join(' ')).includes(buscar)) continue
        const fecha = fechaEntregaIso(detalle?.fechaEntrega ?? '')
        if (!fecha) {
            calidad.sinFechaEntrega++
            if (f.auditar) registrosSinFechaEntrega.push({ origen, id, fila: fila.fila, fecha: fila.fechaTexto,
                fechaEntrega: detalle?.fechaEntrega ?? '', estado: fila.estado, producto: detalle?.producto ?? '',
                cantidad: detalle?.cantidad ?? '', ubicacion: fila.ubicacion })
            continue
        }
        const precioValido = Number.isFinite(fila.precio) && fila.precio > 0
        const importe = precioValido ? Math.round(fila.precio * 100) : 0
        const esProyectado = Boolean(f.proyectarPendientes && ['pendiente', 'preparando'].includes(fila.estadoClave))
        const esEntregado = fila.estadoClave === 'entregado' || esProyectado
        const esCancelado = /^(cancelad[oa]|anulad[oa])$/.test(fila.estadoClave)
        const lineas = interpretarLineasPaquetes(detalle?.producto ?? '', detalle?.cantidad ?? '')
        const excluirCerrados = f.excluirCerradosUbicaciones?.includes(fila.ubicacionClave) ?? false
        const paquetes = lineas?.reduce((total, linea) => total + linea.paquetes, 0) ?? null
        const lineasElegidas = lineas?.filter(linea => ['surtidos elegidos', 'personalizado', 'elegidos'].includes(normalizarTexto(linea.nombre))) ?? []
        const sandwichesElegidos = lineasElegidas
            .reduce((total, linea) => total + linea.sandwiches, 0) ?? 0
        const sabores = sandwichesElegidos ? esVentaRapidaPersonalizada(detalle?.producto ?? '')
            ? interpretarSaboresVentaRapida(detalle?.producto ?? '', sandwichesElegidos)
            : interpretarSaboresElegidos(detalle?.observaciones ?? '', sandwichesElegidos)
                ?? interpretarSaboresVentaRapida(detalle?.observaciones ?? '', sandwichesElegidos) : null
        if (esEntregado && !duplicado && !conflicto && lineasElegidas.length && fecha >= anteriorInicio && fecha <= f.hasta) {
            const periodo = fecha < f.desde ? 'anterior' : 'actual'
            const importes = precioValido && lineas ? distribuirImportePaquetes(lineas, importe) : []
            const ingresoAtribuido = lineas?.reduce((total, linea, i) =>
                ['surtidos elegidos', 'personalizado', 'elegidos'].includes(normalizarTexto(linea.nombre)) ? total + (importes[i] ?? 0) : total, 0) ?? 0
            pedidosElegidos.push({ periodo, origen, id,
                presentaciones: lineasElegidas.map(linea => ({ clave: linea.clave, cantidad: linea.presentacion, paquetes: linea.paquetes })),
                sabores, ingresoAtribuido: ingresoAtribuido / 100, precioValido })
        }
        if (!duplicado && !conflicto && esEntregado) {
            const volumen = paquetesPorFecha.get(fecha) ?? { paquetes: 0, sinClasificar: 0 }
            if (paquetes === null) volumen.sinClasificar++
            else volumen.paquetes += paquetes
            paquetesPorFecha.set(fecha, volumen)
            const ingresoDia = ingresosPorFecha.get(fecha) ?? { centavos: 0, pedidos: 0, sinPrecio: 0 }
            ingresoDia.pedidos++
            if (precioValido) ingresoDia.centavos += importe
            else ingresoDia.sinPrecio++
            ingresosPorFecha.set(fecha, ingresoDia)
        }
        if (fecha >= anteriorInicio && fecha < f.desde && !conflicto && !duplicado && esEntregado) {
            anteriorPedidos++
            anteriorCentavos += importe
            if (lineas) agregarTipos(tiposAnterior, lineas, importe, precioValido, excluirCerrados, 'anterior')
        }
        if (fecha < f.desde || fecha > f.hasta) continue
        if (duplicado) calidad.duplicados += grupo.length - 1
        if (conflicto) calidad.conflictos++
        if (!precioValido) calidad.sinPrecio++
        if (esEntregado && paquetes === null && !duplicado && !conflicto) calidad.sinPaquetes++
        if (esEntregado && sandwichesElegidos && !sabores && !duplicado && !conflicto) calidad.sinSaboresElegidos++
        if (esEntregado && paquetes !== null && sabores && !duplicado && !conflicto &&
            (esVentaRapidaPersonalizada(detalle?.producto ?? '') || /sabores personalizados/.test(normalizarTexto(detalle?.observaciones ?? '')))) {
            calidad.ventasRapidasPersonalizadas++
        }
        registros.push({ origen, id, fecha: fila.fechaTexto, fechaEntrega: detalle?.fechaEntrega ?? '', fechaEntregaDia: fecha, nombre: detalle?.nombre ?? '',
            apellido: detalle?.apellido ?? '', telefono: detalle?.telefono ?? '', direccion: detalle?.direccion ?? '',
            producto: detalle?.producto ?? '', observaciones: detalle?.observaciones ?? '', modalidad: detalle?.modalidad ?? '',
            ubicacion: fila.ubicacion, estado: fila.estado, pago: fila.pago, precio: precioValido ? importe / 100 : null,
            duplicado, conflicto, fila: fila.fila, cantidad: detalle?.cantidad ?? '', paquetes })
        if (conflicto || duplicado) continue
        if (esEntregado) {
            if (esProyectado) pedidosProyectados++
            entregados++; centavos += importe
            if (precioValido) conPrecio++
            for (const sabor of sabores ?? []) {
                const actual = saboresElegidos.get(sabor.codigo) ?? { codigo: sabor.codigo, nombre: sabor.nombre, sandwiches: 0 }
                actual.sandwiches += sabor.sandwiches
                saboresElegidos.set(sabor.codigo, actual)
            }
            if (paquetes !== null && lineas) {
                paquetesVendidos += paquetes
                conPaquetes++
                agregarTipos(tiposActual, lineas, importe, precioValido, excluirCerrados, 'actual')
            }
        }
        else if (esCancelado) cancelados++
        else { pendientes++; potencialCentavos += importe }
        const esperado = esEntregado ? importe : 0
        agregar(porDia, fecha, esperado)
        agregar(porModalidad, detalle?.modalidad || 'Sin modalidad', esperado)
        agregar(porUbicacion, fila.ubicacion || 'Sin ubicación', esperado)
        agregar(porEstado, fila.estado || 'Sin estado', esperado)
        agregar(porPago, fila.pago || 'Sin medio', esperado)
        agregar(porOrigen, origen, esperado)
    }
    registros.sort((a, b) => b.fechaEntregaDia.localeCompare(a.fechaEntregaDia) || b.fila - a.fila)
    const pagina = f.pagina ?? 1
    const paginaTamano = 10
    const serie = (m: Map<string, { nombre: string; pedidos: number; centavos: number }>) => [...m.values()]
        .map(x => ({ nombre: x.nombre, pedidos: x.pedidos, importeEsperado: x.centavos / 100 }))
        .sort((a, b) => b.pedidos - a.pedidos)
    const fechaComparacion = f.fechaComparacion || f.hasta
    const fechaSemanaAnterior = moverDia(fechaComparacion, -7)
    const fechaReferencia = f.fechaReferencia || fechaSemanaAnterior
    const resumenFecha = (fecha: string) => ({
        ingresoEsperado: (ingresosPorFecha.get(fecha)?.centavos ?? 0) / 100,
        pedidos: ingresosPorFecha.get(fecha)?.pedidos ?? 0,
        sinPrecio: ingresosPorFecha.get(fecha)?.sinPrecio ?? 0,
        paquetes: paquetesPorFecha.get(fecha)?.paquetes ?? 0,
        sinClasificar: paquetesPorFecha.get(fecha)?.sinClasificar ?? 0,
    })
    const diaActual = resumenFecha(fechaComparacion)
    const diaReferencia = resumenFecha(fechaReferencia)
    const ingresoActualCentavos = ingresosPorFecha.get(fechaComparacion)?.centavos ?? 0
    const ingresoReferenciaCentavos = ingresosPorFecha.get(fechaReferencia)?.centavos ?? 0
    const variacionPorcentaje = (actual: number, referencia: number) => referencia > 0
        ? (actual - referencia) / referencia * 100 : null
    const sumarSemana = (fechaFinal: string) => Array.from({ length: 7 }, (_, i) => paquetesPorFecha.get(moverDia(fechaFinal, -i)) ?? { paquetes: 0, sinClasificar: 0 })
        .reduce((total, dia) => ({ paquetes: total.paquetes + dia.paquetes, sinClasificar: total.sinClasificar + dia.sinClasificar }), { paquetes: 0, sinClasificar: 0 })
    const porDiaCompleto = Array.from({ length: dias }, (_, i) => {
        const fecha = moverDia(f.desde, i)
        const monetario = porDia.get(fecha)
        const volumen = paquetesPorFecha.get(fecha)
        return { fecha, pedidos: monetario?.pedidos ?? 0, ingresoEsperado: (monetario?.centavos ?? 0) / 100,
            paquetes: volumen?.paquetes ?? 0, sinClasificar: volumen?.sinClasificar ?? 0 }
    })
    const porTipoPaquete = [...new Set([...tiposActual.keys(), ...tiposAnterior.keys()])].map(clave => {
        const actual = tiposActual.get(clave)
        const anterior = tiposAnterior.get(clave)
        return { clave, nombre: actual?.nombre ?? anterior!.nombre, presentacion: actual?.presentacion ?? anterior!.presentacion,
            paquetes: actual?.paquetes ?? 0, paquetesConPrecio: actual?.paquetesConPrecio ?? 0,
            ingresoAtribuido: (actual?.centavos ?? 0) / 100,
            precioPromedioPaquete: actual?.paquetesConPrecio ? actual.centavos / 100 / actual.paquetesConPrecio : null,
            paquetesAnteriores: anterior?.paquetes ?? 0, ingresoAnterior: (anterior?.centavos ?? 0) / 100 }
    }).sort((a, b) => b.paquetes - a.paquetes || b.ingresoAtribuido - a.ingresoAtribuido || a.clave.localeCompare(b.clave))
    const ingresoAtribuidoCentavos = [...tiposActual.values()].reduce((total, tipo) => total + tipo.centavos, 0)
    return {
        filtros: f, opciones, calidad,
        resumen: { pedidos: entregados + pendientes + cancelados,
            entregados, pendientes, cancelados, pedidosProyectados, ingresoEsperado: centavos / 100, ingresoPotencial: potencialCentavos / 100,
            paquetesExcluidos, ingresoExcluido: ingresoExcluidoCentavos / 100,
            conPrecio, ticketPromedio: conPrecio ? centavos / 100 / conPrecio : null,
            paquetesVendidos, conPaquetes,
            ingresoAtribuidoPaquetes: ingresoAtribuidoCentavos / 100,
            ingresoSinAsignarPaquetes: (centavos - ingresoAtribuidoCentavos) / 100,
            anterior: { desde: anteriorInicio, hasta: moverDia(f.desde, -1),
                pedidos: anteriorPedidos, ingresoEsperado: anteriorCentavos / 100 } },
        porDia: porDiaCompleto,
        comparacionFechas: {
            fechaActual: fechaComparacion, fechaReferencia, actual: diaActual, referencia: diaReferencia,
            diferenciaIngreso: (ingresoActualCentavos - ingresoReferenciaCentavos) / 100,
            variacionIngresoPct: variacionPorcentaje(ingresoActualCentavos, ingresoReferenciaCentavos),
            diferenciaPaquetes: diaActual.paquetes - diaReferencia.paquetes,
            variacionPaquetesPct: variacionPorcentaje(diaActual.paquetes, diaReferencia.paquetes),
        },
        comparacionPaquetes: {
            fecha: fechaComparacion, actual: paquetesPorFecha.get(fechaComparacion) ?? { paquetes: 0, sinClasificar: 0 },
            fechaSemanaAnterior, semanaAnterior: paquetesPorFecha.get(fechaSemanaAnterior) ?? { paquetes: 0, sinClasificar: 0 },
            ultimos7: sumarSemana(fechaComparacion), sietePrevios: sumarSemana(fechaSemanaAnterior),
            serie7: Array.from({ length: 7 }, (_, i) => {
                const fechaActual = moverDia(fechaComparacion, i - 6)
                const fechaAnterior = moverDia(fechaComparacion, i - 13)
                return { fechaActual, fechaAnterior, actual: paquetesPorFecha.get(fechaActual)?.paquetes ?? 0,
                    anterior: paquetesPorFecha.get(fechaAnterior)?.paquetes ?? 0 }
            }),
        },
        porModalidad: serie(porModalidad), porUbicacion: serie(porUbicacion), porEstado: serie(porEstado), porPago: serie(porPago), porOrigen: serie(porOrigen),
        porTipoPaquete,
        porSaborElegido: [...saboresElegidos.values()].map(sabor => ({ ...sabor, planchas: sabor.sandwiches / 8 }))
            .sort((a, b) => b.planchas - a.planchas || a.codigo.localeCompare(b.codigo)),
        pedidosElegidos,
        registrosSinFechaEntrega,
        totalFilas: registros.length, pagina, paginas: Math.ceil(registros.length / paginaTamano),
        registros: f.todos ? registros : registros.slice((pagina - 1) * paginaTamano, pagina * paginaTamano),
    }
}

export function calcularReportePedidosOnline(csv: string, f: FiltrosPedidosOnline) {
    return calcularReportePedidosFuentes([{ origen: 'Pedidos_online', csv }], f)
}

export type ReportePedidosOnline = ReturnType<typeof calcularReportePedidosOnline> & { actualizado: string }
