import { Prisma } from '@prisma/client'
import { ESTADOS_OPORTUNIDAD, PRIORIDADES, VozClienteError } from './reglas'
import { diaArgentinaSheet, rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'
export function filtrosOportunidad(p: URLSearchParams) {
    const estado = p.get('estado') ?? '', prioridad = p.get('prioridad') ?? '', origen = p.get('origen') ?? ''
    if (estado && !ESTADOS_OPORTUNIDAD.includes(estado as typeof ESTADOS_OPORTUNIDAD[number])) throw new VozClienteError('Estado inválido.')
    if (prioridad && !PRIORIDADES.includes(prioridad as typeof PRIORIDADES[number])) throw new VozClienteError('Prioridad inválida.')
    if (origen && !['MANUAL', 'AUTOMATICA'].includes(origen)) throw new VozClienteError('Origen inválido.')
    const pagina = Number(p.get('pagina') ?? 1), tamano = Number(p.get('tamano') ?? 25)
    if (!Number.isSafeInteger(pagina) || pagina < 1 || !Number.isSafeInteger(tamano) || tamano < 1 || tamano > 100) throw new VozClienteError('Paginación inválida.')
    const orden = p.get('orden') ?? 'fecha'
    if (!['fecha', 'prioridad', 'incidencias', 'limite'].includes(orden)) throw new VozClienteError('Orden inválido.')
    const where: Prisma.VozOportunidadWhereInput = { principalId: null }
    if (estado) where.estado = estado as typeof ESTADOS_OPORTUNIDAD[number]
    if (prioridad) where.prioridad = prioridad as typeof PRIORIDADES[number]
    if (origen) where.origen = origen
    if (p.get('sucursal')) where.ubicacionId = p.get('sucursal') === 'sin_identificar' ? null : p.get('sucursal')!
    if (p.get('categoria')) where.categoriaId = p.get('categoria')!
    if (p.get('responsable')) where.responsableId = p.get('responsable') === 'sin_asignar' ? null : p.get('responsable')!
    if (p.get('vencimiento') === 'vencidas') where.fechaLimite = { lt: diaArgentinaSheet(new Date())! }
    if (p.get('riesgo') === 'pendientes') { where.riesgoAlimentario = true; where.estado = { not: 'CERRADA' } }
    const desde = p.get('desde'), hasta = p.get('hasta')
    if (desde || hasta) { if (!desde || !hasta || desde > hasta) throw new VozClienteError('Período inválido.'); where.createdAt = { gte: rangoDiaArgentinaSheet(desde).gte, lt: rangoDiaArgentinaSheet(hasta).lt } }
    const q = (p.get('q') ?? '').trim()
    if (q.length > 200) throw new VozClienteError('Búsqueda demasiado larga.')
    if (q) where.OR = [{ id: { contains: q, mode: 'insensitive' } }, { titulo: { contains: q, mode: 'insensitive' } }, { descripcion: { contains: q, mode: 'insensitive' } }]
    return { where, pagina, tamano, orden }
}
