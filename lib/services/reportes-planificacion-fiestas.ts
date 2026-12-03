import { prisma } from '@/lib/prisma'
import { simularPlanificacionFiestas, type ConfiguracionFiestas } from '@/lib/reportes/planificacion-fiestas'
import type { EscenarioCapacidad, FuentesProyeccion } from '@/lib/reportes/proyeccion-capacidad'
import { Prisma } from '@prisma/client'

async function escenarioPropio(id: string, autorId: string) {
    const guardado = await prisma.escenarioCapacidadProductiva.findFirst({ where: { id, autorId }, select: { id: true, nombre: true, parametros: true, fuentes: true, createdAt: true } })
    if (!guardado) throw new Error('Escenario CAP-003 inexistente o no autorizado.')
    return guardado
}

function configuracionExploratoria(configuracion: ConfiguracionFiestas) {
    // Hasta incorporar valores medidos y conciliación, el cliente no puede
    // declarar aprobados estos controles por cuenta propia.
    return { ...configuracion, reservasActualizadas: false, refrigeracionValidada: false, preparacionValidada: false, horariosValidados: false }
}

export async function simularFiestasGuardadas(id: string, autorId: string, configuracion: ConfiguracionFiestas) {
    const guardado = await escenarioPropio(id, autorId)
    const exploratoria = configuracionExploratoria(configuracion)
    const resultado = simularPlanificacionFiestas(exploratoria, guardado.parametros as EscenarioCapacidad, guardado.fuentes as FuentesProyeccion)
    return { escenario: { id: guardado.id, nombre: guardado.nombre, createdAt: guardado.createdAt }, configuracion: exploratoria, resultado }
}

export async function guardarPlanificacionFiestas(escenarioId: string, autorId: string, configuracion: ConfiguracionFiestas, campania: string, motivo: string) {
    if (!campania.trim() || campania.trim().length > 100 || motivo.length > 500) throw new Error('Nombre de campaña o motivo fuera de rango.')
    const guardado = await escenarioPropio(escenarioId, autorId)
    const exploratoria = configuracionExploratoria(configuracion)
    const resultado = simularPlanificacionFiestas(exploratoria, guardado.parametros as EscenarioCapacidad, guardado.fuentes as FuentesProyeccion)
    const json = (valor: unknown) => JSON.parse(JSON.stringify(valor)) as Prisma.InputJsonValue
    for (let intento = 0; intento < 3; intento++) {
        try {
            return await prisma.$transaction(async tx => {
                const anterior = await tx.planificacionFiestas.findFirst({ where: { autorId, campania: campania.trim() }, orderBy: { version: 'desc' }, select: { version: true } })
                if (anterior && !motivo.trim()) throw new Error('Indicá el motivo de la nueva versión.')
                return tx.planificacionFiestas.create({ data: { campania: campania.trim(), version: (anterior?.version ?? 0) + 1, estado: 'SIMULADO', escenarioId,
                    escenarioSnapshot: json(guardado.parametros), fuentesSnapshot: json(guardado.fuentes), configuracion: json(exploratoria), resultado: json(resultado), motivo: motivo.trim() || null, autorId },
                    select: { id: true, campania: true, version: true, estado: true, escenarioId: true, configuracion: true, resultado: true, motivo: true, createdAt: true } })
            }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code) && intento < 2) continue; throw error }
    }
    throw new Error('No se pudo guardar una versión sin conflicto.')
}

export async function listarPlanificacionesFiestas(autorId: string) {
    return prisma.planificacionFiestas.findMany({ where: { autorId }, orderBy: { createdAt: 'desc' }, take: 100,
        select: { id: true, campania: true, version: true, estado: true, escenarioId: true, motivo: true, createdAt: true } })
}

export async function obtenerPlanificacionFiestas(id: string, autorId: string) {
    const plan = await prisma.planificacionFiestas.findFirst({ where: { id, autorId }, select: { id: true, campania: true, version: true, estado: true, escenarioId: true, configuracion: true, resultado: true, motivo: true, createdAt: true } })
    if (!plan) throw new Error('Plan inexistente o no autorizado.')
    return plan
}
