import assert from 'node:assert/strict'
import { prisma } from '@/lib/prisma'
import { inicializarVozCliente, FORMULARIO_INICIAL_ID } from '@/lib/voz-cliente/inicial'
import { crearCaso, cambiarCaso, registrarCompensacion } from '@/lib/voz-cliente/panel-casos'
import { obtenerEstadisticas } from '@/lib/voz-cliente/panel-estadisticas'
import { leerFiltrosVoz, whereVoz } from '@/lib/voz-cliente/panel-filtros'

const url = new URL(process.env.DATABASE_URL ?? '')
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/voz_cliente_test') throw new Error('Este test sólo puede usar voz_cliente_test en localhost.')

async function main() {
    await inicializarVozCliente(prisma)
    const sede = await prisma.ubicacion.create({ data: { nombre: 'Gutiérrez prueba local', tipo: 'LOCAL' } })
    const actor = await prisma.empleado.create({ data: { nombre: 'Responsable', apellido: 'Prueba local', rol: 'ADMIN', activo: true } })
    const pregunta = await prisma.vozPregunta.findUniqueOrThrow({ where: { formularioId_codigo: { formularioId: FORMULARIO_INICIAL_ID, codigo: 'sabor' } } })
    const categoria = await prisma.vozCategoria.findUniqueOrThrow({ where: { formularioId_codigo: { formularioId: FORMULARIO_INICIAL_ID, codigo: 'demora_entrega' } } })
    const base = { formularioId: FORMULARIO_INICIAL_ID, ubicacionId: sede.id, modalidad: 'DELIVERY' }
    const mala = await prisma.vozOpinion.create({ data: { ...base, tipo: 'LIBRE', calificacion: 1, prioridad: 'ALTA', comentario: 'Llegó tarde', recompra: 'NO',
        respuestas: { create: { preguntaId: pregunta.id, valor: 1 } }, categorias: { create: { categoriaId: categoria.id } } } })
    await prisma.vozOpinion.create({ data: { ...base, tipo: 'LIBRE', calificacion: 5, prioridad: 'BAJA', recompra: 'SI',
        respuestas: { create: { preguntaId: pregunta.id, valor: 'NO_APLICA' } } } })
    const anonima = await prisma.vozOpinion.create({ data: { formularioId: FORMULARIO_INICIAL_ID, tipo: 'LIBRE', calificacion: 3, prioridad: 'MEDIA', recompra: 'TAL_VEZ' } })
    const f = leerFiltrosVoz(new URLSearchParams('periodo=personalizado&desde=2026-12-01&hasta=2026-12-31'))
    const estad = await obtenerEstadisticas(f, 'dia')
    assert.equal(estad.kpis.total, 3)
    assert.equal(estad.kpis.promedio, 3)
    assert.equal(estad.aspectos.find(a => a.codigo === 'sabor')?.n, 1)
    assert.equal(estad.sucursales.find(s => s.nombre === 'Sucursal no identificada')?.total, 1)
    assert.equal(await prisma.vozOpinion.count({ where: whereVoz(f) }), 3)
    assert.equal((await prisma.vozOpinion.findMany({ where: whereVoz(f), take: 1 })).length, 1)
    assert.equal((await prisma.vozOpinion.findMany({ where: whereVoz({ ...f, sucursal: 'sin_identificar' }) })).length, 1)

    const creaciones = await Promise.allSettled([crearCaso(mala.id, actor.id), crearCaso(mala.id, actor.id)])
    assert.equal(creaciones.filter(x => x.status === 'fulfilled').length, 1)
    const casoId = (creaciones.find(x => x.status === 'fulfilled') as PromiseFulfilledResult<{ id: string }>).value.id
    assert.equal(await prisma.vozCaso.count({ where: { opinionId: mala.id } }), 1)
    const primero = await cambiarCaso(casoId, { version: 1, estado: 'EN_GESTION', prioridad: 'CRITICA', justificacion: 'Riesgo operativo', responsableId: actor.id,
        inconveniente: 'Demora informada', errorConfirmado: true }, actor.id)
    assert.equal(primero.version, 2)
    const simultaneos = await Promise.allSettled([
        cambiarCaso(casoId, { version: 2, observacionInterna: 'Primera edición' }, actor.id),
        cambiarCaso(casoId, { version: 2, observacionInterna: 'Segunda edición' }, actor.id),
    ])
    assert.equal(simultaneos.filter(x => x.status === 'fulfilled').length, 1)
    assert.equal((await prisma.vozCaso.findUniqueOrThrow({ where: { id: casoId } })).version, 3)
    await assert.rejects(() => cambiarCaso(casoId, { version: 3, contacto: true }, actor.id), /autorizó contacto/)
    const compensacion = await registrarCompensacion(casoId, { version: 3, tipo: 'REINTEGRO', estado: 'OFRECIDA', importe: '1000.50', descripcion: 'Oferta sólo informativa' }, actor.id)
    assert.equal(compensacion.tipo, 'REINTEGRO')
    assert.equal((await prisma.vozCaso.findUniqueOrThrow({ where: { id: casoId } })).version, 4)
    const resuelto = await cambiarCaso(casoId, { version: 4, estado: 'RESUELTA', solucion: 'Se explicó la demora y se ofreció reposición.' }, actor.id)
    assert.equal(resuelto.estado, 'RESUELTA')
    assert.ok(resuelto.resueltaAt)
    assert.equal(await prisma.vozEventoCaso.count({ where: { casoId } }), 5)
    assert.equal((await prisma.vozOpinion.findUniqueOrThrow({ where: { id: mala.id } })).comentario, 'Llegó tarde')
    assert.equal((await prisma.vozOpinion.findUniqueOrThrow({ where: { id: anonima.id } })).contactoTelefono, null)
    console.log('Integración local Voz del cliente: migración, filtros completos, anonimato, caso único, estados, concurrencia, compensación y auditoría correctos.')
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
