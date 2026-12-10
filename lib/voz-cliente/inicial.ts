import { Prisma, type PrismaClient } from '@prisma/client'
import { ESTADOS_CASO, ESTADOS_OPORTUNIDAD, PRIORIDADES, REGLAS_PRIORIDAD_INICIAL } from './reglas'

export const CONFIG_INICIAL = {
    formularioLibreHabilitado: false,
    formularioVinculadoHabilitado: false,
    vigenciaEnlaceDias: 7,
    recurrenciaCasos: 3,
    recurrenciaDias: 7,
    recurrenciaDimensiones: ['GENERAL', 'SUCURSAL', 'MODALIDAD', 'CANAL'] as string[],
    aspectosDisconformidad: ['calidad', 'sabor', 'frescura', 'presentacion', 'precio_calidad', 'atencion', 'facilidad', 'puntualidad', 'exactitud'] as string[],
    seguimientoDias: 14,
    muestraMinima: 20,
    frecuenciaDeteccionMinutos: 60,
    reincidenciaDias: 7,
    accionesProximasDias: 3,
    plazosPrioridadHoras: { BAJA: 168, MEDIA: 72, ALTA: 24, CRITICA: 4 },
    plazoResolucionHoras: 72,
    umbralAlertaEstrellas: 2,
    sucursalesHabilitadas: [] as string[],
    reglasPrioridad: REGLAS_PRIORIDAD_INICIAL,
}

export const FORMULARIO_INICIAL_ID = 'voz-formulario-inicial-v1'

const preguntas = [
    ['general', '¿Cómo calificarías tu experiencia con Santa Catalina?', 'ESTRELLAS', true],
    ['calidad', 'Calidad del producto', 'ASPECTO', false],
    ['sabor', 'Sabor', 'ASPECTO', false],
    ['frescura', 'Frescura', 'ASPECTO', false],
    ['presentacion', 'Presentación', 'ASPECTO', false],
    ['precio_calidad', 'Relación precio-calidad', 'ASPECTO', false],
    ['atencion', 'Atención al cliente', 'ASPECTO', false],
    ['facilidad', 'Facilidad para realizar el pedido', 'ASPECTO', false],
    ['puntualidad', 'Puntualidad de entrega o retiro', 'ASPECTO', false],
    ['exactitud', 'Exactitud del pedido recibido', 'ASPECTO', false],
    ['mejoras', '¿Qué aspectos considerás que podríamos mejorar?', 'MULTIPLE', false],
    ['motivo_disconformidad', '¿Qué fue lo que pasó?', 'TEXTO', false],
    ['comentario', '¿Qué te gustaría contarnos sobre tu experiencia?', 'TEXTO', false],
    ['recompra', '¿Volverías a elegirnos?', 'OPCION', true],
    ['contacto', '¿Te gustaría que nos comuniquemos con vos?', 'CONTACTO', false],
] as const

const categorias = [
    ['producto', 'Producto', null], ['calidad_producto', 'Calidad del producto', 'producto'],
    ['frescura_producto', 'Frescura', 'producto'], ['sabor_producto', 'Sabor', 'producto'],
    ['presentacion_producto', 'Presentación', 'producto'], ['producto_incorrecto', 'Producto incorrecto', 'producto'],
    ['productos_faltantes', 'Productos faltantes', 'producto'], ['personalizacion_incorrecta', 'Personalización incorrecta', 'producto'],
    ['inocuidad', 'Inocuidad o riesgo para la salud', 'producto'],
    ['entrega', 'Entrega o retiro', null], ['demora_entrega', 'Demora en la entrega', 'entrega'],
    ['demora_retiro', 'Demora en el retiro', 'entrega'],
    ['servicio', 'Servicio y compra', null], ['atencion_cliente', 'Atención al cliente', 'servicio'],
    ['facilidad_compra', 'Facilidad de compra', 'servicio'], ['disponibilidad', 'Disponibilidad de productos', 'servicio'],
    ['precios', 'Precios', 'servicio'], ['otros', 'Otros', null], ['ninguno', 'Ninguno, todo estuvo bien', null],
] as const

export async function inicializarVozCliente(db: Pick<PrismaClient, '$transaction'>) {
    return db.$transaction(async tx => {
        await tx.vozFormularioVersion.upsert({
            where: { numero: 1 }, create: { id: FORMULARIO_INICIAL_ID, numero: 1, publicadaAt: new Date() }, update: {},
        })
        await tx.vozPregunta.createMany({ data: preguntas.map(([codigo, texto, tipo, obligatoria], orden) => ({
            formularioId: FORMULARIO_INICIAL_ID, codigo, texto, tipo, obligatoria, orden: orden + 1,
            opciones: tipo === 'ASPECTO' ? ['1', '2', '3', '4', '5', 'NO_APLICA'] : tipo === 'OPCION' ? ['SI', 'TAL_VEZ', 'NO'] : Prisma.JsonNull,
            condiciones: codigo === 'motivo_disconformidad' ? { maxCalificacion: 3 } : Prisma.JsonNull,
        })), skipDuplicates: true })
        for (const [orden, [codigo, nombre, padre]] of categorias.entries()) {
            await tx.vozCategoria.upsert({
                where: { formularioId_codigo: { formularioId: FORMULARIO_INICIAL_ID, codigo } },
                create: { formularioId: FORMULARIO_INICIAL_ID, codigo, nombre, orden: orden + 1,
                    padreId: padre ? `voz-categoria-${padre}` : null, id: `voz-categoria-${codigo}` }, update: {},
            })
        }
        await tx.vozConfiguracion.upsert({ where: { clave: 'general' },
            create: { clave: 'general', valor: CONFIG_INICIAL }, update: {} })
        await tx.vozConfiguracion.upsert({ where: { clave: 'catalogos' },
            create: { clave: 'catalogos', valor: { estadosCaso: ESTADOS_CASO, estadosOportunidad: ESTADOS_OPORTUNIDAD, prioridades: PRIORIDADES } }, update: {} })
        return { formulario: 1, preguntas: preguntas.length, categorias: categorias.length }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000 })
}
