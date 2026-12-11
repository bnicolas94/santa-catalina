import assert from 'node:assert/strict'
import { prisma } from '@/lib/prisma'

async function main() {
    const u = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(u.host + u.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const datos = await prisma.$queryRaw`
        SELECT
        (SELECT count(*)::int FROM (SELECT pedido_externo_id FROM voz_opiniones WHERE pedido_externo_id IS NOT NULL GROUP BY 1 HAVING count(*)>1) d) AS opiniones_duplicadas,
        (SELECT count(*)::int FROM (SELECT pedido_externo_id FROM voz_invitaciones WHERE revocada_at IS NULL AND respondida_at IS NULL AND vence_at > now() GROUP BY 1 HAVING count(*)>1) d) AS invitaciones_activas_duplicadas,
        (SELECT count(*)::int FROM voz_opiniones o LEFT JOIN voz_pedidos_externos p ON p.id=o.pedido_externo_id WHERE o.pedido_externo_id IS NOT NULL AND p.id IS NULL) AS pedidos_huerfanos,
        (SELECT count(*)::int FROM voz_casos c LEFT JOIN voz_opiniones o ON o.id=c.opinion_id WHERE o.id IS NULL) AS casos_huerfanos,
        (SELECT count(*)::int FROM voz_opiniones o JOIN voz_invitaciones i ON i.id=o.invitacion_id WHERE o.pedido_externo_id IS DISTINCT FROM i.pedido_externo_id OR o.formulario_id IS DISTINCT FROM i.formulario_id) AS vinculos_inconsistentes,
        (SELECT count(*)::int FROM voz_invitaciones WHERE respondida_at < created_at OR (revocada_at IS NOT NULL AND respondida_at IS NOT NULL)) AS estados_inconsistentes
    `
    console.log(JSON.stringify(datos))
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
