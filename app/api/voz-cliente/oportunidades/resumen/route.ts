import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { autorizarVoz, errorVoz } from '@/lib/voz-cliente/api'
import { obtenerConfiguracionVoz } from '@/lib/voz-cliente/configuracion'
import { diaArgentinaSheet } from '@/lib/google-sheets-caja'

export async function GET() {
    const auth = await autorizarVoz('permisoVozOportunidades'); if (auth.rechazo) return auth.rechazo
    try {
        const hoy = diaArgentinaSheet(new Date())!
        const config = (await obtenerConfiguracionVoz()).valor as { accionesProximasDias: number }
        const proxima = new Date(`${hoy}T12:00:00Z`)
        proxima.setUTCDate(proxima.getUTCDate() + config.accionesProximasDias)
        const horizonte = proxima.toISOString().slice(0, 10)
        const [oportunidades, acciones] = await Promise.all([
            prisma.vozOportunidad.findMany({ where: { principalId: null }, select: { estado: true, fechaLimite: true, fechaSeguimiento: true,
                responsableId: true, reincideDeId: true, riesgoAlimentario: true, createdAt: true, cerradaAt: true,
                ultimaIncidenciaAt: true, version: true, evaluaciones: { orderBy: { createdAt: 'desc' }, take: 1,
                    select: { resultado: true, oportunidadVersion: true } } } }),
            prisma.vozAccionOportunidad.findMany({ where: { estado: { in: ['PENDIENTE', 'EN_EJECUCION'] },
                OR: [{ oportunidad: { estado: { not: 'CERRADA' }, principalId: null } }, { oportunidad: { principal: { estado: { not: 'CERRADA' } } } }] },
                select: { fechaLimite: true } }),
        ])
        const abiertas = oportunidades.filter(o => o.estado !== 'CERRADA')
        const vigente = (o: typeof oportunidades[number]) => o.evaluaciones[0]?.oportunidadVersion === o.version ||
            o.estado === 'CERRADA' && o.evaluaciones[0]?.oportunidadVersion === o.version - 1
        const evaluadas = oportunidades.filter(o => o.evaluaciones.length && vigente(o) && !['PENDIENTE', 'EVIDENCIA_INSUFICIENTE'].includes(o.evaluaciones[0].resultado))
        const efectivas = evaluadas.filter(o => o.evaluaciones[0].resultado === 'EFECTIVA').length
        const cierres = oportunidades.filter(o => o.cerradaAt && o.cerradaAt >= o.createdAt)
        const diasCierre = cierres.length ? cierres.reduce((n, o) => n + (o.cerradaAt!.getTime() - o.createdAt.getTime()) / 86400000, 0) / cierres.length : null
        const ultimaIncidencia = oportunidades.reduce<Date | null>((max, o) => o.ultimaIncidenciaAt && (!max || o.ultimaIncidenciaAt > max) ? o.ultimaIncidenciaAt : max, null)
        const evaluacionesDesactualizadas = abiertas.filter(o => o.evaluaciones.length > 0 && !vigente(o)).length
        const evaluacionesInsuficientes = abiertas.filter(o => o.evaluaciones.length > 0 && vigente(o) && o.evaluaciones[0].resultado === 'EVIDENCIA_INSUFICIENTE').length
        return NextResponse.json({
            activas: abiertas.length, detectadas: abiertas.filter(o => o.estado === 'DETECTADA').length,
            analisis: abiertas.filter(o => o.estado === 'EN_ANALISIS').length,
            ejecucion: abiertas.filter(o => o.estado === 'EN_EJECUCION').length,
            seguimiento: abiertas.filter(o => o.estado === 'EN_SEGUIMIENTO').length,
            vencidas: abiertas.filter(o => o.fechaLimite && o.fechaLimite < hoy).length,
            cerradas: oportunidades.length - abiertas.length,
            reincidentes: oportunidades.filter(o => o.reincideDeId).length,
            sinResponsable: abiertas.filter(o => !o.responsableId).length,
            accionesVencidas: acciones.filter(a => a.fechaLimite && a.fechaLimite < hoy).length,
            accionesProximas: acciones.filter(a => a.fechaLimite && a.fechaLimite >= hoy && a.fechaLimite <= horizonte).length,
            horizonteAccionesDias: config.accionesProximasDias,
            seguimientosVencidos: abiertas.filter(o => o.estado === 'EN_SEGUIMIENTO' && o.fechaSeguimiento && o.fechaSeguimiento < hoy).length,
            evaluacionesPendientes: abiertas.filter(o => !o.evaluaciones.length || !vigente(o) || ['PENDIENTE', 'EVIDENCIA_INSUFICIENTE'].includes(o.evaluaciones[0].resultado)).length,
            evaluacionesDesactualizadas, evaluacionesInsuficientes,
            riesgosPendientes: abiertas.filter(o => o.riesgoAlimentario).length,
            efectivas, totalEvaluaciones: evaluadas.length, porcentajeEfectivas: evaluadas.length ? efectivas / evaluadas.length * 100 : null,
            ultimaIncidenciaAt: ultimaIncidencia, diasCierre, cierresMedidos: cierres.length, corte: hoy,
        }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (e) { return errorVoz(e) }
}
