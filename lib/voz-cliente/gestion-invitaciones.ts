import { Prisma } from '@prisma/client'
import { obtenerConfiguracionVoz } from './configuracion'
import { prisma } from '@/lib/prisma'
import { rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'
import { fechaArgentina, VozClienteError } from './reglas'

export function periodoGestion(p: URLSearchParams) {
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
    const desde = fechaArgentina(p.get('desde') || hoy, 'Desde')
    const hasta = fechaArgentina(p.get('hasta') || hoy, 'Hasta')
    const inicio = rangoDiaArgentinaSheet(desde).gte
    const fin = rangoDiaArgentinaSheet(hasta).lt
    if (fin <= inicio || +fin - +inicio > 366 * 86400000) throw new VozClienteError('Elegí un período de hasta 366 días.')
    return { inicio, fin }
}

// Cada resumen distribuye nueve consultas; limitar el trabajo simultáneo
// mantiene capacidad del pool para el formulario y otras rutas.
function crearCola(maximo: number) {
    let activas = 0
    const pendientes: (() => void)[] = []
    return async function ejecutar<T>(fn: () => Promise<T>, signal?: AbortSignal) {
        const ocupado = () => new VozClienteError('Gestión ocupada. Volvé a intentar.', 503)
        if (signal?.aborted) throw ocupado()
        if (activas < maximo) activas++
        else {
            if (pendientes.length >= 48) throw ocupado()
            await new Promise<void>((resolve, reject) => {
                const limpiar = () => { clearTimeout(timer); signal?.removeEventListener('abort', cancelar) }
                const cancelar = () => {
                    const i = pendientes.indexOf(entrar)
                    if (i >= 0) pendientes.splice(i, 1)
                    limpiar()
                    reject(ocupado())
                }
                const entrar = () => { limpiar(); resolve() }
                const timer = setTimeout(cancelar, 8000)
                pendientes.push(entrar)
                signal?.addEventListener('abort', cancelar, { once: true })
            })
        }
        try {
            if (signal?.aborted) throw ocupado()
            return await fn()
        } finally {
            const siguiente = pendientes.shift()
            if (siguiente) siguiente()
            else activas--
        }
    }
}

const rapida = crearCola(3)
const pesada = crearCola(2)
export const seccionesGestion = ['bandeja', 'resumen', 'sucursales', 'enlaces', 'opiniones', 'estadisticas', 'sedes'] as const

export function gestionInvitaciones(p: URLSearchParams, exportar = false, signal?: AbortSignal) {
    const seccion = exportar ? (p.get('csv') === 'invitaciones' ? 'bandeja' : p.get('csv')) : p.get('seccion')
    if (seccion && !seccionesGestion.some(s => s === seccion)) throw new VozClienteError('Sección inválida.')
    const cola = !exportar && (seccion === 'bandeja' || seccion === 'sedes') ? rapida : pesada
    return cola(() => consultarGestion(p, exportar, seccion), signal)
}

async function consultarGestion(p: URLSearchParams, exportar: boolean, seccion: string | null) {
    const incluye = (...nombres: string[]) => !seccion || nombres.includes(seccion)
    const { inicio, fin } = periodoGestion(p)
    const ahora = new Date()
    const proximo = new Date(+ahora + 3 * 86400000)
    const pagina = Math.max(1, Math.min(10000, Math.trunc(Number(p.get('pagina')) || 1)))
    const limite = exportar ? 10001 : 25
    const condicionEstado = Prisma.raw("CASE WHEN revocada_at IS NOT NULL THEN 'REVOCADA' WHEN respondida_at IS NOT NULL THEN 'RESPONDIDA' WHEN vence_at <= ")
    const estado = Prisma.sql`${condicionEstado}${ahora} THEN 'VENCIDA' WHEN enviada_at IS NOT NULL THEN 'ENVIADA' ELSE 'GENERADA' END`
    const filtros = [Prisma.sql`i.created_at >= ${inicio} AND i.created_at < ${fin}`]
    for (const [nombre, columna] of Object.entries({ sede: 'e.ubicacion_id', fuente: 'e.hoja', canal: 'e.canal', modalidad: 'e.modalidad',
    })) {
        const valor = p.get(nombre)?.trim()
        if (valor) filtros.push(nombre === 'sede' && valor === '-' ? Prisma.sql`e.ubicacion_id IS NULL` : Prisma.sql`${Prisma.raw(columna)} = ${valor.slice(0, 200)}`)
    }
    const filtrosCohorte = [...filtros]
    if (p.get('referencia')) filtros.push(Prisma.sql`e.external_id = ${p.get('referencia')?.trim()}`)
    if (p.get('generador')) filtros.push(Prisma.sql`i.creada_por_id = ${p.get('generador')?.trim()}`)
    if (p.get('estado')) filtros.push(Prisma.sql`(${estado}) = ${p.get('estado')}`)
    if (p.get('enviada') === 'si') filtros.push(Prisma.sql`i.enviada_at IS NOT NULL`)
    if (p.get('enviada') === 'no') filtros.push(Prisma.sql`i.enviada_at IS NULL`)
    if (p.get('vence') === 'pronto') filtros.push(Prisma.sql`i.vence_at > ${ahora} AND i.vence_at <= ${proximo} AND i.revocada_at IS NULL AND i.respondida_at IS NULL`)
    if (p.get('vence') === 'vencida') filtros.push(Prisma.sql`(${estado}) = 'VENCIDA'`)
    const sede = p.get('sede')
    const sedeOpinion = !sede ? Prisma.empty : sede === '-' ? Prisma.sql`AND o.ubicacion_id IS NULL` : Prisma.sql`AND o.ubicacion_id = ${sede}`
    const sedeSinOpiniones = !sede ? Prisma.empty : sede === '-' ? Prisma.sql`AND e.ubicacion_id IS NULL` : Prisma.sql`AND e.ubicacion_id = ${sede}`
    const origen = Prisma.sql`FROM voz_invitaciones i JOIN voz_pedidos_externos e ON e.id=i.pedido_externo_id
        LEFT JOIN ubicaciones u ON u.id=e.ubicacion_id WHERE ${Prisma.join(filtros, ' AND ')}`
    const listar = () => prisma.$queryRaw<Record<string, unknown>[]>`SELECT i.id, e.hoja AS fuente, e.external_id AS referencia, u.nombre AS sucursal,
            e.canal, e.modalidad, i.created_at AS generada, i.enviada_at AS enviada, i.respondida_at AS respondida,
            i.vence_at AS vence, i.creada_por_id AS generador, ${estado} AS estado,
            EXISTS (SELECT 1 FROM voz_auditoria a WHERE a.entidad='INVITACION' AND a.entidad_id=i.id AND a.accion='REEMITIR') AS reemitida
            ${origen} ORDER BY i.created_at DESC, i.id LIMIT ${limite} OFFSET ${exportar ? 0 : (pagina - 1) * limite}`
    if (exportar && p.get('csv') === 'invitaciones') {
        return { filas: await listar(), pagina, limite, total: 0, resumen: {} as Record<string, number | null>, comparacion: [],
            actividad: [], enlaces: [], agrupadas: [], sedes: [],
            totalEnlaces: 0, totalOpinionesEnlaces: 0, totalAgrupadas: 0, totalOpiniones: 0 }
    }
    const [filas, conteo, resumen, actividad, enlaces, agrupadas, sedes, opinionesSede, config] = await Promise.all([
        incluye('bandeja') ? listar() : [],
        incluye('bandeja') ? prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${origen}` : [],
        incluye('resumen', 'sucursales') ? prisma.$queryRaw<({ sedeId: string | null; general: boolean } & Record<string, number | null>)[]>`WITH cohorte AS (
            SELECT i.*, e.ubicacion_id, ${estado} AS estado, a.entidad_id IS NOT NULL AS reemitida
            FROM voz_invitaciones i JOIN voz_pedidos_externos e ON e.id=i.pedido_externo_id
            LEFT JOIN (SELECT DISTINCT entidad_id FROM voz_auditoria WHERE entidad='INVITACION' AND accion='REEMITIR') a ON a.entidad_id=i.id
            WHERE ${Prisma.join(filtrosCohorte, ' AND ')}
        ) SELECT ${seccion === 'resumen' ? Prisma.sql`NULL::text AS "sedeId", true AS general` : Prisma.sql`ubicacion_id AS "sedeId", grouping(ubicacion_id)=1 AS general`},
            count(*)::int AS generadas, count(DISTINCT pedido_externo_id)::int AS pedidos,
            count(enviada_at)::int AS enviadas, count(respondida_at)::int AS respondidas,
            count(*) FILTER (WHERE enviada_at IS NOT NULL AND respondida_at IS NOT NULL)::int AS "respondidasConEnvio",
            count(*) FILTER (WHERE estado IN ('GENERADA','ENVIADA'))::int AS vigentes,
            count(*) FILTER (WHERE estado='GENERADA')::int AS pendientes,
            count(*) FILTER (WHERE estado='ENVIADA')::int AS "enviadasVigentes",
            count(*) FILTER (WHERE estado='VENCIDA')::int AS vencidas,
            count(*) FILTER (WHERE estado='REVOCADA')::int AS revocadas,
            count(*) FILTER (WHERE reemitida)::int AS reemitidas,
            count(*) FILTER (WHERE respondida_at >= created_at)::int AS "muestraGeneracion",
            count(*) FILTER (WHERE enviada_at >= created_at AND respondida_at >= enviada_at)::int AS "muestraEnvio",
            count(*) FILTER (WHERE respondida_at < created_at OR (respondida_at IS NOT NULL AND enviada_at IS NOT NULL
                AND (enviada_at < created_at OR enviada_at > respondida_at)))::int AS inconsistentes,
            avg(extract(epoch FROM respondida_at-created_at)) FILTER (WHERE respondida_at >= created_at)::float8 AS "promedioGeneracion",
            percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM respondida_at-created_at)) FILTER (WHERE respondida_at >= created_at) AS "medianaGeneracion",
            avg(extract(epoch FROM respondida_at-enviada_at)) FILTER (WHERE enviada_at >= created_at AND respondida_at >= enviada_at)::float8 AS "promedioEnvio",
            percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM respondida_at-enviada_at)) FILTER (WHERE enviada_at >= created_at AND respondida_at >= enviada_at) AS "medianaEnvio"
            FROM cohorte GROUP BY ${seccion === 'resumen' ? Prisma.sql`GROUPING SETS (())` : Prisma.sql`GROUPING SETS ((), (ubicacion_id))`}` : [],
        incluye('resumen') ? prisma.$queryRaw<Record<string, number>[]>`SELECT count(*) FILTER (WHERE created_at >= ${inicio} AND created_at < ${fin})::int AS generadas,
            count(*) FILTER (WHERE enviada_at >= ${inicio} AND enviada_at < ${fin})::int AS enviadas,
            count(*) FILTER (WHERE respondida_at >= ${inicio} AND respondida_at < ${fin})::int AS respondidas FROM voz_invitaciones` : [],
        incluye('enlaces', 'estadisticas') ? prisma.$queryRaw<Record<string, unknown>[]>`SELECT e.id, e.nombre, e.origen, e.campana, e.activo,
            u.nombre AS "sucursalPredeterminada", os.nombre AS "sucursalOpinion", count(o.id)>0 AS participacion,
            count(*) OVER ()::int AS "totalGrupos", sum(count(o.id)) OVER ()::int AS "totalOpiniones",
            count(o.id)::int AS opiniones FROM voz_enlaces_generales e LEFT JOIN ubicaciones u ON u.id=e.ubicacion_id
            LEFT JOIN voz_opiniones o ON o.enlace_general_id=e.id AND o.created_at >= ${inicio} AND o.created_at < ${fin} ${sedeOpinion}
            LEFT JOIN ubicaciones os ON os.id=o.ubicacion_id WHERE o.id IS NOT NULL OR (true ${sedeSinOpiniones})
            GROUP BY e.id,u.nombre,os.id,os.nombre ORDER BY opiniones DESC,e.id,os.id LIMIT ${exportar ? 10001 : 100}` : [],
        incluye('opiniones', 'estadisticas') ? prisma.$queryRaw<Record<string, unknown>[]>`SELECT (o.created_at - interval '3 hours')::date::text AS dia,
            coalesce(u.nombre,'Sin sucursal identificada') AS sucursal,
            CASE WHEN o.tipo='VINCULADA' THEN 'PEDIDO' WHEN e.ubicacion_id IS NOT NULL THEN 'ENLACE_PREDETERMINADA'
                 WHEN o.ubicacion_id IS NOT NULL THEN 'CLIENTE' ELSE 'SIN_SUCURSAL' END AS atribucion,
            coalesce(e.origen, CASE WHEN o.tipo='VINCULADA' THEN 'INVITACION' ELSE 'LIBRE_SIN_ENLACE' END) AS origen,
            e.campana, e.activo, count(*)::int AS opiniones, count(*) OVER ()::int AS "totalGrupos",
            sum(count(*)) OVER ()::int AS "totalOpiniones"
            FROM voz_opiniones o LEFT JOIN voz_enlaces_generales e ON e.id=o.enlace_general_id
            LEFT JOIN ubicaciones u ON u.id=o.ubicacion_id WHERE o.created_at >= ${inicio} AND o.created_at < ${fin}
            ${sedeOpinion} GROUP BY 1,2,3,4,5,6 ORDER BY 1,2,3,4,5,6 LIMIT ${exportar ? 10001 : 100}` : [],
        incluye('sucursales', 'sedes') ? prisma.ubicacion.findMany({ select: { id: true, nombre: true, tipo: true, activo: true }, orderBy: { nombre: 'asc' } }) : [],
        incluye('sucursales') ? prisma.$queryRaw<{ sedeId: string | null; total: number }[]>`SELECT o.ubicacion_id AS "sedeId", count(*)::int AS total
            FROM voz_opiniones o WHERE o.enlace_general_id IS NOT NULL AND o.created_at >= ${inicio} AND o.created_at < ${fin}
            ${sedeOpinion} GROUP BY o.ubicacion_id` : [],
        incluye('sucursales') ? obtenerConfiguracionVoz() : null,
    ])
    function metricas({ sedeId, general, ...m }: typeof resumen[number]) {
        return { sedeId, general, valores: { ...m, tasaGeneradas: porcentaje(m.respondidas, m.generadas),
            tasaEnviadas: porcentaje(m.respondidasConEnvio, m.enviadas) } as Record<string, number | null> }
    }
    const general = resumen.find(x => x.general)
    const r: Record<string, number | null> = general ? metricas(general).valores : {}
    const actividadSede = new Map(resumen.filter(x => !x.general).map(x => [x.sedeId, metricas(x).valores]))
    const opiniones = new Map(opinionesSede.map(x => [x.sedeId, x.total]))
    const habilitadas = new Set((config?.valor.sucursalesHabilitadas ?? []) as string[])
    const locales = sedes.filter(s => s.tipo === 'LOCAL' && s.activo)
    const ids = new Set([...locales.filter(x => habilitadas.has(x.id)).map(x => x.id), ...actividadSede.keys(), ...opiniones.keys(), null])
    const vacio = Object.fromEntries(Object.keys(r).map(k => [k, /^(tasa|promedio|mediana)/.test(k) ? null : 0]))
    const comparacion = [...ids].filter(id => !sede || id === (sede === '-' ? null : sede)).map(id => ({
        sucursal: id === null ? 'Sin sucursal identificada' : sedes.find(s => s.id === id)?.nombre ?? id,
        ...(actividadSede.get(id) ?? vacio), opinionesEnlace: opiniones.get(id) ?? 0,
    }))
    return { filas, pagina, limite, total: conteo[0]?.total ?? 0, resumen: r, comparacion,
        actividad, enlaces, agrupadas, sedes: locales, actualizadoAt: new Date().toISOString(),
        totalEnlaces: Number(enlaces[0]?.totalGrupos ?? 0), totalOpinionesEnlaces: Number(enlaces[0]?.totalOpiniones ?? 0),
        totalAgrupadas: Number(agrupadas[0]?.totalGrupos ?? 0), totalOpiniones: Number(agrupadas[0]?.totalOpiniones ?? 0) }
}

export function porcentaje(n: number | null, d: number | null) {
    return d ? 100 * (n ?? 0) / d : null
}
