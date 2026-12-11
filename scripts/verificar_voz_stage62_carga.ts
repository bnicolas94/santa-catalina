import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { cpus, totalmem, freemem, platform, release } from 'node:os'
import { prisma } from '@/lib/prisma'
import { gestionInvitaciones } from '@/lib/voz-cliente/gestion-invitaciones'
import { pngQr, svgQr } from '@/lib/voz-cliente/enlaces-qr'

async function main() {
    const url = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(url.host + url.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    console.log(JSON.stringify({ cpu: cpus()[0].model, nucleos: cpus().length, ram: totalmem(), libre: freemem(),
        sistema: [platform(), release()], node: process.version, postgres: await prisma.$queryRaw`SELECT version(), pg_database_size(current_database())::text AS bytes` }))
    const formulario = await prisma.vozFormularioVersion.findFirstOrThrow()
    const marca = 'stage62-perf'
    const inicio = new Date('2024-01-01T12:00:00Z')
    for (const [escenario, pedidos, opiniones, casos, oportunidades] of [
        ['A', 5000, 1000, 200, 100], ['B', 50000, 10000, 2000, 1000], ['C', 200000, 50000, 10000, 5000],
    ] as const) {
        await prisma.$transaction(async tx => {
            await tx.$executeRaw`INSERT INTO voz_pedidos_externos(id,spreadsheet_id,hoja,external_id,fotografiado_at)
                SELECT ${marca}||g,${marca},${marca},g::text,now() FROM generate_series(1,${pedidos}::int) g ON CONFLICT DO NOTHING`
            await tx.$executeRaw`INSERT INTO voz_invitaciones(id,pedido_externo_id,formulario_id,token_hash,vence_at,creada_por_id,created_at,respondida_at)
                SELECT ${marca}||g,${marca}||g,${formulario.id},md5(${marca}||g),${inicio}::timestamp + interval '7 days',${marca},${inicio},
                    CASE WHEN g <= ${opiniones} THEN ${inicio}::timestamp + interval '1 day' END
                FROM generate_series(1,${pedidos}::int) g ON CONFLICT (id) DO UPDATE SET respondida_at=EXCLUDED.respondida_at`
            await tx.vozOpinion.createMany({ data: Array.from({ length: opiniones }, (_, i) => ({
                id: marca + (i + 1), formularioId: formulario.id, tipo: 'VINCULADA' as const, calificacion: 5,
                pedidoExternoId: marca + (i + 1), invitacionId: marca + (i + 1), createdAt: new Date(+inicio + 86400000),
            })), skipDuplicates: true })
            await tx.vozCaso.createMany({ data: Array.from({ length: casos }, (_, i) => ({
                id: marca + (i + 1), opinionId: marca + (i + 1), prioridad: 'BAJA' as const,
            })), skipDuplicates: true })
            await tx.vozOportunidad.createMany({ data: Array.from({ length: oportunidades }, (_, i) => ({
                id: marca + (i + 1), titulo: 'Oportunidad sintética', creadaPorId: marca,
            })), skipDuplicates: true })
        }, { timeout: 240000 })
        const parametros = new URLSearchParams({ desde: '2024-01-01', hasta: '2024-01-02', fuente: marca })
        const r = await gestionInvitaciones(parametros)
        assert.equal(r.total, pedidos)
        assert.equal(r.resumen.respondidas, opiniones)
        for (const [operacion, fn] of [
            ['gestion', () => gestionInvitaciones(parametros)],
            ['opiniones-pagina', () => prisma.vozOpinion.findMany({ where: { createdAt: { gte: inicio } }, take: 25, orderBy: { createdAt: 'desc' } })],
            ['png', () => pngQr('https://example.com/opinion/e/' + marca)],
            ['svg', () => svgQr('https://example.com/opinion/e/' + marca)],
        ] as const) {
            for (const concurrencia of [1, 5, 10, 25]) {
                const muestras: number[] = []
                let errores = 0
                const cpuAntes = process.cpuUsage()
                const t = performance.now()
                for (let i = 0; i < 2; i++) await Promise.all(Array.from({ length: concurrencia }, async () => {
                    const antes = performance.now()
                    try { await fn() } catch { errores++ }
                    finally { muestras.push(performance.now() - antes) }
                }))
                muestras.sort((a, b) => a - b)
                const p = (q: number) => muestras[Math.ceil(q * muestras.length) - 1]
                console.log(JSON.stringify({ escenario, operacion, concurrencia, muestras: muestras.length, errores,
                    min: p(0.01), p50: p(0.5), p95: p(0.95), p99: p(0.99), max: muestras.at(-1),
                    rps: (muestras.length - errores) * 1000 / (performance.now() - t), rss: process.memoryUsage().rss, cpu: process.cpuUsage(cpuAntes) }))
            }
        }
        console.log(JSON.stringify({ escenario, pedidos, opiniones, casos, oportunidades }))
    }
    console.log(JSON.stringify(await prisma.$queryRaw`EXPLAIN (ANALYZE, FORMAT JSON)
        SELECT id FROM voz_opiniones WHERE created_at >= TIMESTAMP '2024-01-01' ORDER BY created_at DESC LIMIT 25`))
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
