import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { diaArgentinaSheet } from '@/lib/google-sheets-caja'

export async function GET() {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try {
        const hoy = diaArgentinaSheet(new Date())!
        const [activas, detectadas, analisis, ejecucion, seguimiento, vencidas, cerradas, reincidentes, sinResponsable, accionesVencidas,
            accionesProximas, evaluaciones, cierres, seguimientosVencidos, evaluacionesPendientes, riesgosPendientes] = await Promise.all([
            prisma.vozOportunidad.count({ where: { estado: { not: 'CERRADA' } } }),
            prisma.vozOportunidad.count({ where: { estado: 'DETECTADA' } }),
            prisma.vozOportunidad.count({ where: { estado: 'EN_ANALISIS' } }),
            prisma.vozOportunidad.count({ where: { estado: 'EN_EJECUCION' } }),
            prisma.vozOportunidad.count({ where: { estado: 'EN_SEGUIMIENTO' } }),
            prisma.vozOportunidad.count({ where: { estado: { not: 'CERRADA' }, fechaLimite: { lt: hoy } } }),
            prisma.vozOportunidad.count({ where: { estado: 'CERRADA' } }),
            prisma.vozOportunidad.count({ where: { reincideDeId: { not: null } } }),
            prisma.vozOportunidad.count({ where: { estado: { not: 'CERRADA' }, responsableId: null } }),
            prisma.vozAccionOportunidad.count({ where: { estado: { in: ['PENDIENTE', 'EN_EJECUCION'] }, fechaLimite: { lt: hoy } } }),
            prisma.vozAccionOportunidad.count({ where: { estado: { in: ['PENDIENTE', 'EN_EJECUCION'] }, fechaLimite: { gte: hoy } } }),
            prisma.vozEvaluacionOportunidad.groupBy({ by: ['resultado'], _count: { _all: true } }),
            prisma.vozOportunidad.findMany({ where: { cerradaAt: { not: null } }, select: { createdAt: true, cerradaAt: true } }),
            prisma.vozOportunidad.count({ where: { estado: 'EN_SEGUIMIENTO', fechaSeguimiento: { lt: hoy } } }),
            prisma.vozOportunidad.count({ where: { estado: 'EN_SEGUIMIENTO', evaluaciones: { none: {} } } }),
            prisma.vozOportunidad.count({ where: { riesgoAlimentario: true, estado: { not: 'CERRADA' } } }),
        ])
        const verificadas = evaluaciones.filter(e => e.resultado === 'EFECTIVA').reduce((n, e) => n + e._count._all, 0)
        const totalEvaluaciones = evaluaciones.reduce((n, e) => n + e._count._all, 0)
        const cierresValidos = cierres.filter(c => c.cerradaAt! >= c.createdAt)
        const diasCierre = cierresValidos.length ? cierresValidos.reduce((n, c) => n + (c.cerradaAt!.getTime() - c.createdAt.getTime()) / 86400000, 0) / cierresValidos.length : null
        return NextResponse.json({ activas, detectadas, analisis, ejecucion, seguimiento, vencidas, cerradas, reincidentes, sinResponsable,
            accionesVencidas, accionesProximas, seguimientosVencidos, evaluacionesPendientes, riesgosPendientes,
            efectivas: verificadas, totalEvaluaciones, porcentajeEfectivas: totalEvaluaciones ? verificadas / totalEvaluaciones * 100 : null,
            diasCierre, cierresMedidos: cierresValidos.length, corte: hoy }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (e) { return errorVoz(e) }
}
