import assert from 'node:assert/strict'
import { prisma } from '@/lib/prisma'

async function main() {
    const u = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(u.host + u.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const datos = await prisma.$queryRaw<Record<string, number>[]>`
        WITH RECURSIVE cadenas AS (
            SELECT id, principal_id, ARRAY[id] AS ruta, false AS ciclo
            FROM voz_oportunidades WHERE principal_id IS NOT NULL
            UNION ALL
            SELECT o.id, o.principal_id, c.ruta || o.id, o.id = ANY(c.ruta)
            FROM cadenas c JOIN voz_oportunidades o ON o.id = c.principal_id
            WHERE NOT c.ciclo
        )
        SELECT
        (SELECT count(*)::int FROM (SELECT pedido_externo_id FROM voz_opiniones WHERE pedido_externo_id IS NOT NULL GROUP BY 1 HAVING count(*)>1) d) AS opiniones_duplicadas,
        (SELECT count(*)::int FROM (SELECT pedido_externo_id FROM voz_invitaciones WHERE revocada_at IS NULL AND respondida_at IS NULL AND vence_at > now() GROUP BY 1 HAVING count(*)>1) d) AS invitaciones_activas_duplicadas,
        (SELECT count(*)::int FROM voz_opiniones o LEFT JOIN voz_pedidos_externos p ON p.id=o.pedido_externo_id WHERE o.pedido_externo_id IS NOT NULL AND p.id IS NULL) AS pedidos_huerfanos,
        (SELECT count(*)::int FROM voz_casos c LEFT JOIN voz_opiniones o ON o.id=c.opinion_id WHERE o.id IS NULL) AS casos_huerfanos,
        (SELECT count(*)::int FROM voz_opiniones o JOIN voz_invitaciones i ON i.id=o.invitacion_id WHERE o.pedido_externo_id IS DISTINCT FROM i.pedido_externo_id OR o.formulario_id IS DISTINCT FROM i.formulario_id) AS vinculos_inconsistentes,
        (SELECT count(*)::int FROM voz_invitaciones WHERE respondida_at < created_at OR (revocada_at IS NOT NULL AND respondida_at IS NOT NULL)) AS estados_inconsistentes,
        (SELECT count(*)::int FROM cadenas WHERE ciclo) AS ciclos_consolidacion,
        (SELECT count(*)::int FROM voz_invitaciones i LEFT JOIN voz_opiniones o ON o.invitacion_id=i.id WHERE (i.respondida_at IS NULL) <> (o.id IS NULL)) AS consumo_inconsistente,
        (SELECT count(*)::int FROM voz_invitaciones i LEFT JOIN voz_opiniones o ON o.invitacion_id=i.id
            WHERE i.creada_por_id LIKE 'stage623-%' AND (i.respondida_at IS NULL) <> (o.id IS NULL)) AS consumo_http_inconsistente,
        (SELECT count(*)::int FROM voz_eventos_oportunidad e LEFT JOIN voz_oportunidades o ON e.oportunidad_id=o.id WHERE o.id IS NULL) AS eventos_oportunidad_huerfanos
    `
    console.log(JSON.stringify(datos))
    if (datos[0].consumo_inconsistente > 0) {
        const origen = await prisma.$queryRaw`
            SELECT CASE i.creada_por_id
                WHEN 'stage54' THEN 'fixture_estadisticas_5_4'
                WHEN 'stage62-perf' THEN 'fixture_rendimiento'
                ELSE 'otro'
            END AS origen, i.respondida_at IS NOT NULL AS respondida,
                count(*)::int AS total
            FROM voz_invitaciones i LEFT JOIN voz_opiniones o ON o.invitacion_id = i.id
            WHERE (i.respondida_at IS NULL) <> (o.id IS NULL)
            GROUP BY 1, 2
        `
        console.log(JSON.stringify({ discordancias: origen }))
    }
    for (const [nombre, total] of Object.entries(datos[0])) assert.equal(total, 0, nombre)
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
