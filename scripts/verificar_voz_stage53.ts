import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { guardarEnlaceGeneral, urlEnlaceGeneral } from '@/lib/voz-cliente/enlaces-generales'
import { enviarOpinionPublica, obtenerContextoPublico } from '@/lib/voz-cliente/publico'
import { CONFIG_INICIAL } from '@/lib/voz-cliente/inicial'

async function main() {
    const url = new URL(process.env.DATABASE_URL ?? '')
    assert.equal(url.host + url.pathname, '127.0.0.1:55433/voz_stage4_baseline')
    const where = { clave: 'general' }
    const antes = await prisma.vozConfiguracion.findUniqueOrThrow({ where })
    const sede = await prisma.ubicacion.create({ data: { nombre: 'Prueba QR ' + randomUUID(), tipo: 'LOCAL' } })
    const config = { ...CONFIG_INICIAL, formularioLibreHabilitado: true, sucursalesHabilitadas: [sede.id] }
    await prisma.vozConfiguracion.update({ where, data: { valor: config } })
    let publicada: string | undefined
    try {
        const inicial = { nombre: 'Mostrador ficticio', origen: 'MOSTRADOR', ubicacionId: sede.id, activo: true }
        const enlace = await guardarEnlaceGeneral(inicial, 'prueba')
        const otro = await guardarEnlaceGeneral({ ...inicial, ubicacionId: '' }, 'prueba')
        assert.notEqual(enlace.codigo, otro.codigo)
        const acceso = { tipo: 'enlace', codigo: enlace.codigo }
        await assert.rejects(obtenerContextoPublico({ ...acceso, codigo: 'a'.repeat(64) }), { status: 404 })
        const contexto = await obtenerContextoPublico(acceso)
        assert.equal(contexto.publico.sucursal?.id, sede.id)
        const editado = await guardarEnlaceGeneral({ id: enlace.id, version: enlace.version, nombre: 'Editado', activo: true }, 'prueba')
        assert.equal(urlEnlaceGeneral(editado.codigo, 'https://example.com'), urlEnlaceGeneral(enlace.codigo, 'https://example.com'))
        await assert.rejects(guardarEnlaceGeneral({ id: enlace.id, version: editado.version, nombre: 'Editado', activo: true, origen: 'OTRO' }, 'prueba'), { status: 409 })
        const desactivado = await guardarEnlaceGeneral({ id: enlace.id, version: editado.version, nombre: 'Editado', activo: false, motivo: 'Prueba' }, 'prueba')
        const envio = () => ({ acceso, contextoFirmado: contexto.publico.contextoFirmado, claveEnvio: randomUUID().replaceAll('-', ''),
            calificacion: 5, modalidad: 'RETIRO', aspectos: {}, categorias: [], recompra: 'SI', contacto: { desea: false } })
        await assert.rejects(enviarOpinionPublica(envio()), { status: 404 })
        await guardarEnlaceGeneral({ id: enlace.id, version: desactivado.version, nombre: 'Editado', activo: true, motivo: 'Prueba' }, 'prueba')
        const maxima = await prisma.vozFormularioVersion.aggregate({ _max: { numero: true } })
        const nueva = await prisma.vozFormularioVersion.create({ data: { numero: (maxima._max.numero ?? 0) + 1, publicadaAt: new Date() } })
        publicada = nueva.id
        assert.equal((await obtenerContextoPublico(acceso)).formularioId, nueva.id)
        const primero = envio()
        await Promise.all([enviarOpinionPublica(primero), enviarOpinionPublica(primero)])
        await enviarOpinionPublica(envio())
        const opiniones = await prisma.vozOpinion.findMany({ where: { enlaceGeneralId: enlace.id } })
        assert.equal(opiniones.length, 2)
        assert.ok(opiniones.every(o => o.tipo === 'LIBRE' && o.ubicacionId === sede.id && o.formularioId === contexto.formularioId && !o.pedidoExternoId))
        const vencido = await guardarEnlaceGeneral({ ...inicial, vence: '2000-01-01' }, 'prueba')
        await assert.rejects(obtenerContextoPublico({ tipo: 'enlace', codigo: vencido.codigo }), { status: 410 })
        console.log('OK: ciclo de enlace, atribución, publicación, vencimiento y opiniones idempotentes')
    } finally {
        if (publicada) await prisma.vozFormularioVersion.delete({ where: { id: publicada } })
        await prisma.vozConfiguracion.update({ where, data: { valor: antes.valor as object } })
    }
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => prisma.$disconnect())
