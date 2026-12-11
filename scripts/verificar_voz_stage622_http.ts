import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { encode } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'

async function main() {
    const u = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(u.host + u.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const empleado = await prisma.empleado.create({ data: { nombre: 'Medición ficticia 622', rol: 'ADMIN' } })
    try {
        const token = await encode({ secret: 'stage622-ficticio', token: { id: empleado.id, rol: 'ADMIN' } })
        const base = 'http://127.0.0.1:3161/api/voz-cliente/invitaciones/gestion?desde=2024-01-01&hasta=2024-01-02&fuente=stage62-perf'
        async function consultar(filtro: string) {
            const r = await fetch(base + filtro, { headers: { cookie: 'next-auth.session-token=' + token } })
            const body = await r.text()
            return { status: r.status, body }
        }
        for (const [operacion, filtro] of (process.env.VOZ_CSV_SOLO === 'true' ? [] : [['bandeja','&seccion=bandeja'], ['pagina','&seccion=bandeja&pagina=2'],
            ['operativo','&seccion=bandeja&estado=VENCIDA'], ['resumen','&seccion=resumen'],
            ['sucursales','&seccion=sucursales'], ['estadisticas','&seccion=estadisticas']])) {
            const inicio = performance.now()
            const inicial = await consultar(filtro)
            assert.equal(inicial.status, 200, inicial.body)
            const dato = JSON.parse(inicial.body)
            if (filtro.includes('bandeja')) assert.deepEqual(dato.resumen, {})
            console.log(JSON.stringify({ operacion, primeraMs: performance.now()-inicio }))
            for (const concurrencia of [1,5,10,25]) {
                const tiempos: number[] = []
                const estados: Record<number, number> = {}
                const t = performance.now()
                await Promise.all(Array.from({ length: concurrencia }, async () => {
                    const inicio = performance.now()
                    const { status } = await consultar(filtro)
                    estados[status] = (estados[status] ?? 0) + 1
                    if (status === 200) tiempos.push(performance.now()-inicio)
                }))
                tiempos.sort((a,b) => a-b)
                const p = (q: number) => tiempos[Math.ceil(q*tiempos.length)-1] ?? null
                console.log(JSON.stringify({ operacion, concurrencia, muestras: concurrencia, estados,
                    errores: concurrencia-tiempos.length, p50:p(.5),p95:p(.95),p99:p(.99),rps:tiempos.length*1000/(performance.now()-t) }))
            }
        }
        const exceso = await consultar('&csv=invitaciones')
        assert.equal(exceso.status, 400)
        const marca = 'stage622-csv-' + empleado.id
        // Marca sólo filas sintéticas, y restaura el filtro aunque falle la comprobación.
        const cantidad = await prisma.$executeRaw`UPDATE voz_invitaciones SET creada_por_id=${marca}
            WHERE id IN (SELECT id FROM voz_invitaciones WHERE creada_por_id='stage62-perf' ORDER BY id LIMIT 10000)`
        try {
            assert.equal(cantidad, 10000)
            const inicio = performance.now()
            const exacto = await consultar('&csv=invitaciones&generador=' + marca)
            assert.equal(exacto.status, 200, exacto.body.slice(0, 200))
            assert.equal(exacto.body.trimEnd().split('\r\n').length, 10001)
            console.log(JSON.stringify({ exportacionExceso: exceso.status, filasCsv: 10000, ms: performance.now()-inicio,
                bytes: Buffer.byteLength(exacto.body) }))
        } finally {
            await prisma.vozInvitacion.updateMany({ where: { creadaPorId: marca }, data: { creadaPorId: 'stage62-perf' } })
        }
    } finally { await prisma.empleado.delete({ where: { id: empleado.id } }) }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
