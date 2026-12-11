import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { obtenerConfiguracionVoz } from './configuracion'
import { formularioVigente } from './formularios'
import { CONFIG_INICIAL } from './inicial'
import { estadoInvitacion, hashToken, objeto, posibleRiesgoAlimentario, prioridadInicial, texto, validarConfiguracion, VozClienteError } from './reglas'
import { type AccesoPublico, type ContextoPublico, normalizarModalidad, validarAcceso, validarEnvio } from './publico-validacion'
import { esConfirmacionPositiva } from './resultado'
import { firmarContexto, verificarContexto } from './contexto-firmado'

type ContextoInterno = {
    publico: ContextoPublico
    formularioId: string
    invitacionId: string | null
    pedidoExternoId: string | null
    enlaceGeneralId: string | null
    reglasPrioridad: ReturnType<typeof validarConfiguracion>['reglasPrioridad']
}

export async function obtenerContextoPublico(input: unknown, ahora = new Date(), formularioFijadoId?: string): Promise<ContextoInterno> {
    const acceso = validarAcceso(input)
    const configRegistro = await obtenerConfiguracionVoz()
    const config = validarConfiguracion(configRegistro.valor ?? CONFIG_INICIAL)
    if (acceso.tipo === 'invitacion' ? !config.formularioVinculadoHabilitado : !config.formularioLibreHabilitado) {
        throw new VozClienteError('El formulario está temporalmente deshabilitado.', 503)
    }
    let invitacion: Prisma.VozInvitacionGetPayload<{ include: { pedidoExterno: { include: { ubicacion: true } }; formulario: { include: { preguntas: true; categorias: true } } } }> | null = null
    let enlace: Prisma.VozEnlaceGeneralGetPayload<{ include: { ubicacion: true } }> | null = null
    if (acceso.tipo === 'invitacion') {
        invitacion = await prisma.vozInvitacion.findUnique({ where: { tokenHash: hashToken(acceso.token) },
            include: { pedidoExterno: { include: { ubicacion: true } }, formulario: { include: { preguntas: true, categorias: true } } } })
        if (!invitacion) throw new VozClienteError('El enlace no es válido.', 404)
        const estado = estadoInvitacion(invitacion, ahora)
        if (estado === 'REVOCADA') throw new VozClienteError('Esta invitación fue revocada.', 410)
        if (estado === 'RESPONDIDA' || await prisma.vozOpinion.findUnique({ where: { invitacionId: invitacion.id }, select: { id: true } })) {
            throw new VozClienteError('Esta opinión ya fue enviada.', 409)
        }
        if (estado === 'VENCIDA') throw new VozClienteError('Esta invitación venció.', 410)
    } else if (acceso.tipo === 'enlace') {
        enlace = await prisma.vozEnlaceGeneral.findUnique({ where: { codigo: acceso.codigo }, include: { ubicacion: true } })
        if (!enlace || !enlace.activo) throw new VozClienteError('El enlace no es válido.', 404)
        if (enlace.ubicacion && (!enlace.ubicacion.activo || enlace.ubicacion.tipo !== 'LOCAL' || !config.sucursalesHabilitadas.includes(enlace.ubicacion.id))) throw new VozClienteError('La sucursal del enlace no está disponible.', 410)
        if (enlace.venceAt && enlace.venceAt <= ahora) throw new VozClienteError('El enlace venció.', 410)
    }
    const formulario = invitacion?.formulario ?? (formularioFijadoId
        ? await prisma.vozFormularioVersion.findUnique({ where: { id: formularioFijadoId }, include: { preguntas: { orderBy: { orden: 'asc' } }, categorias: { orderBy: { orden: 'asc' } } } })
        : await formularioVigente())
    if (!formulario || !formulario.publicadaAt) throw new VozClienteError('El formulario no está disponible.', 503)
    if (formularioFijadoId && formulario.id !== formularioFijadoId) throw new VozClienteError('El formulario no coincide con el enlace.', 409)
    const sedes = await prisma.ubicacion.findMany({ where: { activo: true, tipo: 'LOCAL', id: { in: config.sucursalesHabilitadas } },
        select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } })
    const pedido = invitacion?.pedidoExterno
    const sucursal = pedido?.ubicacion ? { id: pedido.ubicacion.id, nombre: pedido.ubicacion.nombre }
        : enlace?.ubicacion ? { id: enlace.ubicacion.id, nombre: enlace.ubicacion.nombre } : null
    const padres = new Map(formulario.categorias.map(c => [c.id, c.codigo]))
    return {
        publico: {
            tipo: acceso.tipo,
            contextoFirmado: firmarContexto(formulario.id, acceso, ahora),
            preguntas: formulario.preguntas.filter(p => p.activa).sort((a, b) => a.orden - b.orden).map(p => ({
                id: p.id, codigo: p.codigo, texto: p.texto, tipo: p.tipo, obligatoria: p.obligatoria,
                opciones: p.opciones, condiciones: p.condiciones,
            })),
            categorias: formulario.categorias.filter(c => c.activa).sort((a, b) => a.orden - b.orden).map(c => ({
                id: c.id, codigo: c.codigo, nombre: c.nombre, padreCodigo: c.padreId ? padres.get(c.padreId) ?? null : null,
            })),
            sucursales: sedes,
            sucursal,
            sucursalTexto: sucursal ? null : pedido?.ubicacionTexto ?? null,
            modalidad: normalizarModalidad(pedido?.modalidad),
            canal: pedido?.canal ?? null,
            fechaCompra: pedido?.fechaCompra ?? null,
            referenciaPedido: pedido?.externalId ?? null,
            tieneContactoPedido: Boolean(pedido?.nombreCliente && pedido?.telefonoCliente),
        },
        formularioId: formulario.id,
        invitacionId: invitacion?.id ?? null,
        pedidoExternoId: pedido?.id ?? null,
        enlaceGeneralId: enlace?.id ?? null,
        reglasPrioridad: config.reglasPrioridad,
    }
}

function mismaSolicitudExistente(opinion: { tipo: string; invitacion: { tokenHash: string } | null; enlaceGeneral: { codigo: string } | null }, acceso: AccesoPublico) {
    if (acceso.tipo === 'invitacion') return opinion.invitacion?.tokenHash === hashToken(acceso.token)
    if (acceso.tipo === 'enlace') return opinion.tipo === 'LIBRE' && opinion.enlaceGeneral?.codigo === acceso.codigo
    return opinion.tipo === 'LIBRE' && !opinion.enlaceGeneral
}

export async function enviarOpinionPublica(input: unknown) {
    const data = objeto(input)
    const acceso = validarAcceso(data.acceso)
    const clave = texto(data.claveEnvio, 'Clave de envío', 64)
    if (!/^[a-f0-9]{32,64}$/.test(clave)) throw new VozClienteError('Clave de envío inválida.')
    const hash = createHash('sha256').update(clave).digest('hex')
    const existente = await prisma.vozOpinion.findUnique({ where: { envioClaveHash: hash },
        include: { invitacion: { select: { tokenHash: true } }, enlaceGeneral: { select: { codigo: true } },
            categorias: { include: { categoria: { select: { codigo: true } } } } } })
    if (existente) {
        if (!mismaSolicitudExistente(existente, acceso)) throw new VozClienteError('Clave de envío ya utilizada.', 409)
        return { positiva: esConfirmacionPositiva(existente.calificacion), deseaContacto: existente.deseaContacto, yaEnviada: true }
    }
    const formularioFijadoId = verificarContexto(data.contextoFirmado, acceso)
    const contexto = await obtenerContextoPublico(acceso, new Date(), formularioFijadoId)
    const envio = validarEnvio(data, contexto.publico)
    const preguntas = new Map(contexto.publico.preguntas.map(p => [p.codigo, p.id]))
    const categorias = new Map(contexto.publico.categorias.map(c => [c.codigo, c.id]))
    const respuestas: Array<{ preguntaId: string; valor: Prisma.InputJsonValue }> = []
    const responder = (codigo: string, valor: Prisma.InputJsonValue | null) => {
        const preguntaId = preguntas.get(codigo)
        if (preguntaId && valor !== null) respuestas.push({ preguntaId, valor })
    }
    responder('general', envio.calificacion)
    for (const aspecto of envio.aspectos) respuestas.push(aspecto)
    if (envio.categorias.length) responder('mejoras', envio.categorias)
    if (envio.detalle) responder('motivo_disconformidad', envio.detalle)
    if (envio.comentario) responder('comentario', envio.comentario)
    responder('recompra', envio.recompra)
    responder('contacto', { desea: envio.deseaContacto, usarPedido: envio.usarContactoPedido })
    const prioridad = prioridadInicial(envio.calificacion, envio.categorias, `${envio.detalle} ${envio.comentario}`, contexto.reglasPrioridad)
    const maxReintentos = contexto.invitacionId ? 5 : 2
    for (let intento = 0; intento <= maxReintentos; intento++) {
        try {
            return await prisma.$transaction(async tx => {
                await tx.$queryRaw`SELECT clave FROM voz_configuracion WHERE clave = 'general' FOR SHARE`
                const configActual = await tx.vozConfiguracion.findUnique({ where: { clave: 'general' } })
                const habilitado = configActual?.valor && typeof configActual.valor === 'object' && !Array.isArray(configActual.valor)
                    ? (configActual.valor as Record<string, unknown>)[acceso.tipo === 'invitacion' ? 'formularioVinculadoHabilitado' : 'formularioLibreHabilitado'] === true
                    : false
                if (!habilitado) throw new VozClienteError('El formulario está temporalmente deshabilitado.', 503)
                if (contexto.invitacionId) {
                    await tx.$queryRaw`SELECT id FROM voz_pedidos_externos WHERE id = ${contexto.pedidoExternoId} FOR UPDATE`
                    await tx.$queryRaw`SELECT id FROM voz_invitaciones WHERE id = ${contexto.invitacionId} FOR UPDATE`
                    const invitacion = await tx.vozInvitacion.findUnique({ where: { id: contexto.invitacionId } })
                    if (!invitacion || invitacion.tokenHash !== hashToken((acceso as Extract<AccesoPublico, { tipo: 'invitacion' }>).token)) throw new VozClienteError('El enlace no es válido.', 404)
                    const estado = estadoInvitacion(invitacion)
                    if (estado !== 'GENERADA' && estado !== 'ENVIADA') throw new VozClienteError(estado === 'RESPONDIDA' ? 'Esta opinión ya fue enviada.' : 'La invitación ya no está vigente.', 409)
                    if (await tx.vozOpinion.findUnique({ where: { pedidoExternoId: contexto.pedidoExternoId! }, select: { id: true } })) throw new VozClienteError('Este pedido ya tiene una opinión.', 409)
                }
                if (contexto.enlaceGeneralId) {
                    await tx.$queryRaw`SELECT id FROM voz_enlaces_generales WHERE id = ${contexto.enlaceGeneralId} FOR SHARE`
                    const enlace = await tx.vozEnlaceGeneral.findUnique({ where: { id: contexto.enlaceGeneralId }, include: { ubicacion: true } })
                    const sedesHabilitadas = (configActual?.valor as Record<string, unknown> | undefined)?.sucursalesHabilitadas
                    if (enlace?.ubicacion && (!enlace.ubicacion.activo || enlace.ubicacion.tipo !== 'LOCAL'
                        || !Array.isArray(sedesHabilitadas) || !sedesHabilitadas.includes(enlace.ubicacion.id))) {
                        throw new VozClienteError('La sucursal del enlace no está disponible.', 410)
                    }
                    if (!enlace?.activo || (enlace.venceAt && enlace.venceAt <= new Date())) throw new VozClienteError('El enlace ya no está vigente.', 410)
                }
                if (envio.ubicacionId) {
                    await tx.$queryRaw`SELECT id FROM ubicaciones WHERE id = ${envio.ubicacionId} FOR SHARE`
                    const sede = await tx.ubicacion.findUnique({ where: { id: envio.ubicacionId } })
                    const habilitadas = (configActual?.valor as Record<string, unknown>)?.sucursalesHabilitadas
                    if (!sede?.activo || sede.tipo !== 'LOCAL' || (!contexto.invitacionId
                        && (!Array.isArray(habilitadas) || !habilitadas.includes(sede.id)))) {
                        throw new VozClienteError('La sucursal ya no está disponible.', 410)
                    }
                }
                const opinion = await tx.vozOpinion.create({ data: {
                    tipo: contexto.invitacionId ? 'VINCULADA' : 'LIBRE', formularioId: contexto.formularioId,
                    invitacionId: contexto.invitacionId, pedidoExternoId: contexto.pedidoExternoId,
                    enlaceGeneralId: contexto.enlaceGeneralId, ubicacionId: envio.ubicacionId,
                    modalidad: envio.modalidad, envioClaveHash: envio.claveEnvioHash,
                    calificacion: envio.calificacion, recompra: envio.recompra,
                    comentario: envio.comentario || null, deseaContacto: envio.deseaContacto,
                    usarContactoPedido: envio.usarContactoPedido, contactoNombre: envio.contactoNombre,
                    contactoTelefono: envio.contactoTelefono, prioridad, riesgoAlimentario: posibleRiesgoAlimentario(envio.categorias, `${envio.detalle} ${envio.comentario}`),
                } })
                if (respuestas.length) await tx.vozRespuestaPregunta.createMany({ data: respuestas.map(r => ({ ...r, opinionId: opinion.id })) })
                if (envio.categorias.length) await tx.vozOpinionCategoria.createMany({ data: envio.categorias.map(c => ({ opinionId: opinion.id, categoriaId: categorias.get(c)! })) })
                if (contexto.invitacionId) await tx.vozInvitacion.update({ where: { id: contexto.invitacionId }, data: { respondidaAt: new Date() } })
                await tx.vozAuditoria.create({ data: { entidad: 'OPINION', entidadId: opinion.id, accion: 'RECIBIR', actorId: 'PUBLICO',
                    detalle: { tipo: opinion.tipo, formularioId: contexto.formularioId, deseaContacto: envio.deseaContacto } } })
                return { positiva: esConfirmacionPositiva(opinion.calificacion), deseaContacto: opinion.deseaContacto, yaEnviada: false }
            }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 })
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                const repetida = await prisma.vozOpinion.findUnique({ where: { envioClaveHash: hash },
                    include: { invitacion: { select: { tokenHash: true } }, enlaceGeneral: { select: { codigo: true } },
                        categorias: { include: { categoria: { select: { codigo: true } } } } } })
                if (repetida && mismaSolicitudExistente(repetida, acceso)) return { positiva: esConfirmacionPositiva(repetida.calificacion), deseaContacto: repetida.deseaContacto, yaEnviada: true }
                throw new VozClienteError('Esta opinión ya fue enviada.', 409)
            }
            if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2034' || (error.code === 'P2010' && error.meta?.code === '40001'))) {
                if (intento < maxReintentos) {
                    if (contexto.invitacionId) {
                        const espera = 20 * 2 ** intento + Math.floor(Math.random() * 25)
                        await new Promise(resolve => setTimeout(resolve, espera))
                    }
                    continue
                }
                const rechazo = new VozClienteError('Hubo cambios simultáneos. Intentá de nuevo.', 409)
                throw Object.assign(rechazo, { diagnostico: { codigo: 'CONFLICTO_SERIALIZACION', prisma: error.code,
                    sqlstate: error.meta?.code === '40001' ? '40001' : null, reintentos: intento } })
            }
            throw error
        }
    }
    throw new VozClienteError('Hubo cambios simultáneos. Intentá de nuevo.', 409)
}
