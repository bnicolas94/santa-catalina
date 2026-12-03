import { prisma } from '@/lib/prisma'
import { obtenerProductividadLaboral } from './reportes-productividad-laboral'
import { calcularProyeccion, validarEscenario, unidadesSimulacion, type EscenarioCapacidad, type FuentesProyeccion } from '@/lib/reportes/proyeccion-capacidad'
import type { Prisma } from '@prisma/client'

export async function obtenerFuentesProyeccion(desde: string, hasta: string): Promise<FuentesProyeccion> {
    return { laboral: await obtenerProductividadLaboral({ desde, hasta }) }
}

export function requiereValidacionAdministrativa(escenario: EscenarioCapacidad) {
    return escenario.restriccionesCompartidas.some(r => r.validada) || unidadesSimulacion.some(unidad => { const c = escenario.unidades[unidad]; return c.referencia === 'manual' || c.factorHistoricoManual !== null || c.restricciones.some(r => r.validada) || Object.entries(c.factores).some(([familia, factor]) => factor.valor !== (familia === 'Premium' ? 1.5 : 1) || (factor.validado && familia === 'Premium')) })
}

export async function guardarEscenarioCapacidad(escenario: EscenarioCapacidad, autorId: string, esAdmin: boolean) {
    validarEscenario(escenario)
    if (requiereValidacionAdministrativa(escenario) && !esAdmin) throw new Error('La productividad, los factores y los límites validados requieren ADMIN.')
    const fuentes = await obtenerFuentesProyeccion(escenario.desde, escenario.hasta)
    const resultado = calcularProyeccion(escenario, fuentes)
    // Se fotografía el resultado junto con los indicadores agregados que lo originaron.
    const registro = await prisma.escenarioCapacidadProductiva.create({ data: { nombre: escenario.nombre, parametros: JSON.parse(JSON.stringify(escenario)) as Prisma.InputJsonValue,
        fuentes: JSON.parse(JSON.stringify(fuentes)) as Prisma.InputJsonValue, resultado: JSON.parse(JSON.stringify(resultado)) as Prisma.InputJsonValue, autorId } })
    return { id: registro.id, nombre: registro.nombre, parametros: registro.parametros, resultado: registro.resultado, createdAt: registro.createdAt, autorId: registro.autorId }
}

export async function listarEscenariosCapacidad(autorId: string) {
    return prisma.escenarioCapacidadProductiva.findMany({ where: { autorId }, orderBy: { createdAt: 'desc' }, take: 100,
        select: { id: true, nombre: true, parametros: true, resultado: true, createdAt: true, autorId: true } })
}

export async function eliminarEscenarioCapacidad(id: string, autorId: string) {
    const borrado = await prisma.escenarioCapacidadProductiva.deleteMany({ where: { id, autorId } })
    if (!borrado.count) throw new Error('Escenario inexistente o no autorizado.')
    return { eliminado: true }
}
