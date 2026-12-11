import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { prisma } from '@/lib/prisma'
import { gestionInvitaciones } from '@/lib/voz-cliente/gestion-invitaciones'

async function main() {
    const url = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(url.host + url.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const fase = process.env.ETAPA621_FASE
    assert.ok(fase === 'base' || fase === 'optimizada')
    console.log(JSON.stringify({ fase, pool: url.searchParams.get('connection_limit'), entorno: await prisma.$queryRaw`
        SELECT name, setting, unit FROM pg_settings WHERE name IN
        ('shared_buffers','work_mem','max_connections','max_parallel_workers_per_gather','max_parallel_workers')
    ` }))
    const p = new URLSearchParams({ desde: '2024-01-01', hasta: '2024-01-02', fuente: 'stage62-perf' })
    const t = performance.now()
    const inicial = await gestionInvitaciones(p)
    assert.equal(inicial.total, 200000)
    console.log(JSON.stringify({ fase, friaMs: performance.now()-t, total: inicial.total, resumen: inicial.resumen }))
    for (const concurrencia of [1, 5, 10, 25]) {
        const ok: number[] = []
        let errores = 0
        const inicio = performance.now()
        for (let i = 0; i < 100; i += concurrencia) {
            await Promise.all(Array.from({ length: Math.min(concurrencia, 100-i) }, async () => {
                const inicio = performance.now()
                try {
                    const r = await gestionInvitaciones(p)
                    assert.equal(r.total, inicial.total)
                    assert.deepEqual(r.resumen, inicial.resumen)
                    ok.push(performance.now()-inicio)
                } catch { errores++ }
            }))
        }
        ok.sort((a,b) => a-b)
        const q = (n: number) => ok[Math.ceil(n*ok.length)-1] ?? null
        console.log(JSON.stringify({ fase, concurrencia, intentos: 100, exitos: ok.length, errores,
            p50: q(.5), p95: q(.95), p99: q(.99), rps: ok.length*1000/(performance.now()-inicio) }))
    }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
