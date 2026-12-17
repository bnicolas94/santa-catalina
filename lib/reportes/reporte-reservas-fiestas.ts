import { normalizarTexto } from '@/lib/google-sheets-caja'
import { interpretarSaboresElegidos, saboresSheetOnline } from '@/lib/pedidos-online-excel'
import { interpretarLineasPaquetes, interpretarSaboresVentaRapida, validarFiltrosPedidosOnline } from './pedidos-online'
import type { RegistroReservaCandidata } from './reservas-fiestas'

export type FiltrosReporteReservasFiestas = {
    desde: string; hasta: string; modalidad?: string; ubicacion?: string; estado?: string; tipo?: string
}

const premium = new Set(['salame', 'anana', 'beren', 'morron', 'palmito', 'panceta', 'crudo', 'pollo', 'roque', 'atun'])
const esCancelado = (estado: string) => /^(cancelad[oa]|anulad[oa])$/.test(normalizarTexto(estado))
const esPersonalizado = (nombre: string) => /^(surtidos elegidos|elegidos|personalizado|box premium)$/.test(normalizarTexto(nombre))
const esBoxPremium = (nombre: string) => normalizarTexto(nombre) === 'box premium'
const ubicacionReporte = (valor: string) => {
    const clave = normalizarTexto(valor)
    if (clave.includes('villa elisa')) return 'Villa Elisa'
    if (clave.includes('gutierrez') || clave.includes('local 1') || clave.includes('central') || clave.includes('fabrica')) return 'Gutiérrez'
    return 'Sin clasificar'
}

function tipoEstandar(nombre: string, presentacion: number) {
    const clave = normalizarTexto(nombre)
    if (clave.includes('jamon y queso')) return `${presentacion} Jamón y Queso`
    if (clave.includes('clasico')) return `${presentacion} Clásicos`
    if (clave.includes('especial')) return `${presentacion} Especiales`
    if (clave.includes('vegetariano')) return `${presentacion} Vegetarianos`
    return `${presentacion} Otros productos`
}

// Algunas cargas expresan Cantidad en paquetes, mientras otras la expresan en sándwiches.
function lineasVerificadas(producto: string, cantidad: string, observaciones = '') {
    const directas = interpretarLineasPaquetes(producto, cantidad)
    if (directas) return directas
    const normalizado = producto
        .replace(/(\d+\s*x\s*)Box Premium\s*\(\s*(\d+)\s*\)/gi, '$1$2 Box Premium')
        .replace(/(\d+\s*x\s*)Combo Vegetariano(?!\s*(?:\(|\d))/gi, '$1 16 Combo Vegetariano')
    const convertidas = interpretarLineasPaquetes(normalizado, cantidad)
    if (convertidas) return convertidas
    const combos = [...observaciones.matchAll(/^-\s*(\d+\s*x\s*\d+\s+[^\n(]+?)\s*\(\s*\d+\s*u\.?\s*\)\s*$/gim)].map(x => x[1].trim())
    if (combos.length > 1) {
        const desdeObservaciones = interpretarLineasPaquetes(combos.join(' + '), cantidad)
        if (desdeObservaciones) return desdeObservaciones
    }
    const partes = normalizado.trim().split(/\s*\+\s*/)
    const matches = partes.map(parte => parte.trim().match(/^(?:(\d+)\s*x\s*)?(\d+)\s+(.+)$/i))
    if (!matches.length || matches.some(match => !match)) return null
    const paquetes = matches.reduce((total, match) => total + Number(match![1] ?? 1), 0)
    const sandwiches = matches.reduce((total, match) => total + Number(match![1] ?? 1) * Number(match![2]), 0)
    if (!Number.isSafeInteger(Number(cantidad)) || Number(cantidad) !== paquetes) return null
    return interpretarLineasPaquetes(normalizado, String(sandwiches))
}

function saboresBoxesPremium(observaciones: string, sandwichesEsperados: number) {
    const lineas = observaciones.split(/\r?\n/)
    const sabores: Array<{ codigo: string; nombre: string; sandwiches: number }> = []
    let declarados = 0, sinDesglose = 0
    for (let i = 0; i < lineas.length; i++) {
        const box = lineas[i].match(/^\s*-\s*(\d+)\s*x\s*Box Surtidos Premium\s*\(\s*(\d+)\s*u\.?\s*\)/i)
        if (!box) continue
        const esperados = Number(box[1]) * Number(box[2])
        declarados += esperados
        const partes = (lineas[i + 1] ?? '').trim().split(/\s+-\s+/).filter(Boolean)
        const saboresBox = partes.map(parte => parte.match(/^(\d+)\s+(.+)$/))
        const suma = saboresBox.reduce((total, match) => total + Number(match?.[1] ?? 0), 0)
        if (!partes.length || saboresBox.some(match => !match || !saboresSheetOnline[normalizarTexto(match[2])] || Number(match[1]) % 8 !== 0) || suma > esperados) {
            sinDesglose += esperados
            continue
        }
        sinDesglose += esperados - suma
        for (const match of saboresBox) {
            const nombre = match![2].trim()
            sabores.push({ codigo: saboresSheetOnline[normalizarTexto(nombre)], nombre, sandwiches: Number(match![1]) })
        }
        i++
    }
    if (declarados !== sandwichesEsperados) return { sabores: [], sinDesglose: sandwichesEsperados / 8 }
    return { sabores, sinDesglose: sinDesglose / 8 }
}

export function validarFiltrosReporteReservasFiestas(f: FiltrosReporteReservasFiestas) {
    validarFiltrosPedidosOnline(f)
    if (f.desde.slice(0, 4) !== f.hasta.slice(0, 4) || f.desde < `${f.desde.slice(0, 4)}-12-21` || f.hasta > `${f.desde.slice(0, 4)}-12-31`)
        throw new Error('Elegí fechas de entrega entre el 21 y el 31 de diciembre del mismo año.')
    if (f.tipo && !['estandar', 'personalizado', 'premium', 'comun'].includes(f.tipo)) throw new Error('Tipo de paquete inválido.')
}

export function calcularReporteReservasFiestas(registros: RegistroReservaCandidata[], filtros: FiltrosReporteReservasFiestas) {
    validarFiltrosReporteReservasFiestas(filtros)
    const anio = filtros.desde.slice(0, 4)
    const campania = registros.filter(x => x.fechaEntregaDia >= `${anio}-12-21` && x.fechaEntregaDia <= `${anio}-12-31` &&
        /reserva fiestas/i.test(normalizarTexto(x.observaciones)) && !esCancelado(x.estado))
    const opciones = {
        modalidades: [...new Set(campania.map(x => x.modalidad).filter(Boolean))].sort(),
        ubicaciones: [...new Set(campania.map(x => x.ubicacion).filter(Boolean))].sort(),
        estados: [...new Set(campania.map(x => x.estado).filter(Boolean))].sort(),
    }
    const seleccionados = campania.filter(x => x.fechaEntregaDia >= filtros.desde && x.fechaEntregaDia <= filtros.hasta &&
        (!filtros.modalidad || normalizarTexto(x.modalidad) === normalizarTexto(filtros.modalidad)) &&
        (!filtros.ubicacion || normalizarTexto(x.ubicacion) === normalizarTexto(filtros.ubicacion)) &&
        (!filtros.estado || normalizarTexto(x.estado) === normalizarTexto(filtros.estado)))
    const porDia = new Map<string, { fecha: string; pedidos: number; paquetes: number; planchas: number; estandar: number; personalizados: number; premium: number; comunes: number; sinDesglose: number }>()
    const porPaquete = new Map<string, { nombre: string; paquetes: number; planchas: number; villaElisa: number; gutierrez: number; sinClasificar: number }>()
    const porDiaPaquete = new Map<string, { fecha: string; nombre: string; ubicacion: string; paquetes: number; planchas: number }>()
    const porSabor = new Map<string, { codigo: string; nombre: string; tipo: 'Premium' | 'Elegidos comunes'; planchas: number; villaElisa: number; gutierrez: number; sinClasificar: number }>()
    const porDiaSabor = new Map<string, { fecha: string; codigo: string; nombre: string; tipo: 'Premium' | 'Elegidos comunes'; ubicacion: string; planchas: number }>()
    const incidencias: Array<{ id: string; fecha: string; motivo: string; producto?: string; cantidad?: string; cliente?: string; modalidad?: string; ubicacion?: string; observaciones?: string }> = []
    const pedidos = new Set<string>()
    let paquetes = 0, planchas = 0, estandar = 0, personalizados = 0, premiumPlanchas = 0, comunesPlanchas = 0, sinDesglose = 0
    for (const registro of seleccionados) {
        const id = `${registro.origen}:${registro.id}`
        const datosIncidencia = { producto: registro.producto, cantidad: registro.cantidad, cliente: `${registro.nombre} ${registro.apellido}`.trim(), modalidad: registro.modalidad, ubicacion: registro.ubicacion, observaciones: registro.observaciones }
        if (registro.duplicado || registro.conflicto) { incidencias.push({ id, fecha: registro.fechaEntregaDia, motivo: 'ID duplicado o contradictorio', ...datosIncidencia }); continue }
        const lineas = lineasVerificadas(registro.producto, registro.cantidad, registro.observaciones)
        if (!lineas) { incidencias.push({ id, fecha: registro.fechaEntregaDia, motivo: 'Producto o cantidad no interpretables', ...datosIncidencia }); continue }
        const elegidas = lineas.filter(x => esPersonalizado(x.nombre))
        const boxes = elegidas.filter(x => esBoxPremium(x.nombre))
        const otrosElegidos = elegidas.filter(x => !esBoxPremium(x.nombre))
        const sandwichesElegidos = otrosElegidos.reduce((total, x) => total + x.sandwiches, 0)
        const saboresElegidos = sandwichesElegidos ? interpretarSaboresElegidos(registro.observaciones, sandwichesElegidos)
            ?? interpretarSaboresVentaRapida(registro.producto, sandwichesElegidos)
            ?? interpretarSaboresVentaRapida(registro.observaciones, sandwichesElegidos) : null
        const saboresPremium = boxes.length ? saboresBoxesPremium(registro.observaciones, boxes.reduce((total, x) => total + x.sandwiches, 0)) : { sabores: [], sinDesglose: 0 }
        const fecha = registro.fechaEntregaDia
        const ubicacion = ubicacionReporte(registro.ubicacion)
        const dia = porDia.get(fecha) ?? { fecha, pedidos: 0, paquetes: 0, planchas: 0, estandar: 0, personalizados: 0, premium: 0, comunes: 0, sinDesglose: 0 }
        let incluido = false
        let incluyeBoxes = false, incluyeOtrosElegidos = false
        for (const linea of lineas) {
            const custom = esPersonalizado(linea.nombre)
            if (filtros.tipo === 'estandar' && custom) continue
            if (filtros.tipo === 'personalizado' && !custom) continue
            if (filtros.tipo === 'premium' && (!custom || !(esBoxPremium(linea.nombre) || saboresElegidos?.some(x => premium.has(x.codigo))))) continue
            if (filtros.tipo === 'comun' && (!custom || !(esBoxPremium(linea.nombre) ? saboresPremium.sabores.some(x => !premium.has(x.codigo)) : saboresElegidos?.some(x => !premium.has(x.codigo))))) continue
            incluido = true
            if (custom) {
                if (esBoxPremium(linea.nombre)) incluyeBoxes = true
                else incluyeOtrosElegidos = true
            }
            const nombre = esBoxPremium(linea.nombre) ? `Box Premium x${linea.presentacion}` : custom ? `Elegidos x${linea.presentacion}` : tipoEstandar(linea.nombre, linea.presentacion)
            const actual = porPaquete.get(nombre) ?? { nombre, paquetes: 0, planchas: 0, villaElisa: 0, gutierrez: 0, sinClasificar: 0 }
            actual.paquetes += linea.paquetes
            actual.planchas += linea.sandwiches / 8
            if (ubicacion === 'Villa Elisa') actual.villaElisa += linea.paquetes
            else if (ubicacion === 'Gutiérrez') actual.gutierrez += linea.paquetes
            else actual.sinClasificar += linea.paquetes
            porPaquete.set(nombre, actual)
            const claveDiaPaquete = JSON.stringify([fecha, nombre, ubicacion])
            const diarioPaquete = porDiaPaquete.get(claveDiaPaquete) ?? { fecha, nombre, ubicacion, paquetes: 0, planchas: 0 }
            diarioPaquete.paquetes += linea.paquetes
            diarioPaquete.planchas += linea.sandwiches / 8
            porDiaPaquete.set(claveDiaPaquete, diarioPaquete)
            paquetes += linea.paquetes
            planchas += linea.sandwiches / 8
            dia.paquetes += linea.paquetes
            dia.planchas += linea.sandwiches / 8
            if (custom) { personalizados += linea.paquetes; dia.personalizados += linea.paquetes }
            else { estandar += linea.paquetes; dia.estandar += linea.paquetes }
            if (!custom && nombre.includes('Otros productos')) incidencias.push({ id, fecha, motivo: `Familia estándar sin clasificar: ${linea.nombre}` })
        }
        if (!incluido) continue
        if (elegidas.length && filtros.tipo !== 'estandar') {
            const faltantes = (incluyeOtrosElegidos && !saboresElegidos ? sandwichesElegidos / 8 : 0) +
                (incluyeBoxes ? saboresPremium.sinDesglose : 0)
            if (faltantes > 0) {
                sinDesglose += faltantes; dia.sinDesglose += faltantes
                incidencias.push({ id, fecha, motivo: `${faltantes} planchas personalizadas sin sabores verificables` })
            }
            const saboresIncluidos = [...(incluyeOtrosElegidos ? saboresElegidos ?? [] : []), ...(incluyeBoxes ? saboresPremium.sabores : [])]
            for (const sabor of saboresIncluidos) {
                    const esPremium = premium.has(sabor.codigo)
                    const cantidad = sabor.sandwiches / 8
                    const actual = porSabor.get(sabor.codigo) ?? { codigo: sabor.codigo, nombre: sabor.nombre, tipo: esPremium ? 'Premium' as const : 'Elegidos comunes' as const, planchas: 0, villaElisa: 0, gutierrez: 0, sinClasificar: 0 }
                    actual.planchas += cantidad; porSabor.set(sabor.codigo, actual)
                    if (ubicacion === 'Villa Elisa') actual.villaElisa += cantidad
                    else if (ubicacion === 'Gutiérrez') actual.gutierrez += cantidad
                    else actual.sinClasificar += cantidad
                    const claveDiaSabor = JSON.stringify([fecha, sabor.codigo, ubicacion])
                    const diario = porDiaSabor.get(claveDiaSabor) ?? { fecha, codigo: sabor.codigo, nombre: sabor.nombre, tipo: actual.tipo, ubicacion, planchas: 0 }
                    diario.planchas += cantidad; porDiaSabor.set(claveDiaSabor, diario)
                    if (esPremium) { premiumPlanchas += cantidad; dia.premium += cantidad }
                    else { comunesPlanchas += cantidad; dia.comunes += cantidad }
            }
        }
        pedidos.add(id)
        dia.pedidos++
        porDia.set(fecha, dia)
    }
    return { filtros, opciones, resumen: { pedidos: pedidos.size, paquetes, planchas, estandar, personalizados, premiumPlanchas, comunesPlanchas, sinDesglose, incidencias: incidencias.length },
        porDia: [...porDia.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
        porPaquete: [...porPaquete.values()].sort((a, b) => b.paquetes - a.paquetes || a.nombre.localeCompare(b.nombre)),
        porDiaPaquete: [...porDiaPaquete.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre) || a.ubicacion.localeCompare(b.ubicacion)),
        porSabor: [...porSabor.values()].sort((a, b) => b.planchas - a.planchas || a.nombre.localeCompare(b.nombre)),
        porDiaSabor: [...porDiaSabor.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || b.planchas - a.planchas || a.nombre.localeCompare(b.nombre) || a.ubicacion.localeCompare(b.ubicacion)), incidencias }
}
