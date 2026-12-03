import { prisma } from '@/lib/prisma'
import { createHash, randomUUID } from 'node:crypto'
import { rangoDiasRRHH, sumarDiasRRHH, instanteRRHH, validarFechaCivilRRHH, fechaClaveRRHH } from '@/lib/rrhh/fechas'
import { cargarPlanHorarios } from './horarios-empleado.service'
import { obtenerCapacidadProductiva } from './reportes-capacidad-productiva'
import { calcularProductividadLaboral, sedesProductivas, validarAsignacionesProductivas, type AsignacionProductiva, type DestinoProductivo, type SedeProductiva } from '@/lib/reportes/productividad-laboral'
import { validarFiltrosCapacidad, type FiltrosCapacidad } from '@/lib/reportes/capacidad-productiva'
import type { Prisma } from '@prisma/client'

export async function obtenerProductividadLaboral(filtros: FiltrosCapacidad, incluirDetalle = false) {
    validarFiltrosCapacidad(filtros)
    if (filtros.unidad || filtros.familia || filtros.origen) throw new Error('Quitá los filtros por unidad, familia y origen: las horas corresponden a la fábrica completa.')
    const rango = rangoDiasRRHH(filtros.desde, filtros.hasta)
    const [capacidad, empleados, asignaciones, fichadas, inasistencias, fabricas, validaciones, actividad] = await Promise.all([
        obtenerCapacidadProductiva(filtros),
        prisma.empleado.findMany({ select: { id: true, nombre: true, apellido: true, rol: true, activo: true, fechaIngreso: true, ubicacionId: true } }),
        prisma.asignacionEquipoProductivo.findMany(),
        prisma.fichadaEmpleado.findMany({ where: { fechaHora: { gte: instanteRRHH(sumarDiasRRHH(filtros.desde, -1)), lt: instanteRRHH(sumarDiasRRHH(filtros.hasta, 2)) } }, select: { empleadoId: true, fechaHora: true, tipo: true, origen: true }, orderBy: { fechaHora: 'asc' } }),
        prisma.inasistencia.findMany({ where: { fecha: rango }, select: { empleadoId: true, fecha: true, tipo: true, motivo: true, observaciones: true } }),
        prisma.ubicacion.findMany({ where: { tipo: 'FABRICA' }, select: { id: true, nombre: true } }),
        leerValidacionesDotacion(),
        prisma.fichadaEmpleado.groupBy({ by: ['empleadoId'], where: { tipo: 'entrada', fechaHora: rangoDiasRRHH('2026-09-01', '2026-11-30') }, _min: { fechaHora: true }, _max: { fechaHora: true } }),
    ])
    const idsFabrica = mapaFabrica(fabricas)
    const plan = await cargarPlanHorarios(empleados.map(e => e.id), filtros.desde, filtros.hasta)
    const empleadosSede = empleados.map(e => ({ ...e, sedeLegajo: e.ubicacionId ? idsFabrica.get(e.ubicacionId) ?? null : null }))
    const dotacionValidada = Object.fromEntries(sedesProductivas.map(sede => [sede, validaciones.some(v => v.sede === sede && v.desde <= filtros.desde && v.hasta >= filtros.hasta && v.firma === firmaDotacion(sede, v.desde, v.hasta, empleadosSede, asignaciones))])) as Record<SedeProductiva, boolean>
    const actividadHistorica = actividad.flatMap(a => a._min.fechaHora && a._max.fechaHora ? [{ empleadoId: a.empleadoId, primera: fechaClaveRRHH(a._min.fechaHora), ultima: fechaClaveRRHH(a._max.fechaHora) }] : [])
    return calcularProductividadLaboral({ capacidad, empleados: incluirDetalle ? empleadosSede : empleadosSede.map(e => ({ ...e, nombre: '', apellido: null })), asignaciones: asignaciones as AsignacionProductiva[], fichadas, inasistencias, plan, incluirDetalle, dotacionValidada, actividadHistorica })
}

const CLAVE_VALIDACION = 'CAP002_DOTACION_VALIDADA'
type ValidacionDotacion = { id: string; sede: SedeProductiva; desde: string; hasta: string; observaciones: string; autorId: string; createdAt: string; firma: string }
type EmpleadoFirma = { id: string; rol: string; activo: boolean; ubicacionId: string | null; fechaIngreso: Date | null; sedeLegajo: SedeProductiva | null }
type AsignacionFirma = { id: string; empleadoId: string; unidad: string; desde: Date; hasta: Date | null; porcentaje: number }
function mapaFabrica(fabricas: Array<{ id: string; nombre: string }>) {
    return new Map(fabricas.map(f => [f.id, f.nombre.toLocaleLowerCase('es-AR') === 'villa elisa' ? 'villa_elisa' as const : f.nombre.toLocaleLowerCase('es-AR') === 'central' ? 'gutierrez' as const : null]))
}
export function firmaDotacion(sede: SedeProductiva, desde: string, hasta: string, empleados: EmpleadoFirma[], asignaciones: AsignacionFirma[]) {
    const sedeLegajo = new Map(empleados.map(e => [e.id, e.sedeLegajo]))
    const manuales = asignaciones.filter(a => (a.unidad === sede || sedeLegajo.get(a.empleadoId) === sede) && a.desde.toISOString().slice(0, 10) <= hasta && (!a.hasta || a.hasta.toISOString().slice(0, 10) >= desde))
    const ids = new Set(manuales.map(a => a.empleadoId))
    const legajo = empleados.filter(e => (e.rol === 'PRODUCCION' && e.sedeLegajo === sede) || ids.has(e.id))
        .map(e => [e.id, e.rol, e.activo, e.ubicacionId, e.fechaIngreso?.toISOString().slice(0, 10)]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    const excepciones = manuales.map(a => [a.id, a.empleadoId, a.unidad, a.desde.toISOString(), a.hasta?.toISOString(), a.porcentaje]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    return createHash('sha256').update(JSON.stringify({ sede, desde, hasta, legajo, excepciones })).digest('hex')
}
function parsearValidaciones(valor: string | null | undefined): ValidacionDotacion[] {
    if (!valor) return []
    try { const datos: unknown = JSON.parse(valor); return Array.isArray(datos) ? datos.filter((d): d is ValidacionDotacion => !!d && typeof d === 'object' && 'sede' in d && 'desde' in d && 'hasta' in d && 'id' in d) : [] }
    catch { return [] }
}
async function leerValidacionesDotacion(db: typeof prisma = prisma): Promise<ValidacionDotacion[]> {
    const valor = await db.configuracionGlobal.findUnique({ where: { clave: CLAVE_VALIDACION }, select: { valor: true } })
    return parsearValidaciones(valor?.valor)
}

export async function cambiarValidacionDotacion(data: { id?: string; sede?: SedeProductiva; desde?: string; hasta?: string; observaciones?: string }, autorId: string, borrar = false) {
    if (!borrar) {
        if (!data.sede || !sedesProductivas.includes(data.sede)) throw new Error('Seleccioná una fábrica.')
        const desde = validarFechaCivilRRHH(data.desde ?? '')
        const hasta = validarFechaCivilRRHH(data.hasta ?? '')
        if (hasta < desde || Date.parse(hasta) - Date.parse(desde) > 366 * 86_400_000) throw new Error('Período inválido.')
        if (!data.observaciones?.trim()) throw new Error('Indicá el respaldo de la dotación validada.')
    }
    return prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('cap002:dotacion'))::text AS lock_result`
        const actual = await tx.configuracionGlobal.findUnique({ where: { clave: CLAVE_VALIDACION }, select: { valor: true } })
        const lista = parsearValidaciones(actual?.valor)
        const anterior = borrar ? lista.find(v => v.id === data.id) : null
        if (borrar && !anterior) throw new Error('Validación inexistente.')
        const [empleados, fabricas, asignaciones] = await Promise.all([
            tx.empleado.findMany({ select: { id: true, rol: true, activo: true, ubicacionId: true, fechaIngreso: true } }),
            tx.ubicacion.findMany({ where: { tipo: 'FABRICA' }, select: { id: true, nombre: true } }),
            tx.asignacionEquipoProductivo.findMany(),
        ])
        const mapa = mapaFabrica(fabricas)
        const empleadosSede = empleados.map(e => ({ ...e, sedeLegajo: e.ubicacionId ? mapa.get(e.ubicacionId) ?? null : null }))
        const posterior: ValidacionDotacion | null = borrar ? null : { id: randomUUID(), sede: data.sede!, desde: data.desde!, hasta: data.hasta!, observaciones: data.observaciones!.trim(), autorId, createdAt: new Date().toISOString(), firma: firmaDotacion(data.sede!, data.desde!, data.hasta!, empleadosSede, asignaciones) }
        const nueva = borrar ? lista.filter(v => v.id !== data.id) : [...lista, posterior!]
        await tx.configuracionGlobal.upsert({ where: { clave: CLAVE_VALIDACION }, create: { clave: CLAVE_VALIDACION, valor: JSON.stringify(nueva) }, update: { valor: JSON.stringify(nueva) } })
        await tx.auditoriaEquipoProductivo.create({ data: { asignacionId: `dotacion:${(anterior ?? posterior)!.id}`, accion: borrar ? 'revocar_dotacion' : 'validar_dotacion', anterior: anterior ? JSON.parse(JSON.stringify(anterior)) as Prisma.InputJsonValue : undefined, posterior: posterior ? JSON.parse(JSON.stringify(posterior)) as Prisma.InputJsonValue : undefined, autorId } })
        return { validaciones: nueva }
    }, { timeout: 30_000 })
}

type SolicitudAsignacion = { id?: string; empleadoId: string; unidad: DestinoProductivo; desde: string; hasta?: string | null; porcentaje: number; retrospectiva: boolean; observaciones?: string | null }
export async function listarConfiguracionProductiva() {
    const [empleados, asignaciones, auditoria, validaciones, fabricas] = await Promise.all([
        prisma.empleado.findMany({ select: { id: true, nombre: true, apellido: true, rol: true, activo: true, fechaIngreso: true, ubicacionId: true, ubicacion: { select: { nombre: true, tipo: true } } }, orderBy: { nombre: 'asc' } }),
        prisma.asignacionEquipoProductivo.findMany({ orderBy: [{ desde: 'desc' }, { empleadoId: 'asc' }] }),
        prisma.auditoriaEquipoProductivo.findMany({ orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, asignacionId: true, accion: true, anterior: true, posterior: true, createdAt: true, autor: { select: { nombre: true, apellido: true } } } }),
        leerValidacionesDotacion(),
        prisma.ubicacion.findMany({ where: { tipo: 'FABRICA' }, select: { id: true, nombre: true } }),
    ])
    const mapa = mapaFabrica(fabricas)
    const empleadosSede = empleados.map(e => ({ ...e, sedeLegajo: e.ubicacionId ? mapa.get(e.ubicacionId) ?? null : null }))
    return { empleados, asignaciones, auditoria, validaciones: validaciones.map(v => ({ ...v, vigente: v.firma === firmaDotacion(v.sede, v.desde, v.hasta, empleadosSede, asignaciones) })), unidades: sedesProductivas }
}

export async function guardarAsignacionProductiva(data: SolicitudAsignacion, autorId: string, borrar = false) {
    if (!data.empleadoId || ![...sedesProductivas, 'sin_capacidad'].includes(data.unidad)) throw new Error('Seleccioná un empleado y una sede productiva.')
    const desde = validarFechaCivilRRHH(data.desde)
    const hasta = data.hasta ? validarFechaCivilRRHH(data.hasta) : null
    if (hasta && hasta < desde) throw new Error('Hasta debe ser posterior o igual a Desde.')
    if (!Number.isInteger(data.porcentaje) || data.porcentaje < 1 || data.porcentaje > 100) throw new Error('El porcentaje debe estar entre 1 y 100.')
    if (data.observaciones && data.observaciones.length > 500) throw new Error('Las observaciones no pueden superar 500 caracteres.')
    if (!borrar && desde < fechaClaveRRHH(new Date()) && !data.retrospectiva) throw new Error('Una asignación histórica debe marcarse como retrospectiva confirmada.')
    if (!borrar && data.retrospectiva && !data.observaciones?.trim()) throw new Error('Indicá el respaldo de la asignación retrospectiva.')
    return prisma.$transaction(async tx => {
        const lock = `equipo-productivo:${data.empleadoId}`
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lock}))::text AS lock_result`
        const empleado = await tx.empleado.findUnique({ where: { id: data.empleadoId }, select: { id: true, rol: true, fechaIngreso: true } })
        if (!empleado) throw new Error('Empleado inexistente.')
        if (empleado.rol === 'ADMIN_OPS' && !borrar) throw new Error('ADMIN_OPS queda excluido del cálculo productivo.')
        if (empleado.fechaIngreso && desde < empleado.fechaIngreso.toISOString().slice(0, 10)) throw new Error('La asignación no puede comenzar antes del ingreso del empleado.')
        const anterior = data.id ? await tx.asignacionEquipoProductivo.findUnique({ where: { id: data.id } }) : null
        if (data.id && (!anterior || anterior.empleadoId !== data.empleadoId)) throw new Error('Asignación inexistente o perteneciente a otro empleado.')
        const propuestas = await tx.asignacionEquipoProductivo.findMany({ where: { empleadoId: data.empleadoId, id: { not: data.id ?? '' } } })
        if (!borrar) validarAsignacionesProductivas([...propuestas as AsignacionProductiva[], { id: data.id ?? '', empleadoId: data.empleadoId, unidad: data.unidad, desde: instanteRRHH(desde), hasta: hasta ? instanteRRHH(hasta) : null, porcentaje: data.porcentaje, retrospectiva: data.retrospectiva }])
        const posterior = borrar ? (anterior ? await tx.asignacionEquipoProductivo.delete({ where: { id: anterior.id } }) : null)
            : anterior ? await tx.asignacionEquipoProductivo.update({ where: { id: anterior.id }, data: { unidad: data.unidad, desde: instanteRRHH(desde), hasta: hasta ? instanteRRHH(hasta) : null, porcentaje: data.porcentaje, retrospectiva: data.retrospectiva, observaciones: data.observaciones ?? null } })
                : await tx.asignacionEquipoProductivo.create({ data: { empleadoId: data.empleadoId, unidad: data.unidad, desde: instanteRRHH(desde), hasta: hasta ? instanteRRHH(hasta) : null, porcentaje: data.porcentaje, retrospectiva: data.retrospectiva, observaciones: data.observaciones ?? null } })
        if (!posterior) throw new Error('Asignación inexistente.')
        await tx.auditoriaEquipoProductivo.create({ data: { asignacionId: posterior.id, accion: borrar ? 'eliminar' : anterior ? 'editar' : 'crear', anterior: anterior ? JSON.parse(JSON.stringify(anterior)) as Prisma.InputJsonValue : undefined, posterior: borrar ? undefined : JSON.parse(JSON.stringify(posterior)) as Prisma.InputJsonValue, autorId } })
        return posterior
    }, { timeout: 30_000 })
}
