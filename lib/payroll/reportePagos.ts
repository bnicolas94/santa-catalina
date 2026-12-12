const comparadorNombres = new Intl.Collator('es-AR', {
    sensitivity: 'base',
    numeric: true,
    ignorePunctuation: true,
})

export function ordenarReportePagosAlfabeticamente<T extends { empleado: string }>(filas: readonly T[]): T[] {
    return [...filas].sort((a, b) => comparadorNombres.compare(a.empleado.trim(), b.empleado.trim()))
}

export interface PagoCajaReporte {
    cajaOrigen: string | null
    nombreCaja?: string | null
    monto: number
    estado?: string | null
}

export interface FilaPagoPorCaja {
    id: string
    empleadoId?: string | null
    empleado: string
    totalNeto: number
    estado?: string | null
    pagosCaja?: PagoCajaReporte[] | null
}

export interface ResumenPagoCaja {
    cajaOrigen: string | null
    nombreCaja: string
    monto: number
    empleados: number
    movimientos: number
}

export function resumirPagosPorCaja(filas: readonly FilaPagoPorCaja[]): ResumenPagoCaja[] {
    const grupos = new Map<string, ResumenPagoCaja & { empleadosIds: Set<string> }>()

    const agregar = (fila: FilaPagoPorCaja, pago: PagoCajaReporte) => {
        const cajaOrigen = pago.cajaOrigen?.trim() || null
        const clave = cajaOrigen || '__SIN_CAJA__'
        const monto = Number(pago.monto)
        if (!Number.isFinite(monto) || monto <= 0) return
        const existente = grupos.get(clave) || {
            cajaOrigen,
            nombreCaja: pago.nombreCaja?.trim() || (cajaOrigen ? cajaOrigen : 'Sin caja registrada'),
            monto: 0,
            empleados: 0,
            movimientos: 0,
            empleadosIds: new Set<string>(),
        }
        existente.monto += monto
        existente.movimientos += 1
        existente.empleadosIds.add(fila.empleadoId?.trim() || fila.empleado.trim().toLocaleLowerCase('es-AR') || fila.id)
        grupos.set(clave, existente)
    }

    for (const fila of filas) {
        if (fila.estado === 'anulado' || !Number.isFinite(fila.totalNeto) || fila.totalNeto <= 0) continue
        const pagosVigentes = (fila.pagosCaja || []).filter(pago => pago.estado !== 'anulado')
        if (pagosVigentes.length > 0) pagosVigentes.forEach(pago => agregar(fila, pago))
        else agregar(fila, { cajaOrigen: null, nombreCaja: 'Sin caja registrada', monto: fila.totalNeto })
    }

    return [...grupos.values()]
        .map(({ empleadosIds, ...grupo }) => ({ ...grupo, empleados: empleadosIds.size }))
        .sort((a, b) => {
            if (a.cajaOrigen === null) return 1
            if (b.cajaOrigen === null) return -1
            return comparadorNombres.compare(a.nombreCaja, b.nombreCaja)
        })
}

