import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { fechaPagoSacHistorico, ORIGEN_SAC_HISTORICO } from '@/lib/payroll/sac-historico'
import { instanteRRHH } from '@/lib/rrhh/fechas'
import { montoEfectivoReciboMixto } from '@/lib/payroll/cierreMensualMixto'
import { separarHorasExtrasYAdeudadas } from '@/lib/payroll/ajustesHorasExtras'
import { nombreEmpleadoApellidoPrimero } from '@/lib/rrhh/nombres-empleados'
import {
    antiguedadMesesCompletos,
    esPeriodoPruebaSeisMeses,
    requierePreavisoEnPeriodoPrueba,
} from '@/lib/payroll/periodoPrueba'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
        const desde = searchParams.get('desde')
        const hasta = searchParams.get('hasta')

        if (!desde || !hasta) {
            return NextResponse.json({ error: 'Parámetros desde y hasta son requeridos' }, { status: 400 })
        }

        const fechaInicio = new Date(`${desde}T00:00:00.000Z`)
        const fechaFin = new Date(`${hasta}T23:59:59.999Z`)

        const [liquidaciones, liquidacionesFinales, cajas] = await Promise.all([
            prisma.liquidacionSueldo.findMany({
                where: {
                    OR: [
                        { fechaGeneracion: { gte: fechaInicio, lte: fechaFin } },
                        { tipo: 'SAC', AND: [
                            { desglose: { path: ['origen'], equals: ORIGEN_SAC_HISTORICO } },
                            { desglose: { path: ['fechaPago'], gte: desde, lte: hasta } },
                        ] },
                    ],
                    estado: 'pagado'
                },
                include: {
                    empleado: true,
                    items: true,
                    movimientosCaja: {
                        where: {
                            tipo: 'egreso',
                            estado: 'activo',
                            movimientoReversaDeId: null,
                        },
                        select: { id: true, cajaOrigen: true, monto: true, estado: true },
                        orderBy: { createdAt: 'asc' },
                    },
                    cierreMensualMixto: {
                        select: {
                            periodo: true,
                            totalDevengado: true,
                            netoRecibo: true,
                            efectivoCalculado: true,
                            pagos: { select: { medio: true, monto: true, estado: true } },
                        },
                    },
                },
                orderBy: [
                    { empleado: { nombre: 'asc'} },
                    { fechaGeneracion: 'asc' }
                ]
            }),
            prisma.liquidacionFinal.findMany({
                where: {
                    fechaEgreso: {
                        gte: fechaInicio,
                        lte: fechaFin
                    }
                },
                include: {
                    empleado: true,
                    anuladoPor: { select: { id: true, nombre: true, apellido: true } },
                    movimientosCaja: {
                        where: {
                            tipo: 'egreso',
                            movimientoReversaDeId: null,
                        },
                        select: {
                            id: true,
                            cajaOrigen: true,
                            monto: true,
                            concepto: true,
                            estado: true,
                        },
                        orderBy: { createdAt: 'asc' },
                    },
                },
                orderBy: {
                    fechaEgreso: 'asc'
                }
            }),
            prisma.saldoCaja.findMany({
                select: {
                    tipo: true,
                    nombre: true,
                    ubicacion: { select: { nombre: true } },
                },
            }),
        ])

        const nombresCaja = new Map(cajas.map(caja => [
            caja.tipo,
            [caja.nombre || caja.tipo, caja.ubicacion?.nombre].filter(Boolean).join(' · '),
        ]))
        const pagoCaja = (movimiento: { id: string; cajaOrigen: string | null; monto: number; estado: string }) => ({
            ...movimiento,
            nombreCaja: movimiento.cajaOrigen
                ? nombresCaja.get(movimiento.cajaOrigen) || movimiento.cajaOrigen
                : 'Sin caja registrada',
        })

        // Map the data for easier consumption in the frontend
        const fechaPago = (liq: typeof liquidaciones[number]) => liq.tipo === 'SAC' ? fechaPagoSacHistorico(liq.desglose) : null
        const reporteSueldos = liquidaciones.filter(liq => {
            const pago = fechaPago(liq)
            return !pago || (pago >= desde && pago <= hasta)
        }).map(liq => {
            const pago = fechaPago(liq)
            const esMixto = liq.tipo === 'MENSUAL_MIXTA'
            const detalleHoras = separarHorasExtrasYAdeudadas({
                horasExtras: liq.horasExtras,
                ajusteHorasExtras: liq.ajusteHorasExtras,
                montoHorasExtras: liq.montoHorasExtras,
                desglose: liq.desglose,
            })
            const efectivoMixto = esMixto ? montoEfectivoReciboMixto(liq.cierreMensualMixto) : 0
            const totalEgresos = liq.descuentosPrestamos
            const montoAdicionales = liq.items.reduce((acc, item) => acc + item.montoCalculado, 0)
            const soloSueldoBase = liq.sueldoProporcional + liq.montoHorasNormales + liq.montoHorasFeriado
            
            return {
                id: liq.id,
                empleadoId: liq.empleadoId,
                tipo: liq.tipo,
                manualData: esMixto ? {
                    origen: 'MENSUAL_MIXTA_EFECTIVO',
                    periodo: liq.cierreMensualMixto?.periodo,
                    totalDevengado: liq.cierreMensualMixto?.totalDevengado,
                    netoReciboOficial: liq.cierreMensualMixto?.netoRecibo,
                    efectivoAbonado: efectivoMixto,
                } : liq.desglose,
                empleado: nombreEmpleadoApellidoPrimero(liq.empleado),
                empleadoDatos: {
                    nombre: liq.empleado.nombre,
                    apellido: liq.empleado.apellido,
                    dni: liq.empleado.dni,
                    fechaIngreso: liq.empleado.fechaIngreso,
                },
                periodo: liq.periodo,
                fechaGeneracion: pago ? instanteRRHH(pago, '12:00:00') : liq.fechaGeneracion,
                fechaRegistro: liq.fechaGeneracion,
                horasExtras: esMixto ? 0 : detalleHoras.horasExtras,
                horasFeriado: esMixto ? 0 : liq.horasFeriado,
                ajusteHorasExtras: esMixto ? 0 : detalleHoras.horasAdeudadas,
                montoHorasExtras: esMixto ? 0 : liq.montoHorasExtras,
                montoAjusteHorasExtras: esMixto ? 0 : detalleHoras.montoHorasAdeudadas,
                sueldoProporcional: esMixto ? efectivoMixto : liq.sueldoProporcional,
                montoHorasNormales: esMixto ? 0 : liq.montoHorasNormales,
                montoHorasFeriado: esMixto ? 0 : liq.montoHorasFeriado,
                montoAdicionales: esMixto ? 0 : montoAdicionales,
                totalBruto: esMixto ? efectivoMixto : soloSueldoBase + liq.montoHorasExtras + montoAdicionales,
                descuentos: esMixto ? 0 : totalEgresos,
                totalNeto: esMixto ? efectivoMixto : liq.totalNeto,
                esMixtoEfectivo: esMixto,
                pagosCaja: liq.movimientosCaja.map(pagoCaja),
            }
        })

        const reporteFinales = liquidacionesFinales.map(liq => {
            const movimientoCaja = liq.movimientosCaja.find(movimiento =>
                movimiento.concepto.toUpperCase() === 'LIQUIDACION_FINAL'
            ) || liq.movimientosCaja[0] || null

            return {
                id: liq.id,
                empleadoId: liq.empleadoId,
                tipo: 'FINAL',
                estado: liq.estado,
                motivoAnulacion: liq.motivoAnulacion,
                anuladoAt: liq.anuladoAt,
                anuladoPor: liq.anuladoPor,
                movimientoCaja: liq.estado === 'pagado' ? movimientoCaja : null,
                pagosCaja: liq.movimientosCaja.map(pagoCaja),
                manualData: { 
                    esLiquidacionFinal: true,
                    tipoEgreso: liq.tipoEgreso,
                    antiguedadAnios: liq.antiguedadAnios,
                    antiguedadMeses: antiguedadMesesCompletos(liq.empleado.fechaIngreso || liq.fechaEgreso, liq.fechaEgreso),
                    enPeriodoPrueba: liq.tipoEgreso === 'DESPIDO_SIN_CAUSA'
                        && Boolean(liq.empleado.fechaIngreso)
                        && esPeriodoPruebaSeisMeses(liq.empleado.fechaIngreso!, liq.fechaEgreso),
                    requierePreavisoPeriodoPrueba: requierePreavisoEnPeriodoPrueba(liq.fechaEgreso),
                    fechaEgreso: liq.fechaEgreso,
                    conceptos: liq.detalleConceptos
                },
                empleado: nombreEmpleadoApellidoPrimero(liq.empleado),
                empleadoDatos: {
                    nombre: liq.empleado.nombre,
                    apellido: liq.empleado.apellido,
                    dni: liq.empleado.dni,
                    fechaIngreso: liq.empleado.fechaIngreso,
                },
                periodo: `Liquidación Final (${liq.tipoEgreso})`,
                fechaGeneracion: liq.fechaEgreso,
                horasExtras: 0,
                horasFeriado: 0,
                ajusteHorasExtras: 0,
                montoHorasExtras: 0,
                montoAjusteHorasExtras: 0,
                sueldoProporcional: 0,
                montoHorasNormales: 0,
                montoHorasFeriado: 0,
                montoAdicionales: 0,
                totalBruto: liq.totalHaberes,
                descuentos: liq.totalDescuentos,
                totalNeto: liq.totalNeto
            }
        })

        const reporte = [...reporteSueldos, ...reporteFinales].sort((a, b) => 
            new Date(b.fechaGeneracion).getTime() - new Date(a.fechaGeneracion).getTime()
        )

        return NextResponse.json(reporte)
    } catch (error) {
        console.error('Error fetching liquidaciones reporte:', error)
        return NextResponse.json({ error: 'Error al obtener reporte de liquidaciones' }, { status: 500 })
    }
}
