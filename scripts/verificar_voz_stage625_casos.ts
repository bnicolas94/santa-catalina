import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { prisma } from '@/lib/prisma'

async function medir(jit: 'on' | 'off') {
  return prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(`SET LOCAL jit = ${jit}`)
    const antes = performance.now()
    const plan = await tx.$queryRaw<Array<{ 'QUERY PLAN': Array<{ Plan: { 'Actual Rows': number } }> }>>`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT o.id FROM voz_opiniones o
      WHERE NOT EXISTS (SELECT 1 FROM voz_casos c WHERE c.opinion_id=o.id) AND (o.riesgo_alimentario = true OR o.calificacion <= 2 OR o.recompra = 'NO'
        OR o.comentario IS NOT NULL OR EXISTS (SELECT 1 FROM voz_opinion_categorias c WHERE c.opinion_id=o.id)
        OR EXISTS (SELECT 1 FROM voz_respuestas_pregunta r JOIN voz_preguntas p ON p.id=r.pregunta_id
          WHERE r.opinion_id=o.id AND p.tipo='ASPECTO' AND r.valor IN ('1','2')))
      ORDER BY o.riesgo_alimentario DESC, o.prioridad DESC, o.created_at ASC
      LIMIT 100
    `
    return { jit, ms: performance.now() - antes, rows: plan[0]['QUERY PLAN'][0].Plan['Actual Rows'] }
  })
}

async function main() {
  const [antes] = await prisma.$queryRaw<{ jit: string }[]>`SHOW jit`
  const off = await medir('off')
  const on = await medir('on')
  const [despues] = await prisma.$queryRaw<{ jit: string }[]>`SHOW jit`
  assert.equal(antes.jit, despues.jit)
  assert.equal(off.rows, on.rows)
  console.log(JSON.stringify({ configuracionGlobal: antes.jit, off, on }))
}

main().finally(() => prisma.$disconnect())
