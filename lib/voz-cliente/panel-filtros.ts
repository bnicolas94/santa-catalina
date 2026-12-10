import { Prisma } from '@prisma/client'
import { diaArgentinaSheet, rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'
import { VozClienteError } from './reglas'

export type FiltrosVoz = ReturnType<typeof leerFiltrosVoz>
const presets = ['hoy', 'ayer', 'semana', 'semana_anterior', 'mes', 'mes_anterior', '7d', '30d', 'personalizado'] as const
const dia = (fecha: Date) => fecha.toISOString().slice(0, 10)
const sumar = (fecha: string, cantidad: number) => dia(new Date(Date.parse(`${fecha}T12:00:00Z`) + cantidad * 86400000))

export function rangoVoz(preset: string, desde: string, hasta: string, ahora = new Date()) {
    if (!presets.includes(preset as typeof presets[number])) throw new VozClienteError('Período inválido.')
    const hoy = diaArgentinaSheet(ahora)!
    let inicio = desde, fin = hasta
    const lunes = (fecha: string) => sumar(fecha, -(new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7)
    if (preset === 'hoy') inicio = fin = hoy
    if (preset === 'ayer') inicio = fin = sumar(hoy, -1)
    if (preset === 'semana') { inicio = lunes(hoy); fin = sumar(inicio, 6) }
    if (preset === 'semana_anterior') { inicio = sumar(lunes(hoy), -7); fin = sumar(inicio, 6) }
    if (preset === 'mes') { inicio = `${hoy.slice(0, 7)}-01`; fin = sumar(`${sumar(inicio, 32).slice(0, 7)}-01`, -1) }
    if (preset === 'mes_anterior') { fin = sumar(`${hoy.slice(0, 7)}-01`, -1); inicio = `${fin.slice(0, 7)}-01` }
    if (preset === '7d' || preset === '30d') { inicio = sumar(hoy, preset === '7d' ? -6 : -29); fin = hoy }
    try { rangoDiaArgentinaSheet(inicio); rangoDiaArgentinaSheet(fin) } catch { throw new VozClienteError('Seleccioná fechas válidas.') }
    const dias = Math.round((Date.parse(`${fin}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86400000) + 1
    if (dias < 1 || dias > 366) throw new VozClienteError('El período debe abarcar entre 1 y 366 días.')
    if (inicio > hoy) throw new VozClienteError('El período no puede comenzar en el futuro.')
    const diasComparados = Math.min(dias, Math.round((Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86400000) + 1)
    const anteriorDesde = preset === 'semana' || preset === 'semana_anterior' ? sumar(inicio, -7)
        : preset === 'mes' || preset === 'mes_anterior' ? `${sumar(`${inicio.slice(0, 7)}-01`, -1).slice(0, 7)}-01`
            : sumar(inicio, -dias)
    const finAnteriorCalendario = preset === 'mes' || preset === 'mes_anterior'
        ? sumar(`${sumar(anteriorDesde, 32).slice(0, 7)}-01`, -1) : null
    const anteriorHasta = finAnteriorCalendario && sumar(anteriorDesde, diasComparados - 1) > finAnteriorCalendario
        ? finAnteriorCalendario : sumar(anteriorDesde, diasComparados - 1)
    const diasPrevios = Math.round((Date.parse(`${anteriorHasta}T12:00:00Z`) - Date.parse(`${anteriorDesde}T12:00:00Z`)) / 86400000) + 1
    return { desde: inicio, hasta: fin, anteriorDesde, anteriorHasta,
        dias, diasComparados, diasPrevios, comparacionEquivalente: diasPrevios === diasComparados, parcial: fin >= hoy }
}

function opcion(params: URLSearchParams, clave: string, max = 150) {
    const valor = (params.get(clave) ?? '').trim()
    if (valor.length > max) throw new VozClienteError(`${clave}: valor demasiado largo.`)
    return valor
}

export function leerFiltrosVoz(params: URLSearchParams, ahora = new Date()) {
    const periodo = rangoVoz(opcion(params, 'periodo') || '30d', opcion(params, 'desde'), opcion(params, 'hasta'), ahora)
    const calificacion = opcion(params, 'calificacion')
    if (calificacion && !['1', '2', '3', '4', '5'].includes(calificacion)) throw new VozClienteError('Calificación inválida.')
    const tipo = opcion(params, 'tipo')
    if (tipo && !['LIBRE', 'VINCULADA'].includes(tipo)) throw new VozClienteError('Tipo de reseña inválido.')
    const estado = opcion(params, 'estado')
    if (estado && !['SIN_CASO', 'NUEVA', 'REVISADA', 'PENDIENTE_CONTACTO', 'EN_GESTION', 'RESUELTA', 'CERRADA_SIN_INTERVENCION'].includes(estado)) throw new VozClienteError('Estado inválido.')
    const prioridad = opcion(params, 'prioridad')
    if (prioridad && !['BAJA', 'MEDIA', 'ALTA', 'CRITICA'].includes(prioridad)) throw new VozClienteError('Prioridad inválida.')
    return { ...periodo, sucursal: opcion(params, 'sucursal'), canal: opcion(params, 'canal', 80), modalidad: opcion(params, 'modalidad', 80),
        calificacion, categoria: opcion(params, 'categoria'), tipo, estado, responsable: opcion(params, 'responsable'),
        prioridad, q: opcion(params, 'q', 200) }
}

export function whereVoz(f: FiltrosVoz, anterior = false, incluirBusquedaPersonal = false): Prisma.VozOpinionWhereInput {
    const desde = anterior ? f.anteriorDesde : f.desde, hasta = anterior ? f.anteriorHasta : f.hasta
    const w: Prisma.VozOpinionWhereInput = { createdAt: { gte: rangoDiaArgentinaSheet(desde).gte, lt: rangoDiaArgentinaSheet(hasta).lt } }
    if (f.sucursal) w.ubicacionId = f.sucursal === 'sin_identificar' ? null : f.sucursal
    if (f.canal) w.pedidoExterno = { canal: f.canal }
    if (f.modalidad) w.modalidad = f.modalidad
    if (f.calificacion) w.calificacion = Number(f.calificacion)
    if (f.categoria) w.categorias = { some: { categoria: { OR: [{ codigo: f.categoria }, { padre: { is: { codigo: f.categoria } } }] } } }
    if (f.tipo) w.tipo = f.tipo as Prisma.EnumVozTipoOpinionFilter['equals']
    if (f.prioridad) w.prioridad = f.prioridad as Prisma.EnumVozPrioridadFilter['equals']
    if (f.estado) w.caso = f.estado === 'SIN_CASO' ? { is: null } : { is: { estado: f.estado as Prisma.EnumVozEstadoCasoFilter['equals'] } }
    if (f.responsable) {
        if (f.estado === 'SIN_CASO') w.AND = [{ caso: { is: null } }, { caso: { is: { responsableId: f.responsable } } }]
        else w.caso = { is: { ...(f.estado ? { estado: f.estado as Prisma.EnumVozEstadoCasoFilter['equals'] } : {}), responsableId: f.responsable === 'sin_asignar' ? null : f.responsable } }
    }
    if (f.q) w.OR = [
        ...(incluirBusquedaPersonal ? [
            { deseaContacto: true, contactoNombre: { contains: f.q, mode: 'insensitive' as const } },
            { deseaContacto: true, usarContactoPedido: true, pedidoExterno: { is: { nombreCliente: { contains: f.q, mode: 'insensitive' as const } } } },
        ] : []),
        { pedidoExterno: { is: { externalId: { contains: f.q, mode: 'insensitive' } } } },
        { comentario: { contains: f.q, mode: 'insensitive' } },
        { categorias: { some: { categoria: { nombre: { contains: f.q, mode: 'insensitive' } } } } },
    ]
    return w
}
