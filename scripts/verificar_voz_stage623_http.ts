import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { setTimeout as pausa } from 'node:timers/promises'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL } from '@/lib/voz-cliente/inicial'

async function main() {
    const u = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(u.host + u.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const base = 'http://127.0.0.1:3163/api/voz-cliente'
    const secret = process.env.NEXTAUTH_SECRET!
    const marca = 'stage623-' + randomUUID()
    const where = { clave: 'general' }
    const config = await prisma.vozConfiguracion.findUniqueOrThrow({ where })
    const form = await prisma.vozFormularioVersion.findFirstOrThrow({ where: { publicadaAt: { not: null } }, orderBy: { numero: 'desc' } })
    const muestras = new Map<string, { tiempos: number[]; estados: Record<number, number>; primero: number; ultimo: number }>()
    const empleados: string[] = []
    let ips = 0
    let fase = 'operativa'

    async function llamada(operacion: string, ruta: string, init?: RequestInit) {
        const antes = performance.now()
        const key = fase + '/' + operacion
        const grupo = muestras.get(key) ?? { tiempos: [], estados: {}, primero: antes, ultimo: antes }
        muestras.set(key, grupo)
        try {
            const r = await fetch(base + ruta, { ...init, signal: AbortSignal.timeout(45000) })
            const texto = await r.text()
            grupo.estados[r.status] = (grupo.estados[r.status] ?? 0) + 1
            if (r.ok) grupo.tiempos.push(performance.now() - antes)
            return { status: r.status, texto }
        } catch {
            grupo.estados[0] = (grupo.estados[0] ?? 0) + 1
            return { status: 0, texto: '' }
        } finally { grupo.ultimo = performance.now() }
    }

    async function opinion(token?: string, indice?: number) {
        const acceso = token ? { tipo: 'invitacion', token } : { tipo: 'libre' }
        const headers = { 'Content-Type': 'application/json', 'X-Real-IP': '198.18.0.' + (++ips) }
        const contexto = await llamada('apertura', '/publico/contexto', { method: 'POST', headers, body: JSON.stringify(acceso) })
        if (contexto.status !== 200) return
        const { contextoFirmado } = JSON.parse(contexto.texto)
        const resultado = await llamada(token ? 'respuestaVinculada' : 'respuestaLibre', '/publico/enviar', {
            method: 'POST', headers, body: JSON.stringify({ acceso, contextoFirmado,
                claveEnvio: randomUUID().replaceAll('-', ''), calificacion: 5, modalidad: 'DELIVERY',
                aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false }, comentario: marca }),
        })
        if (token && resultado.status !== 200) {
            const id = marca + '-' + indice
            const invitacion = await prisma.vozInvitacion.findFirst({ where: { pedidoExternoId: id },
                select: { respondidaAt: true, revocadaAt: true, venceAt: true, opinion: { select: { id: true } } } })
            let motivo: unknown = null
            try { motivo = JSON.parse(resultado.texto) } catch {}
            console.log(JSON.stringify({ falloVinculado: indice, http: resultado.status, motivo,
                respondida: !!invitacion?.respondidaAt, revocada: !!invitacion?.revocadaAt,
                vencida: !!invitacion && invitacion.venceAt <= new Date(), persistida: !!invitacion?.opinion }))
        }
    }

    try {
        await prisma.vozConfiguracion.update({ where, data: { valor: { ...CONFIG_INICIAL, ...(config.valor as object),
            formularioLibreHabilitado: true, formularioVinculadoHabilitado: true } } })
        const tokens = Array.from({ length: 110 }, () => randomBytes(32).toString('hex'))
        await prisma.vozPedidoExterno.createMany({ data: tokens.map((_, i) => ({
            id: marca + '-' + i, externalId: String(i), hoja: marca, spreadsheetId: marca, modalidad: 'DELIVERY',
        })) })
        await prisma.vozInvitacion.createMany({ data: tokens.map((token, i) => ({ pedidoExternoId: marca + '-' + i,
            formularioId: form.id, tokenHash: createHash('sha256').update(token).digest('hex'),
            creadaPorId: marca, venceAt: new Date(Date.now() + 3600000) })) })
        const cookies = await Promise.all(Array.from({ length: 6 }, async () => {
            const e = await prisma.empleado.create({ data: { rol: 'ADMIN', nombre: marca } })
            empleados.push(e.id)
            return '__Secure-next-auth.session-token=' + await encode({ secret, token: { id: e.id, rol: 'ADMIN' } })
        }))
        const rutas = [
            ['bandeja', '/invitaciones/gestion?seccion=bandeja'], ['pagina', '/invitaciones/gestion?seccion=bandeja&pagina=2'],
            ['opiniones', '/opiniones'], ['panel', '/resumen'], ['casos', '/casos'], ['oportunidades', '/oportunidades'],
            ['resumen', '/invitaciones/gestion?seccion=resumen'], ['sucursales', '/invitaciones/gestion?seccion=sucursales'],
            ['exportacion', '/invitaciones/gestion?csv=invitaciones'],
        ]
        await Promise.all([
            (async () => {
                await pausa(1500)
                await llamada('detector', '/recurrencias', { method: 'POST',
                    headers: { cookie: cookies[0], 'Content-Type': 'application/json' }, body: '{}' })
            })(),
            ...cookies.map(async (cookie, i) => {
                for (let n = 0; n < 150; n++) {
                    const [op, ruta] = rutas[(n + i) % rutas.length]
                    await llamada(op, ruta, { headers: { cookie } })
                    await pausa(120 + i * 25)
                }
            }),
            ...Array.from({ length: 10 }, async (_, i) => {
                for (let n = 0; n < 20; n++) {
                    await opinion(n % 2 ? tokens[i * 10 + Math.floor(n / 2)] : undefined, i * 10 + Math.floor(n / 2))
                    await pausa(350 + i * 30)
                }
            }),
        ])
        fase = 'estres'
        const ruta = '/invitaciones/gestion?seccion=resumen&desde=2024-01-01&hasta=2024-01-02&fuente=stage62-perf'
        const carga = Promise.all(Array.from({ length: 25 }, () => llamada('resumen', ruta, { headers: { cookie: cookies[0] } })))
        await pausa(250)
        await Promise.all([carga, ...tokens.slice(100).map((token, i) => opinion(token, 100 + i))])
        fase = 'recuperacion'
        assert.equal((await llamada('resumen', ruta, { headers: { cookie: cookies[0] } })).status, 200)
        await opinion()
        const guardadas = await prisma.vozOpinion.groupBy({ by: ['tipo'], where: { comentario: marca }, _count: true })
        console.log(JSON.stringify({ guardadas }))
        const invitaciones = await prisma.vozInvitacion.findMany({
            where: { creadaPorId: marca }, select: { respondidaAt: true, opinion: { select: { id: true } } },
        })
        const consumidas = invitaciones.filter(i => i.respondidaAt && i.opinion)
        console.log(JSON.stringify({ invitaciones: invitaciones.length, consumidas: consumidas.length }))
        assert.equal(invitaciones.length, tokens.length)
        assert.equal(consumidas.length, tokens.length)
        assert.equal(new Set(consumidas.map(i => i.opinion?.id)).size, tokens.length)
    } finally {
        await prisma.vozConfiguracion.update({ where, data: { valor: config.valor as object } })
        await prisma.empleado.deleteMany({ where: { id: { in: empleados } } })
        for (const [operacion, r] of muestras) {
            const t = r.tiempos.sort((a,b) => a-b)
            const p = (q: number) => t[Math.ceil(q*t.length)-1] ?? null
            console.log(JSON.stringify({ operacion, estados: r.estados, exitos: t.length, p50:p(.5),p95:p(.95),p99:p(.99),
                rps: t.length*1000/(r.ultimo-r.primero) }))
        }
    }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
