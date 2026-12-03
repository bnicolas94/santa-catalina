import { normalizarTexto } from '@/lib/google-sheets-caja'
import { interpretarSaboresElegidos } from '@/lib/pedidos-online-excel'
import { interpretarLineasPaquetes, type ReportePedidosOnline } from './pedidos-online'
import type { DemandaFiestas, SucursalFiestas } from './planificacion-fiestas'
import type { FamiliaSimulacion } from './proyeccion-capacidad'

export type RegistroReservaCandidata = ReportePedidosOnline['registros'][number]
export type IncidenciaReservaCandidata = { id: string; motivo: string }
const premium = new Set(['salame', 'anana', 'beren', 'morron', 'palmito', 'panceta', 'crudo', 'pollo', 'roque', 'atun'])
const cancelado = (estado: string) => /^(cancelad[oa]|anulad[oa])$/.test(normalizarTexto(estado))
const elegidos = (nombre: string) => /^(surtidos elegidos|elegidos|personalizado)$/.test(normalizarTexto(nombre))
const familiaEstandar = (nombre: string, presentacion: number): FamiliaSimulacion | null => {
    const n = normalizarTexto(nombre)
    if (/jamon y queso/.test(n)) return presentacion === 24 ? '24 Jamón y Queso' : presentacion === 48 ? '48 Jamón y Queso' : null
    if (presentacion === 48 && /surtidos clasicos|clasicos/.test(n)) return '48 Clásicos'
    if (presentacion === 48 && /surtidos especiales|especiales/.test(n)) return '48 Especiales'
    return null
}
const sucursal = (registro: RegistroReservaCandidata): SucursalFiestas | null => {
    const modalidad = normalizarTexto(registro.modalidad), ubicacion = normalizarTexto(registro.ubicacion)
    if (['delivery', 'envio a domicilio'].includes(modalidad)) return 'gutierrez'
    if (!['retiro', 'entrega/retiro', 'entrega', 'take away'].includes(modalidad)) return null
    if (ubicacion.includes('villa elisa')) return 'villa_elisa'
    if (ubicacion.includes('gutierrez') || ubicacion.includes('central') || ubicacion.includes('local 1') || ubicacion.includes('fabrica')) return 'gutierrez'
    return null
}
const lineasConCantidadVerificada = (producto: string, cantidad: string) => {
    const directas = interpretarLineasPaquetes(producto, cantidad)
    if (directas) return directas
    const partes = producto.trim().split(/\s*\+\s*/)
    const matches = partes.map(p => p.trim().match(/^(?:(\d+)\s*x\s*)?(\d+)\s+(.+)$/i))
    if (!matches.length || matches.some(x => !x)) return null
    const sandwiches = matches.reduce((s, x) => s + Number(x![1] ?? 1) * Number(x![2]), 0)
    const paquetes = matches.reduce((s, x) => s + Number(x![1] ?? 1), 0)
    if (!Number.isSafeInteger(Number(cantidad)) || Number(cantidad) !== paquetes) return null
    return interpretarLineasPaquetes(producto, String(sandwiches))
}

export function normalizarReservasCandidatasFiestas(registros: RegistroReservaCandidata[], anio: number) {
    const reservas: DemandaFiestas[] = [], incidencias: IncidenciaReservaCandidata[] = []
    const vistos = new Set<string>()
    for (const registro of registros) {
        if (!registro.fechaEntregaDia.startsWith(`${anio}-12-`) || registro.fechaEntregaDia < `${anio}-12-21` || registro.fechaEntregaDia > `${anio}-12-31` || registro.fechaEntregaDia === `${anio}-12-25` || cancelado(registro.estado)) continue
        const id = `${registro.origen}:${registro.id}`
        if (vistos.has(id) || registro.duplicado || registro.conflicto) { incidencias.push({ id, motivo: 'ID duplicado o contradictorio.' }); continue }
        vistos.add(id)
        const sede = sucursal(registro)
        if (!sede) { incidencias.push({ id, motivo: 'Sucursal o modalidad sin clasificación segura.' }); continue }
        const lineas = lineasConCantidadVerificada(registro.producto, registro.cantidad)
        if (!lineas) { incidencias.push({ id, motivo: 'Producto o cantidad no interpretables; no se importó.' }); continue }
        const elegidas = lineas.filter(x => elegidos(x.nombre)), totalElegidos = elegidas.reduce((s, x) => s + x.sandwiches, 0)
        const sabores = totalElegidos ? interpretarSaboresElegidos(registro.observaciones, totalElegidos) : null
        const componentes = sabores?.map(x => ({ familia: (premium.has(x.codigo) ? 'Premium' : 'Elegidos comunes') as FamiliaSimulacion, sandwiches: x.sandwiches }))
        const saboresAgrupables = elegidas.length > 1 && !!componentes?.length && componentes.every(x => x.sandwiches % 8 === 0)
        for (const [i, linea] of lineas.entries()) {
            const estandar = familiaEstandar(linea.nombre, linea.presentacion)
            if (estandar) { reservas.push({ id: `sheet:${id}:${i}`, origen: 'reserva', fechaRetiro: registro.fechaEntregaDia, sucursal: sede, familia: estandar, presentacion: linea.presentacion, paquetes: linea.paquetes }); continue }
            if (!elegidos(linea.nombre)) { incidencias.push({ id, motivo: `Producto sin familia segura: ${linea.nombre}.` }); continue }
            if (saboresAgrupables) continue
            if (elegidas.length === 1 && componentes?.length) reservas.push({ id: `sheet:${id}:${i}`, origen: 'reserva', fechaRetiro: registro.fechaEntregaDia, sucursal: sede, familia: 'Elegidos comunes', presentacion: linea.presentacion, paquetes: linea.paquetes, componentes })
            else { reservas.push({ id: `sheet:${id}:${i}`, origen: 'reserva', fechaRetiro: registro.fechaEntregaDia, sucursal: sede, familia: 'Premium', presentacion: linea.presentacion, paquetes: linea.paquetes }); incidencias.push({ id, motivo: 'Sabores sin desglose por paquete; se estimó todo como Premium.' }) }
        }
        if (saboresAgrupables) { componentes!.forEach((x, i) => reservas.push({ id: `sheet:${id}:sabor:${i}`, origen: 'reserva', fechaRetiro: registro.fechaEntregaDia, sucursal: sede, familia: x.familia, presentacion: 8, paquetes: x.sandwiches / 8 })); incidencias.push({ id, motivo: 'Elegidos agrupados por sabor; no se conserva la presentación original de cada paquete en el cronograma.' }) }
    }
    return { reservas, incidencias, pedidos: vistos.size, planchas: reservas.reduce((s, x) => s + x.paquetes * x.presentacion / 8, 0) }
}
