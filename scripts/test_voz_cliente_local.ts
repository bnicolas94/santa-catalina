import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { prisma } from '../lib/prisma'
import { hashToken } from '../lib/voz-cliente/reglas'
import { publicarFormulario } from '../lib/voz-cliente/formularios'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl || !['127.0.0.1', 'localhost'].includes(new URL(databaseUrl).hostname) || new URL(databaseUrl).pathname !== '/voz_cliente_test') {
    throw new Error('La prueba sólo puede usar la base local voz_cliente_test.')
}
const baseUrl = 'http://127.0.0.1:3000'
const clave = () => randomBytes(16).toString('hex')
const ip = () => `2001:db8::${randomBytes(8).toString('hex')}`
const opinion = (acceso: object, extra: Record<string, unknown> = {}) => ({
    acceso, claveEnvio: clave(), calificacion: 5, ubicacionId: null, modalidad: 'RETIRO', aspectos: {},
    categorias: [], detalle: '', comentario: '', recompra: 'SI', contacto: { desea: false }, ...extra,
})
const contextos = new Map<string, string>()
async function contexto(acceso: object, origen = ip()) {
    const r = await fetch(`${baseUrl}/api/voz-cliente/publico/contexto`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': origen }, body: JSON.stringify(acceso), cache: 'no-store' })
    const body = await r.json()
    if (r.ok) contextos.set(JSON.stringify(acceso), body.contextoFirmado)
    return { status: r.status, body }
}
async function post(body: unknown, origen = ip()) {
    const payload = body && typeof body === 'object' && 'acceso' in body ? { ...body, contextoFirmado: contextos.get(JSON.stringify(body.acceso)) } : body
    const r = await fetch(`${baseUrl}/api/voz-cliente/publico/enviar`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': origen }, body: JSON.stringify(payload) })
    return { status: r.status, body: await r.json() }
}
async function invitacion(opciones: { vence?: Date; revocada?: Date } = {}) {
    const formulario = await prisma.vozFormularioVersion.findFirstOrThrow({ where: { publicadaAt: { not: null } }, orderBy: { numero: 'desc' } })
    const pedido = await prisma.vozPedidoExterno.create({ data: { spreadsheetId: 'sheet-local-de-prueba', hoja: 'Pedidos_online',
        externalId: `LOCAL-TEST-${clave()}`, estadoFuente: 'Entregado', modalidad: 'Delivery', canal: 'Online',
        fechaCompra: '2026-12-08', nombreCliente: 'Cliente de prueba', telefonoCliente: '+54 11 0000 0000' } })
    const token = randomBytes(32).toString('hex')
    const creada = await prisma.vozInvitacion.create({ data: { pedidoExternoId: pedido.id, formularioId: formulario.id,
        tokenHash: hashToken(token), venceAt: opciones.vence ?? new Date(Date.now() + 86_400_000),
        revocadaAt: opciones.revocada ?? null, creadaPorId: 'PRUEBA_LOCAL' } })
    return { token, invitacionId: creada.id, pedidoId: pedido.id, formularioId: formulario.id }
}
function ok(nombre: string) { console.log(`OK ${nombre}`) }

async function main() {
    const libre = await contexto({ tipo: 'libre' })
    assert.equal(libre.status, 200)
    assert.equal(libre.body.preguntas.length, 15)
    ok('formulario libre sin sesión')

    const una = opinion({ tipo: 'libre' }, { calificacion: 1 })
    assert.equal((await post(una)).status, 200)
    assert.equal((await post(una)).body.yaEnviada, true)
    ok('una estrella e idempotencia de reintento')

    const cinco = opinion({ tipo: 'libre' }, { calificacion: 5, aspectos: { calidad: 'NO_APLICA' },
        categorias: ['sabor_producto', 'demora_retiro'], detalle: 'Sabor mejorable' })
    const cincoRespuesta = await post(cinco)
    assert.equal(cincoRespuesta.status, 200)
    assert.equal(cincoRespuesta.body.positiva, true)
    const cincoHash = createHash('sha256').update(cinco.claveEnvio).digest('hex')
    const guardada = await prisma.vozOpinion.findUniqueOrThrow({ where: { envioClaveHash: cincoHash }, include: { respuestas: true, categorias: true } })
    assert.equal(guardada.formularioId, (await prisma.vozFormularioVersion.findFirstOrThrow({ orderBy: { numero: 'desc' } })).id)
    assert.equal(guardada.respuestas.find(r => r.preguntaId === libre.body.preguntas.find((p: { codigo: string }) => p.codigo === 'calidad').id)?.valor, 'NO_APLICA')
    assert.equal(guardada.categorias.length, 2)
    ok('cinco estrellas, inconvenientes, selección múltiple, No aplica y versión guardada')

    const contacto = opinion({ tipo: 'libre' }, { contacto: { desea: true, nombre: 'Ana Prueba', telefono: '+54 11 1234-5678' } })
    assert.equal((await post(contacto)).status, 200)
    const contactoHash = createHash('sha256').update(contacto.claveEnvio).digest('hex')
    const contactoGuardado = await prisma.vozOpinion.findUniqueOrThrow({ where: { envioClaveHash: contactoHash } })
    assert.equal(contactoGuardado.contactoNombre, 'Ana Prueba')
    assert.equal(contactoGuardado.deseaContacto, true)
    ok('contacto libre consentido')

    const riesgo = opinion({ tipo: 'libre' }, { categorias: ['inocuidad'], calificacion: 5 })
    assert.equal((await post(riesgo)).status, 200)
    const riesgoHash = createHash('sha256').update(riesgo.claveEnvio).digest('hex')
    const riesgoGuardado = await prisma.vozOpinion.findUniqueOrThrow({ where: { envioClaveHash: riesgoHash } })
    assert.equal(riesgoGuardado.prioridad, 'CRITICA')
    assert.equal(riesgoGuardado.riesgoAlimentario, true)
    ok('posible riesgo alimentario con prioridad crítica')

    const vinculada = await invitacion()
    const contextoVinculado = await contexto({ tipo: 'invitacion', token: vinculada.token })
    assert.equal(contextoVinculado.status, 200)
    assert.equal(contextoVinculado.body.modalidad, 'DELIVERY')
    assert.equal(contextoVinculado.body.tieneContactoPedido, true)
    assert.equal(JSON.stringify(contextoVinculado.body).includes('0000 0000'), false)
    const vinculadaBody = opinion({ tipo: 'invitacion', token: vinculada.token }, { modalidad: 'DELIVERY', contacto: { desea: true, usarPedido: true } })
    assert.equal((await post(vinculadaBody)).status, 200)
    assert.equal((await post(vinculadaBody)).body.yaEnviada, true)
    assert.equal((await post({ ...vinculadaBody, claveEnvio: clave() })).status, 409)
    assert.equal((await contexto({ tipo: 'invitacion', token: vinculada.token })).status, 409)
    const vinculadaGuardada = await prisma.vozOpinion.findUniqueOrThrow({ where: { invitacionId: vinculada.invitacionId } })
    assert.equal(vinculadaGuardada.pedidoExternoId, vinculada.pedidoId)
    assert.equal(vinculadaGuardada.formularioId, vinculada.formularioId)
    assert.equal(vinculadaGuardada.usarContactoPedido, true)
    assert.equal(vinculadaGuardada.contactoTelefono, null)
    assert.ok((await prisma.vozInvitacion.findUniqueOrThrow({ where: { id: vinculada.invitacionId } })).respondidaAt)
    ok('pedido vinculado, privacidad, envío único y consumo atómico')

    assert.equal((await contexto({ tipo: 'invitacion', token: '123' })).status, 404)
    const vencida = await invitacion({ vence: new Date(Date.now() - 1000) })
    assert.equal((await contexto({ tipo: 'invitacion', token: vencida.token })).status, 410)
    const revocada = await invitacion({ revocada: new Date() })
    assert.equal((await contexto({ tipo: 'invitacion', token: revocada.token })).status, 410)
    ok('token inválido, vencido y revocado')

    const carrera = await invitacion()
    const acceso = { tipo: 'invitacion', token: carrera.token }
    assert.equal((await contexto(acceso)).status, 200)
    const resultados = await Promise.all([post(opinion(acceso, { modalidad: 'DELIVERY' })), post(opinion(acceso, { modalidad: 'DELIVERY' }))])
    assert.deepEqual(resultados.map(r => r.status).sort(), [200, 409])
    assert.equal(await prisma.vozOpinion.count({ where: { invitacionId: carrera.invitacionId } }), 1)
    ok('dos envíos simultáneos producen una sola opinión')

    assert.equal((await post({ ...opinion({ tipo: 'libre' }), formularioId: 'manipulada' })).status, 400)
    assert.equal((await post({ ...opinion({ tipo: 'libre' }), pedidoExternoId: carrera.pedidoId })).status, 400)
    ok('manipulación de versión y pedido rechazada')

    const config = await prisma.vozConfiguracion.findUniqueOrThrow({ where: { clave: 'general' } })
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...(config.valor as object), formularioLibreHabilitado: false } } })
    try { assert.equal((await contexto({ tipo: 'libre' })).status, 503) }
    finally { await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: config.valor as object } }) }
    ok('formulario deshabilitado')

    const origen = ip()
    const limitados = await Promise.all(Array.from({ length: 9 }, () => post({}, origen)))
    assert.equal(limitados.filter(r => r.status === 429).length, 1)
    ok('rate limiting concurrente')

    const anterior = await contexto({ tipo: 'libre' })
    assert.equal(anterior.status, 200)
    const vigente = await prisma.vozFormularioVersion.findFirstOrThrow({ orderBy: { numero: 'desc' }, include: { preguntas: { orderBy: { orden: 'asc' } }, categorias: { orderBy: { orden: 'asc' } } } })
    const codigos = new Map(vigente.categorias.map(c => [c.id, c.codigo]))
    const nueva = await publicarFormulario({
        preguntas: vigente.preguntas.map(p => ({ codigo: p.codigo, texto: p.texto, tipo: p.tipo,
            obligatoria: p.obligatoria, activa: p.activa, opciones: p.opciones, condiciones: p.condiciones })),
        categorias: vigente.categorias.map(c => ({ codigo: c.codigo, nombre: c.nombre, padreCodigo: c.padreId ? codigos.get(c.padreId) : null, activa: c.activa })),
    }, 'PRUEBA_LOCAL')
    const antesDePublicar = opinion({ tipo: 'libre' })
    assert.equal((await post(antesDePublicar)).status, 200)
    const guardadaAntes = await prisma.vozOpinion.findUniqueOrThrow({ where: { envioClaveHash: createHash('sha256').update(antesDePublicar.claveEnvio).digest('hex') } })
    assert.equal(guardadaAntes.formularioId, vigente.id)
    assert.notEqual(guardadaAntes.formularioId, nueva.id)
    ok('publicación intercalada conserva versión entregada')
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
