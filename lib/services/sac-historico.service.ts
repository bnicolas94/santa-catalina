import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { fechaClaveRRHH, instanteRRHH, validarFechaCivilRRHH } from '@/lib/rrhh/fechas'
import { normalizarTipoLiquidacion } from '@/lib/analytics/liquidaciones'
import { rangoHistoricoLiquidacion } from '@/lib/payroll/liquidaciones'
import { formatoPeriodoSac, ORIGEN_SAC_HISTORICO } from '@/lib/payroll/sac-historico'
import { CajaService } from './caja.service'

export interface FilaSacHistorico {
    empleadoId: string
    caja: string
    centavos: number
    diasComputados: number
}

/** Flujo de backoffice, sólo para pagos históricos sin recibo ni egreso registrado.
 * El operador y los IDs resueltos se entregan por un canal administrativo autorizado. */
export async function registrarSacHistorico(input: {
    operador: string
    lote: string
    anio: number
    semestre: 1 | 2
    fechaPago: string
    filas: FilaSacHistorico[]
}) {
    const { operador, lote, anio, semestre, fechaPago, filas } = input
    if (!/^[-a-zA-Z0-9_]{1,80}$/.test(lote) || !Number.isInteger(anio) || anio < 2000 || anio > 2100
        || ![1, 2].includes(semestre) || validarFechaCivilRRHH(fechaPago) !== fechaPago
        || fechaPago > fechaClaveRRHH(new Date()) || !filas.length || filas.length > 100
        || new Set(filas.map(f => f.empleadoId)).size !== filas.length
        || filas.some(f => !f.empleadoId || !f.caja || !Number.isSafeInteger(f.centavos) || f.centavos <= 0
            || !Number.isInteger(f.diasComputados) || f.diasComputados < 1 || f.diasComputados > 184)) {
        throw new Error('Datos del lote SAC inválidos.')
    }
    const periodo = formatoPeriodoSac(anio, semestre)
    const desde = instanteRRHH(periodo.desde)
    const hasta = instanteRRHH(periodo.hasta)
    const fecha = instanteRRHH(fechaPago, '12:00:00')
    const cajas = [...new Set(filas.map(f => f.caja))]
    const ids = filas.map(f => f.empleadoId).sort()
    return prisma.$transaction(async tx => {
        for (const id of ids) {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${'liquidacion:' + id}))::text`
        }
        await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext('finanzas:e13:permisos'))::text`
        const actor = await tx.empleado.findUnique({ where: { id: operador },
            select: { activo: true, rol: true, rolRel: { select: { nombre: true } }, ubicacion: { select: { activo: true, tipo: true } } } })
        if (!actor?.activo || (actor.rolRel?.nombre ?? actor.rol) !== 'ADMIN'
            || actor.ubicacion?.activo === false || actor.ubicacion?.tipo === 'LOCAL') {
            throw new Error('La carga histórica requiere un administrador activo fuera de una sede local.')
        }
        await tx.$queryRaw`SELECT id FROM saldos_caja WHERE tipo IN (${Prisma.join(cajas)}) ORDER BY id FOR UPDATE`
        const empleados = await tx.empleado.findMany({ where: { id: { in: ids }, activo: true, incluidoNomina: true }, select: { id: true } })
        if (empleados.length !== filas.length) throw new Error('Hay legajos inexistentes o no elegibles.')

        const recibos = await tx.liquidacionSueldo.findMany({
            where: { empleadoId: { in: ids }, OR: [
                { tipo: { in: ['SAC', 'AGUINALDO'], mode: 'insensitive' } },
                { periodo: { contains: 'aguinaldo', mode: 'insensitive' } },
                { periodo: { contains: 'SAC', mode: 'insensitive' } },
            ] },
            include: { movimientosCaja: true },
        })
        const relacionados = recibos.filter(r => {
            if (normalizarTipoLiquidacion(r.tipo, r.periodo) !== 'SAC') return false
            if (r.periodoDesde && r.periodoHasta) return r.periodoDesde <= hasta && r.periodoHasta >= desde
            const historico = rangoHistoricoLiquidacion(r.periodo, r.desglose)
            if (historico) return historico.desde <= periodo.hasta && historico.hasta >= periodo.desde
            const m = /([12])\s*[º°]?\s*semestre\s+(\d{4})/i.exec(r.periodo)
            return !m || (Number(m[1]) === semestre && Number(m[2]) === anio)
        })
        const movimientos: { empleadoId: string; reciboId: string; egresoId: string }[] = []
        for (const fila of filas) {
            const previos = relacionados.filter(r => r.empleadoId === fila.empleadoId)
            if (!previos.length) continue
            const [r] = previos
            const meta = r.desglose as { origen?: string; lote?: string; fechaPago?: string; diasComputados?: number } | null
            const egresos = r.movimientosCaja.filter(m => m.estado === 'activo')
            const [m] = egresos
            if (previos.length !== 1 || r.estado !== 'pagado' || !r.registradaEnCaja
                || meta?.origen !== ORIGEN_SAC_HISTORICO || meta.lote !== lote || meta.fechaPago !== fechaPago
                || meta.diasComputados !== fila.diasComputados || Math.round(r.totalNeto * 100) !== fila.centavos
                || egresos.length !== 1 || m.tipo !== 'egreso' || m.medioPago !== 'efectivo'
                || m.cajaOrigen !== fila.caja || fechaClaveRRHH(m.fecha) !== fechaPago || Math.round(m.monto * 100) !== fila.centavos) {
                throw new Error('SAC previo con diferencias o trazabilidad ambigua. No se aplicó el lote.')
            }
            movimientos.push({ empleadoId: fila.empleadoId, reciboId: r.id, egresoId: m.id })
        }
        if (movimientos.length === filas.length) return { creados: 0, movimientos }
        if (movimientos.length) throw new Error('El lote aparece parcialmente registrado. Conciliar antes de continuar.')

        const candidatos = await tx.movimientoCaja.count({ where: {
            tipo: 'egreso', estado: 'activo', cajaOrigen: { in: cajas }, fecha: { gte: instanteRRHH(fechaPago), lte: new Date() },
            OR: [{ concepto: { contains: 'aguinaldo', mode: 'insensitive' } },
                { descripcion: { contains: lote } },
                { AND: [{ liquidacionSueldoId: null }, {
                    monto: { in: [...new Set(filas.map(f => f.centavos / 100).concat(cajas.map(c => filas.filter(f => f.caja === c).reduce((n, f) => n + f.centavos, 0) / 100)))] },
                }] }],
        } })
        if (candidatos) throw new Error('Hay egresos preexistentes para conciliar.')
        const saldos = await tx.saldoCaja.findMany({ where: { tipo: { in: cajas } }, include: { ubicacion: true } })
        for (const caja of cajas) {
            const saldo = saldos.find(c => c.tipo === caja)
            const total = filas.filter(f => f.caja === caja).reduce((s, f) => s + f.centavos, 0)
            if (!saldo?.activo || saldo.ubicacion?.activo === false || Math.round(saldo.saldo * 100) < total) {
                throw new Error('Una caja no está disponible o su saldo no cubre el egreso pendiente.')
            }
        }
        for (const fila of filas) {
            const importe = fila.centavos / 100
            const recibo = await tx.liquidacionSueldo.create({ data: {
                empleadoId: fila.empleadoId, periodo: `SAC ${semestre}º Semestre ${anio}`, tipo: 'SAC',
                estado: 'pagado', periodoDesde: desde, periodoHasta: hasta, registradaEnCaja: true,
                sueldoProporcional: importe, totalNeto: importe,
                desglose: { origen: ORIGEN_SAC_HISTORICO, lote, fechaPago, diasComputados: fila.diasComputados, operador, centavos: fila.centavos },
            }, select: { id: true } })
            const egreso = await CajaService.createMovimientoEnTx(tx, {
                tipo: 'egreso', concepto: 'pago_sueldo', medioPago: 'efectivo', monto: importe,
                fecha, cajaOrigen: fila.caja, usuarioId: operador, liquidacionSueldoId: recibo.id,
                descripcion: `Regularización de aguinaldo ya abonado · ${periodo.etiqueta} · lote ${lote}`,
            })
            movimientos.push({ empleadoId: fila.empleadoId, reciboId: recibo.id, egresoId: egreso.id })
        }
        return { creados: filas.length, movimientos }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000 })
}
