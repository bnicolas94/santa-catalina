import assert from 'node:assert/strict'
import { prisma } from '@/lib/prisma'

const url = new URL(process.env.DATABASE_URL ?? '')
assert.ok(['127.0.0.1', 'localhost', 'host.docker.internal'].includes(url.hostname), 'Sólo base local')
assert.equal(url.port, '55433')
assert.ok(['/voz_stage4_baseline', '/voz_stage625_clean', '/voz_stage63_local', '/voz_stage642_restore', '/voz_stage6423_linux'].includes(url.pathname), 'Base no autorizada')

async function main() {
  const [resultado] = await prisma.$queryRaw<Record<string, number>[]>`
    WITH RECURSIVE cadenas AS (
      SELECT id, principal_id, ARRAY[id] AS ruta, false AS ciclo
      FROM voz_oportunidades WHERE principal_id IS NOT NULL
      UNION ALL
      SELECT o.id, o.principal_id, c.ruta || o.id, o.id = ANY(c.ruta)
      FROM cadenas c JOIN voz_oportunidades o ON o.id = c.principal_id
      WHERE NOT c.ciclo
    )
    SELECT
      (SELECT count(*)::int FROM (SELECT pedido_externo_id FROM voz_opiniones WHERE pedido_externo_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) x) AS opiniones_duplicadas,
      (SELECT count(*)::int FROM (SELECT pedido_externo_id FROM voz_invitaciones WHERE revocada_at IS NULL AND respondida_at IS NULL AND vence_at > now() GROUP BY 1 HAVING count(*) > 1) x) AS invitaciones_activas_duplicadas,
      (SELECT count(*)::int FROM voz_opiniones o LEFT JOIN voz_pedidos_externos p ON p.id = o.pedido_externo_id WHERE o.pedido_externo_id IS NOT NULL AND p.id IS NULL) AS pedidos_huerfanos,
      (SELECT count(*)::int FROM voz_casos c LEFT JOIN voz_opiniones o ON o.id = c.opinion_id WHERE o.id IS NULL) AS casos_huerfanos,
      (SELECT count(*)::int FROM voz_opiniones o JOIN voz_invitaciones i ON i.id = o.invitacion_id WHERE o.pedido_externo_id IS DISTINCT FROM i.pedido_externo_id OR o.formulario_id IS DISTINCT FROM i.formulario_id) AS vinculos_inconsistentes,
      (SELECT count(*)::int FROM voz_invitaciones WHERE respondida_at < created_at OR (revocada_at IS NOT NULL AND respondida_at IS NOT NULL)) AS estados_inconsistentes,
      (SELECT count(*)::int FROM cadenas WHERE ciclo) AS ciclos_consolidacion,
      (SELECT count(*)::int FROM voz_invitaciones i LEFT JOIN voz_opiniones o ON o.invitacion_id = i.id WHERE (i.respondida_at IS NULL) <> (o.id IS NULL)) AS consumo_inconsistente,
      (SELECT count(*)::int FROM voz_eventos_oportunidad e LEFT JOIN voz_oportunidades o ON e.oportunidad_id = o.id WHERE o.id IS NULL) AS eventos_oportunidad_huerfanos
  `
  console.log(JSON.stringify(resultado))
  for (const [clave, valor] of Object.entries(resultado)) assert.equal(valor, 0, clave)
}

main().finally(() => prisma.$disconnect())
