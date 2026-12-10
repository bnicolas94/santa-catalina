import { createHash } from 'node:crypto'
import { objeto, texto, VozClienteError } from './reglas'

export type AccesoPublico = { tipo: 'libre' } | { tipo: 'enlace'; codigo: string } | { tipo: 'invitacion'; token: string }
export type ModalidadOpinion = 'RETIRO' | 'DELIVERY'
export type PreguntaPublica = { id: string; codigo: string; texto: string; tipo: string; obligatoria: boolean; opciones: unknown; condiciones: unknown }
export type CategoriaPublica = { id: string; codigo: string; nombre: string; padreCodigo: string | null }
export type SucursalPublica = { id: string; nombre: string }
export type ContextoPublico = {
    tipo: AccesoPublico['tipo']
    contextoFirmado: string
    preguntas: PreguntaPublica[]
    categorias: CategoriaPublica[]
    sucursales: SucursalPublica[]
    sucursal: SucursalPublica | null
    sucursalTexto: string | null
    modalidad: ModalidadOpinion | null
    canal: string | null
    fechaCompra: string | null
    referenciaPedido: string | null
    tieneContactoPedido: boolean
}

export function validarAcceso(input: unknown): AccesoPublico {
    const data = objeto(input)
    if (data.tipo === 'libre' && Object.keys(data).length === 1) return { tipo: 'libre' }
    if (data.tipo === 'enlace' && Object.keys(data).length === 2) {
        const codigo = texto(data.codigo, 'Enlace', 64)
        if (/^[a-zA-Z0-9_-]{8,64}$/.test(codigo)) return { tipo: 'enlace', codigo }
    }
    if (data.tipo === 'invitacion' && Object.keys(data).length === 2 && typeof data.token === 'string' && /^[a-f0-9]{64}$/.test(data.token)) {
        return { tipo: 'invitacion', token: data.token }
    }
    throw new VozClienteError('El enlace no es válido.', 404)
}

export function normalizarModalidad(input: string | null | undefined): ModalidadOpinion | null {
    const valor = input?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() ?? ''
    if (valor.includes('delivery') || valor.includes('envio') || valor.includes('domicilio')) return 'DELIVERY'
    if (valor.includes('retiro') || valor.includes('local') || valor.includes('take away')) return 'RETIRO'
    return null
}

function limpiar(input: unknown, campo: string, max: number): string {
    return texto(input, campo, max, false).replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
}

export function validarEnvio(input: unknown, contexto: ContextoPublico) {
    const data = objeto(input)
    const admitidos = new Set(['acceso', 'contextoFirmado', 'claveEnvio', 'calificacion', 'ubicacionId', 'modalidad', 'aspectos', 'categorias', 'detalle', 'comentario', 'recompra', 'contacto'])
    if (Object.keys(data).some(clave => !admitidos.has(clave))) throw new VozClienteError('La solicitud contiene datos no permitidos.')
    const claveEnvio = texto(data.claveEnvio, 'Clave de envío', 64)
    if (!/^[a-f0-9]{32,64}$/.test(claveEnvio)) throw new VozClienteError('Clave de envío inválida.')
    const calificacion = data.calificacion
    if (!Number.isSafeInteger(calificacion) || Number(calificacion) < 1 || Number(calificacion) > 5) throw new VozClienteError('Elegí una calificación de una a cinco estrellas.')
    const modalidad = contexto.modalidad ?? (data.modalidad === 'RETIRO' || data.modalidad === 'DELIVERY' ? data.modalidad : null)
    if (contexto.modalidad && data.modalidad != null && data.modalidad !== contexto.modalidad) throw new VozClienteError('No se puede cambiar la modalidad asociada al pedido.')
    if (!modalidad) throw new VozClienteError('Elegí cómo recibiste tu pedido.')
    if (modalidad === 'DELIVERY' && !contexto.sucursal && !contexto.sucursalTexto && data.ubicacionId != null) {
        throw new VozClienteError('No se puede indicar una sucursal para un envío a domicilio.')
    }
    const ubicacionId = contexto.sucursal?.id ?? (contexto.sucursalTexto || modalidad === 'DELIVERY' ? null : (data.ubicacionId == null || data.ubicacionId === '' ? null : texto(data.ubicacionId, 'Sucursal', 100)))
    if ((contexto.sucursal || contexto.sucursalTexto) && data.ubicacionId != null && data.ubicacionId !== contexto.sucursal?.id) throw new VozClienteError('No se puede cambiar la sucursal asociada al pedido.')
    if (ubicacionId && !contexto.sucursal && !contexto.sucursales.some(s => s.id === ubicacionId)) throw new VozClienteError('La sucursal elegida no está disponible.')
    const rawAspectos = data.aspectos == null ? {} : objeto(data.aspectos)
    const preguntas = new Map(contexto.preguntas.filter(p => p.tipo === 'ASPECTO').map(p => [p.codigo, p]))
    const aspectos: Array<{ preguntaId: string; valor: number | 'NO_APLICA' }> = []
    for (const [codigo, valor] of Object.entries(rawAspectos)) {
        const pregunta = preguntas.get(codigo)
        if (!pregunta) throw new VozClienteError('Hay una evaluación de aspecto no disponible.')
        if (valor !== 'NO_APLICA' && (!Number.isSafeInteger(valor) || Number(valor) < 1 || Number(valor) > 5)) throw new VozClienteError('Calificación de aspecto inválida.')
        aspectos.push({ preguntaId: pregunta.id, valor: valor as number | 'NO_APLICA' })
    }
    if (!Array.isArray(data.categorias) || data.categorias.length > 15 || data.categorias.some(c => typeof c !== 'string')) throw new VozClienteError('La selección de mejoras es inválida.')
    const categorias = data.categorias as string[]
    if (new Set(categorias).size !== categorias.length) throw new VozClienteError('Hay opciones repetidas.')
    const catalogo = new Map(contexto.categorias.map(c => [c.codigo, c]))
    for (const codigo of categorias) {
        if (!catalogo.has(codigo) || (codigo === 'demora_entrega' && modalidad !== 'DELIVERY') || (codigo === 'demora_retiro' && modalidad !== 'RETIRO')) {
            throw new VozClienteError('Hay una opción de mejora no disponible.')
        }
    }
    if (categorias.includes('ninguno') && categorias.length > 1) throw new VozClienteError('«Nada, todo estuvo bien» no puede combinarse con otras opciones.')
    const detalle = limpiar(data.detalle, 'Detalle', 2000)
    const comentario = limpiar(data.comentario, 'Comentario', 4000)
    if (detalle && (!categorias.length || categorias.includes('ninguno'))) throw new VozClienteError('El detalle requiere seleccionar un inconveniente.')
    const maxDetalle = (contexto.preguntas.find(p => p.codigo === 'motivo_disconformidad')?.condiciones as { maxCalificacion?: number } | null)?.maxCalificacion
    if (detalle && maxDetalle !== undefined && Number(calificacion) > maxDetalle) throw new VozClienteError('El detalle no está disponible para esta calificación.')
    if (data.recompra !== 'SI' && data.recompra !== 'TAL_VEZ' && data.recompra !== 'NO') throw new VozClienteError('Indicá si volverías a elegirnos.')
    const contacto = objeto(data.contacto)
    if (Object.keys(contacto).some(clave => !['desea', 'usarPedido', 'nombre', 'telefono'].includes(clave))) throw new VozClienteError('Hay datos de contacto no permitidos.')
    if (contacto.desea != null && typeof contacto.desea !== 'boolean') throw new VozClienteError('Indicá si querés que nos comuniquemos.')
    if (contacto.desea == null && contexto.preguntas.some(p => p.codigo === 'contacto' && p.obligatoria)) throw new VozClienteError('Indicá si querés que nos comuniquemos.')
    const deseaContacto = contacto.desea === true
    const usarPedido = contacto.usarPedido === true
    if (contacto.usarPedido != null && typeof contacto.usarPedido !== 'boolean') throw new VozClienteError('Consentimiento de contacto inválido.')
    if (usarPedido && (!deseaContacto || contexto.tipo !== 'invitacion' || !contexto.tieneContactoPedido)) throw new VozClienteError('No hay datos del pedido disponibles para contacto.')
    if (usarPedido && (contacto.nombre || contacto.telefono)) throw new VozClienteError('Elegí una sola forma de contacto.')
    const nombre = deseaContacto && !usarPedido ? limpiar(contacto.nombre, 'Nombre', 150) : ''
    const telefono = deseaContacto && !usarPedido ? limpiar(contacto.telefono, 'Teléfono', 50) : ''
    if (deseaContacto && !usarPedido && (!nombre || !/^[+0-9 ()-]{8,50}$/.test(telefono) || (telefono.match(/\d/g)?.length ?? 0) < 8)) {
        throw new VozClienteError('Ingresá tu nombre y un teléfono válido, o autorizá el contacto del pedido.')
    }
    if (!deseaContacto && (contacto.nombre || contacto.telefono || usarPedido)) throw new VozClienteError('Hay datos de contacto sin consentimiento.')
    return {
        claveEnvioHash: createHash('sha256').update(claveEnvio).digest('hex'),
        calificacion: Number(calificacion), ubicacionId, modalidad, aspectos, categorias,
        detalle, comentario, recompra: data.recompra, deseaContacto,
        usarContactoPedido: usarPedido, contactoNombre: nombre || null, contactoTelefono: telefono || null,
    }
}
