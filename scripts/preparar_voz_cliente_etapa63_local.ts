import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { cambiarCaso, crearCaso } from '@/lib/voz-cliente/panel-casos'
import { crearInvitacionParaPedido } from '@/lib/voz-cliente/invitaciones'
import { cambiarOportunidad, crearOportunidad } from '@/lib/voz-cliente/oportunidades'
import { FORMULARIO_INICIAL_ID, CONFIG_INICIAL, inicializarVozCliente } from '@/lib/voz-cliente/inicial'

const url = new URL(process.env.DATABASE_URL ?? '')
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/voz_stage63_local') {
    throw new Error('Este preparador sólo admite la base local voz_stage63_local.')
}
const password = process.env.VOZ_PANEL_TEST_PASSWORD
if (!password || password.length < 12) throw new Error('Definí VOZ_PANEL_TEST_PASSWORD con al menos 12 caracteres.')
const passwordValue = password
const tokenFile = path.resolve(process.env.VOZ_LOCAL_TOKEN_FILE ?? '.local-voz/voz-stage63-invitacion.url')
const localOrigin = (process.env.VOZ_URL_PUBLICA || 'http://127.0.0.1:3000').replace(/\/$/, '')

async function main() {
    await inicializarVozCliente(prisma)
    const hash = await bcrypt.hash(passwordValue, 10)
    const admin = await prisma.empleado.upsert({ where: { email: 'adminvoz63@local.test' },
        create: { nombre: 'Admin', apellido: 'Prueba 6.3', email: 'adminvoz63@local.test', password: hash, rol: 'ADMIN', activo: true },
        update: { password: hash, rol: 'ADMIN', activo: true } })
    const rol = await prisma.rolEmpleado.upsert({ where: { nombre: 'VISOR_VOZ_63' },
        create: { nombre: 'VISOR_VOZ_63', permisoVozVer: true, permisoVozEstadisticas: true },
        update: { permisoVozVer: true, permisoVozEstadisticas: true } })
    await prisma.empleado.upsert({ where: { email: 'visorvoz63@local.test' },
        create: { nombre: 'Visor', apellido: 'Prueba 6.3', email: 'visorvoz63@local.test', password: hash, rol: 'VISOR_VOZ_63', rolId: rol.id, activo: true },
        update: { password: hash, rolId: rol.id, activo: true } })
    const sedes = await Promise.all(['Gutiérrez', 'Villa Elisa'].map(async nombre => {
        const existente = await prisma.ubicacion.findUnique({ where: { nombre } })
        return existente ?? prisma.ubicacion.create({ data: { nombre, tipo: 'LOCAL' } })
    }))
    const enlaceSinteticoExistente = await prisma.vozEnlaceGeneral.findUnique({ where: { codigo: 'LOCAL-63-GUTIERREZ' }, select: { id: true } })
    if (!enlaceSinteticoExistente) await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL,
        formularioLibreHabilitado: true, formularioVinculadoHabilitado: true, sucursalesHabilitadas: sedes.map(s => s.id) } } })
    const formulario = await prisma.vozFormularioVersion.findUniqueOrThrow({ where: { id: FORMULARIO_INICIAL_ID } })
    const categorias = await prisma.vozCategoria.findMany({ where: { formularioId: formulario.id }, select: { id: true, codigo: true } })
    const categoria = (codigo: string) => categorias.find(c => c.codigo === codigo)?.id
    const enlace = await prisma.vozEnlaceGeneral.findUnique({ where: { codigo: 'LOCAL-63-GUTIERREZ' } }) ?? await prisma.vozEnlaceGeneral.create({
        data: { codigo: 'LOCAL-63-GUTIERREZ', nombre: 'QR de prueba Gutiérrez', descripcion: 'Material local de validación', origen: 'MOSTRADOR', ubicacionId: sedes[0].id, activo: true, creadoPorId: admin.id } })
    const enlaceVilla = await prisma.vozEnlaceGeneral.findUnique({ where: { codigo: 'LOCAL-63-VILLA-ELISA' } }) ?? await prisma.vozEnlaceGeneral.create({
        data: { codigo: 'LOCAL-63-VILLA-ELISA', nombre: 'QR de prueba Villa Elisa', descripcion: 'Material local de validación', origen: 'MOSTRADOR', ubicacionId: sedes[1].id, activo: true, creadoPorId: admin.id } })
    const pedido = await prisma.vozPedidoExterno.upsert({ where: { spreadsheetId_hoja_externalId: { spreadsheetId: 'LOCAL-63', hoja: 'Pedidos_online', externalId: 'PED-63-001' } },
        create: { spreadsheetId: 'LOCAL-63', hoja: 'Pedidos_online', externalId: 'PED-63-001', fechaCompra: '2026-12-11', fechaEntrega: '2026-12-11', ubicacionId: sedes[0].id, ubicacionTexto: 'Gutiérrez', modalidad: 'DELIVERY', canal: 'Local', productos: ['Pedido sintético'], estadoFuente: 'Entregado' }, update: {} })
    if (!pedido.huellaFuente) await prisma.vozPedidoExterno.update({ where: { id: pedido.id }, data: { huellaFuente: 'local-63' } })
    const opinionPedido = await prisma.vozOpinion.findUnique({ where: { pedidoExternoId: pedido.id }, select: { id: true } })
    const historialInvitacion = await prisma.vozInvitacion.findFirst({ where: { pedidoExternoId: pedido.id }, orderBy: { createdAt: 'desc' }, select: { id: true } })
    const invitacion = opinionPedido || historialInvitacion ? { invitacionId: historialInvitacion?.id ?? '', token: null } : await crearInvitacionParaPedido({ spreadsheetId: 'LOCAL-63', hoja: 'Pedidos_online', externalId: 'PED-63-001', fechaCompra: '2026-12-11', fechaEntrega: '2026-12-11', ubicacionId: sedes[0].id, ubicacionTexto: 'Gutiérrez', modalidad: 'DELIVERY', canal: 'Local', productos: ['Pedido sintético'], estadoFuente: 'Entregado', huellaFuente: 'local-63' }, admin.id, 7, prisma, { reemitir: false, confirmarEntrega: false, productos: ['Pedido sintético'] })
    if (invitacion.token) {
        await mkdir(path.dirname(tokenFile), { recursive: true })
        await writeFile(tokenFile, `${localOrigin}/opinion/i/${invitacion.token}\n`, { encoding: 'utf8', flag: 'wx' }).catch(() => undefined)
    }
    const aspectos = await prisma.vozPregunta.findMany({ where: { formularioId: formulario.id, tipo: 'ASPECTO' }, select: { id: true, codigo: true } })
    const opiniones = []
    for (const [n, sede, estrellas, riesgo, codigo, enlaceOpinion] of [[1, sedes[0].id, 5, false, 'sabor_producto', enlace.id], [2, sedes[1].id, 2, false, 'demora_retiro', enlaceVilla.id], [3, sedes[0].id, 1, true, 'inocuidad', enlace.id], [4, sedes[1].id, 4, false, null, null]] as const) {
        const envioClaveHash = createHash('sha256').update('voz63-' + n).digest('hex')
        const existenteOpinion = await prisma.vozOpinion.findUnique({ where: { envioClaveHash }, select: { id: true, enlaceGeneralId: true } })
        if (existenteOpinion && (existenteOpinion.enlaceGeneralId === enlace.id || existenteOpinion.enlaceGeneralId === null)) {
            await prisma.vozOpinion.update({ where: { id: existenteOpinion.id }, data: { enlaceGeneralId: enlaceOpinion } })
        }
        const opinion = await prisma.vozOpinion.upsert({ where: { envioClaveHash }, update: {}, create: {
            formularioId: formulario.id, tipo: 'LIBRE', ubicacionId: sede, enlaceGeneralId: enlaceOpinion, calificacion: estrellas,
            riesgoAlimentario: riesgo, comentario: n === 3 ? 'Requiere revisión de seguridad alimentaria.' : n === 2 ? 'La entrega demoró más de lo esperado.' : 'Opinión sintética de validación.',
            prioridad: riesgo ? 'CRITICA' : estrellas <= 2 ? 'ALTA' : 'BAJA', recompra: estrellas >= 4 ? 'SI' : 'NO', envioClaveHash: createHash('sha256').update('voz63-' + n).digest('hex'),
            categorias: codigo && categoria(codigo) ? { create: { categoriaId: categoria(codigo)! } } : undefined,
            respuestas: { create: aspectos.map((p, i) => ({ preguntaId: p.id, valor: i === 1 || i === 0 ? estrellas : Math.max(1, estrellas - (i % 3)) })) },
        } })
        opiniones.push(opinion.id)
        const existentesRespuestas = await prisma.vozRespuestaPregunta.findMany({ where: { opinionId: opinion.id }, select: { preguntaId: true } })
        const faltantes = aspectos.filter(p => !existentesRespuestas.some(r => r.preguntaId === p.id))
        if (faltantes.length) await prisma.vozRespuestaPregunta.createMany({ data: faltantes.map((p, i) => ({ opinionId: opinion.id, preguntaId: p.id, valor: i === 1 || i === 0 ? estrellas : Math.max(1, estrellas - (i % 3)) })), skipDuplicates: true })
    }
    const pedidoVinculado = await prisma.vozPedidoExterno.upsert({ where: { spreadsheetId_hoja_externalId: { spreadsheetId: 'LOCAL-63', hoja: 'Pedidos_online', externalId: 'PED-63-LINKED' } },
        create: { spreadsheetId: 'LOCAL-63', hoja: 'Pedidos_online', externalId: 'PED-63-LINKED', fechaCompra: '2026-12-10', fechaEntrega: '2026-12-10', ubicacionId: sedes[1].id, ubicacionTexto: 'Villa Elisa', modalidad: 'RETIRO', canal: 'Local', productos: ['Pedido vinculado sintético'], estadoFuente: 'Entregado' }, update: {} })
    if (!pedidoVinculado.huellaFuente) await prisma.vozPedidoExterno.update({ where: { id: pedidoVinculado.id }, data: { huellaFuente: 'local-63-linked' } })
    let invitacionVinculada = await prisma.vozInvitacion.findFirst({ where: { pedidoExternoId: pedidoVinculado.id }, orderBy: { createdAt: 'desc' } })
    if (!invitacionVinculada) {
        const creada = await crearInvitacionParaPedido({ spreadsheetId: 'LOCAL-63', hoja: 'Pedidos_online', externalId: 'PED-63-LINKED', fechaCompra: '2026-12-10', fechaEntrega: '2026-12-10', ubicacionId: sedes[1].id, ubicacionTexto: 'Villa Elisa', modalidad: 'RETIRO', canal: 'Local', productos: ['Pedido vinculado sintético'], estadoFuente: 'Entregado', huellaFuente: 'local-63-linked' }, admin.id, 7, prisma, { reemitir: false, confirmarEntrega: false, productos: ['Pedido vinculado sintético'] })
        invitacionVinculada = await prisma.vozInvitacion.findUniqueOrThrow({ where: { id: creada.invitacionId } })
    }
    const vinculadaHash = createHash('sha256').update('voz63-linked').digest('hex')
    const vinculadaAntes = await prisma.vozOpinion.findUnique({ where: { invitacionId: invitacionVinculada.id }, select: { id: true } })
    await prisma.vozOpinion.upsert({ where: { invitacionId: invitacionVinculada.id }, update: {}, create: {
        formularioId: formulario.id, tipo: 'VINCULADA', invitacionId: invitacionVinculada.id, pedidoExternoId: pedidoVinculado.id,
        ubicacionId: sedes[1].id, modalidad: 'RETIRO', calificacion: 4, recompra: 'SI', comentario: 'Opinión vinculada sintética.', envioClaveHash: vinculadaHash,
        prioridad: 'BAJA', respuestas: { create: aspectos.map((p, i) => ({ preguntaId: p.id, valor: i % 2 ? 4 : 5 })) },
        categorias: { create: { categoriaId: categoria('calidad_producto')! } },
    } })
    if (!vinculadaAntes) {
        const respondidaAt = new Date(Math.max(Date.now(), invitacionVinculada.createdAt.getTime() + 1000))
        await prisma.vozInvitacion.update({ where: { id: invitacionVinculada.id }, data: { respondidaAt } })
    }
    const casoExistente = await prisma.vozCaso.findUnique({ where: { opinionId: opiniones[1] }, select: { id: true } })
    const caso = casoExistente ?? await crearCaso(opiniones[1], admin.id)
    const casoSeguimientoExistente = await prisma.vozCaso.findUnique({ where: { opinionId: opiniones[2] }, select: { id: true, version: true, estado: true } })
    if (!casoSeguimientoExistente) await crearCaso(opiniones[2], admin.id)
    const casoSeguimiento = await prisma.vozCaso.findUniqueOrThrow({ where: { opinionId: opiniones[2] }, select: { id: true, version: true, estado: true } })
    if (casoSeguimiento.estado === 'NUEVA') await cambiarCaso(casoSeguimiento.id, { version: casoSeguimiento.version, estado: 'REVISADA' }, admin.id)
    const oportunidadExistente = await prisma.vozOportunidad.findFirst({ where: { titulo: 'Mejora sintética de experiencia' }, select: { id: true } })
    const oportunidad = oportunidadExistente ?? await crearOportunidad({ titulo: 'Mejora sintética de experiencia', descripcion: 'Oportunidad local para validar el circuito administrativo.', opinionIds: [opiniones[1], opiniones[2]], prioridad: 'ALTA', criterioMedicion: { tipo: 'RIESGO_ALIMENTARIO' } }, admin.id)
    const oportunidadSeguimientoExistente = await prisma.vozOportunidad.findFirst({ where: { titulo: 'Seguimiento sintético de experiencia' }, select: { id: true, version: true, estado: true } })
    const oportunidadSeguimiento = oportunidadSeguimientoExistente ?? await crearOportunidad({ titulo: 'Seguimiento sintético de experiencia', descripcion: 'Oportunidad local en análisis para validar estados.', opinionIds: [opiniones[0], opiniones[3]], prioridad: 'MEDIA', criterioMedicion: { tipo: 'CATEGORIA', categoriaId: categoria('sabor_producto') } }, admin.id)
    if (oportunidadSeguimiento.estado === 'DETECTADA') await cambiarOportunidad(oportunidadSeguimiento.id, { version: oportunidadSeguimiento.version, estado: 'EN_ANALISIS' }, admin.id)
    console.log(JSON.stringify({ base: 'voz_stage63_local', formulario: formulario.numero, preguntas: await prisma.vozPregunta.count({ where: { formularioId: formulario.id } }), categorias: categorias.length, admin: 'adminvoz63@local.test', visor: 'visorvoz63@local.test', enlace: enlace.codigo, tokenFile, caso: caso.id, oportunidad: oportunidad.id, pedido: pedido.externalId }))
}

main().finally(() => prisma.$disconnect())
