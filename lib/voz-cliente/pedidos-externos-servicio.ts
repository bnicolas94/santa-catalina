import { prisma } from '@/lib/prisma'
import { descargarHoja, obtenerConfiguracionSheetCaja } from '@/lib/services/google-sheets-caja.service'
import { obtenerConfiguracionPedidosOnlineExcel } from '@/lib/services/pedidos-online-excel.service'
import { consultarPedidos, datosFotografia, leerPedidos, marcarAmbiguedades, versionPedido, type FuentePedidos, type ReferenciaPedido, type validarConsultaPedidos } from './pedidos-externos'
import { VozClienteError } from './reglas'

type Lectura = ReturnType<typeof leerPedidos>
const cache = new Map<string, { vence: number; lectura: Promise<Lectura> }>()

async function fuentesConfiguradas() {
    const [caja, online] = await Promise.allSettled([obtenerConfiguracionSheetCaja(), obtenerConfiguracionPedidosOnlineExcel()])
    const local = caja.status === 'fulfilled' ? caja.value : null
    const web = online.status === 'fulfilled' ? online.value : null
    return [
        { spreadsheetId: local?.spreadsheetId ?? '', hoja: 'Pedidos_comunes', gid: local?.hojas.find(h => h.nombre === 'Pedidos_comunes')?.gid ?? '' },
        { spreadsheetId: web?.spreadsheetId ?? '', hoja: 'Pedidos_online', gid: web?.gid ?? '' },
    ]
}

async function cargar(fuente: FuentePedidos, fresca: boolean) {
    if (!fuente.spreadsheetId || !fuente.gid) throw new Error('Fuente sin configuración.')
    const clave = JSON.stringify(fuente)
    const anterior = cache.get(clave)
    if (!fresca && anterior && anterior.vence > Date.now()) return anterior.lectura
    const lectura = descargarHoja(fuente.spreadsheetId, fuente.gid).then(csv => leerPedidos(csv, fuente))
    if (fresca) return lectura
    for (const [k, entrada] of cache) if (entrada.vence <= Date.now()) cache.delete(k)
    const entrada = { vence: Date.now() + 120_000, lectura }
    cache.set(clave, entrada)
    void lectura.catch(() => { if (cache.get(clave) === entrada) cache.delete(clave) })
    return lectura
}

export function crearServicioPedidos(
    resolverFuentes = fuentesConfiguradas,
    leerFuente = cargar,
    db: Pick<typeof prisma, 'vozPedidoExterno'> = prisma,
) {
    async function leer(fresca: boolean) {
        const fuentes = await resolverFuentes()
        const resultados = await Promise.allSettled(fuentes.map(f => leerFuente(f, fresca)))
        const datos = resultados.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
        const estadoFuentes = resultados.map((r, i) => ({
            hoja: fuentes[i].hoja, disponible: r.status === 'fulfilled',
            sinIdentificador: r.status === 'fulfilled' ? r.value.sinIdentificador : null,
        }))
        if (!datos.length) throw new VozClienteError('No se pudo leer ninguna fuente de pedidos.', 503)
        return { pedidos: datos.flatMap(d => d.pedidos), fuentes: estadoFuentes, parcial: datos.length !== fuentes.length }
    }

    return {
        async consultar(filtros: ReturnType<typeof validarConsultaPedidos>) {
            const lectura = await leer(false)
            return { ...consultarPedidos(lectura.pedidos, filtros, lectura.parcial), parcial: lectura.parcial, fuentes: lectura.fuentes }
        },
        async revalidar(referencia: ReferenciaPedido, version: string) {
            const lectura = await leer(true)
            if (lectura.parcial) throw new VozClienteError('FUENTE_INDISPONIBLE', 503)
            const pedido = marcarAmbiguedades(lectura.pedidos, false).find(p =>
                p.spreadsheetId === referencia.spreadsheetId && p.hoja === referencia.hoja && p.externalId === referencia.externalId)
            if (!pedido) throw new VozClienteError('IDENTIDAD_NO_VERIFICABLE', 409)
            if (pedido.bloqueo) throw new VozClienteError(pedido.bloqueo, 409)
            if (versionPedido(pedido) !== version) throw new VozClienteError('PEDIDO_MODIFICADO', 409)
            return pedido
        },
        async fotografiar(referencia: ReferenciaPedido) {
            const where = { spreadsheetId_hoja_externalId: referencia }
            const existente = await db.vozPedidoExterno.findUnique({ where })
            if (existente) return existente
            const lectura = await leer(true)
            if (lectura.parcial) throw new VozClienteError('No se puede comprobar la identidad con una fuente indisponible.', 503)
            const pedido = marcarAmbiguedades(lectura.pedidos, false).find(p =>
                p.spreadsheetId === referencia.spreadsheetId && p.hoja === referencia.hoja && p.externalId === referencia.externalId)
            if (!pedido) throw new VozClienteError('El pedido ya no aparece en la fuente.', 404)
            if (!pedido.vinculable) throw new VozClienteError('El identificador del pedido es ambiguo.', 409)
            return db.vozPedidoExterno.upsert({ where, create: datosFotografia(pedido, new Date()), update: {} })
        },
    }
}

export const pedidosExternosVoz = crearServicioPedidos()
