import { aplicaRecetaAPresentacion, calcularCantidadInsumoPorPaquete } from '@/lib/services/produccion-insumos'
import type { ProductoConReceta } from './consumo-pedidos'
import type { calcularReporteReservasFiestas } from './reporte-reservas-fiestas'

type Reporte = ReturnType<typeof calcularReporteReservasFiestas>
type Insumo = { id: string; nombre: string; unidad: string; cantidad: number; precioUnitario: number | null; costo: number | null }

export function sumarCostos(filas: { costo: number | null }[]) {
    const importes = filas.flatMap(x => x.costo === null ? [] : [Math.round(x.costo * 100)])
    return importes.length ? importes.reduce((a, b) => a + b, 0) / 100 : null
}

export function calcularInsumosSemanalesFiestas(reporte: Reporte, productos: ProductoConReceta[]) {
    const semanas = new Map<string, { desde: string; hasta: string; insumos: Map<string, Insumo>; pendientes: Set<string> }>()
    const semana = (fecha: string) => {
        const inicio = new Date(`${fecha}T00:00:00Z`)
        inicio.setUTCDate(inicio.getUTCDate() - (inicio.getUTCDay() + 6) % 7)
        const desde = inicio.toISOString().slice(0, 10)
        inicio.setUTCDate(inicio.getUTCDate() + 6)
        const actual = semanas.get(desde) ?? { desde, hasta: inicio.toISOString().slice(0, 10), insumos: new Map<string, Insumo>(), pendientes: new Set<string>() }
        semanas.set(desde, actual)
        return actual
    }
    const agregar = (actual: ReturnType<typeof semana>, ficha: { insumoId: string; insumo: { nombre: string; unidadMedida: string; precioUnitario: number } }, cantidad: number) => {
        if (!Number.isFinite(cantidad) || cantidad <= 0) {
            actual.pendientes.add(`Cantidad inválida para ${ficha.insumo.nombre}`)
            return
        }
        const precio = ficha.insumo.precioUnitario
        const precioUnitario = Number.isFinite(precio) && precio > 0 ? precio : null
        if (precioUnitario === null) actual.pendientes.add(`Sin precio vigente para ${ficha.insumo.nombre}`)
        const fila: Insumo = actual.insumos.get(ficha.insumoId) ?? { id: ficha.insumoId, nombre: ficha.insumo.nombre, unidad: ficha.insumo.unidadMedida, cantidad: 0, precioUnitario, costo: null }
        fila.cantidad += cantidad
        fila.costo = precioUnitario === null ? null : Math.round(fila.cantidad * precioUnitario * 100) / 100
        actual.insumos.set(fila.id, fila)
    }
    const elegidos = productos.filter(p => p.codigoInterno === 'ELE')
    const recetas = elegidos.length === 1 ? elegidos[0].recetasElegidos ?? [] : []
    const aplicarElegidos = (actual: ReturnType<typeof semana>, fichas: typeof recetas, veces: number, etiqueta: string) => {
        if (!fichas.length) actual.pendientes.add(`Falta receta de ${etiqueta}`)
        for (const ficha of fichas) {
            if (!Number.isFinite(ficha.merma) || ficha.merma < 0 || ficha.merma >= 100) {
                actual.pendientes.add(`Merma inválida para ${ficha.insumo.nombre}`)
                continue
            }
            agregar(actual, ficha, veces * ficha.cantidad / (1 - ficha.merma / 100))
        }
    }
    for (const fila of reporte.porDiaPaquete) {
        const actual = semana(fila.fecha)
        const personalizado = /^(?:Elegidos|Box Premium) x(\d+)$/.exec(fila.nombre)
        if (personalizado) {
            aplicarElegidos(actual, recetas.filter(r => r.alcance === 'empaque' && r.presentacion?.cantidad === Number(personalizado[1])), fila.paquetes, `empaque x${personalizado[1]}`)
            continue
        }
        const estandar = /^(\d+) (Jamón y Queso|Clásicos|Especiales|Vegetarianos)$/.exec(fila.nombre)
        const codigos: Record<string, string> = { 'Jamón y Queso': 'JQ', 'Clásicos': 'CLA', 'Especiales': 'ESP' }
        const candidatos = estandar ? productos.filter(p => estandar[2] === 'Vegetarianos'
            ? /^(?:combo )?vegetarianos?$/i.test(p.nombre.trim())
            : p.codigoInterno === codigos[estandar[2]]) : []
        const producto = candidatos.length === 1 ? candidatos[0] : undefined
        const presentaciones = producto?.presentaciones.filter(p => p.cantidad === Number(estandar?.[1])) ?? []
        const fichas = presentaciones.length === 1 ? producto!.fichasTecnicas.filter(f => aplicaRecetaAPresentacion(f, presentaciones[0].id)) : []
        if (!fichas.length) actual.pendientes.add(`Falta ficha técnica inequívoca para ${fila.nombre}`)
        for (const ficha of fichas) agregar(actual, ficha, fila.paquetes * calcularCantidadInsumoPorPaquete(ficha, presentaciones[0].cantidad))
    }
    for (const fila of reporte.porDiaSabor) {
        aplicarElegidos(semana(fila.fecha), recetas.filter(r => r.alcance === 'sabor' && r.variante?.codigo === fila.codigo), fila.planchas, fila.nombre)
    }
    for (const incidencia of reporte.incidencias) semana(incidencia.fecha).pendientes.add(incidencia.motivo)
    return [...semanas.values()].sort((a, b) => a.desde.localeCompare(b.desde)).map(actual => ({
        desde: actual.desde < reporte.filtros.desde ? reporte.filtros.desde : actual.desde,
        hasta: actual.hasta > reporte.filtros.hasta ? reporte.filtros.hasta : actual.hasta,
        insumos: [...actual.insumos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-AR')),
        costo: sumarCostos([...actual.insumos.values()]),
        pendientes: [...actual.pendientes].sort(),
    }))
}
