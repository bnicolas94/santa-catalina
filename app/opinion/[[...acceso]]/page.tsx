import type { Metadata, Viewport } from 'next'
import FormularioOpinion from './FormularioOpinion'
import type { AccesoPublico, ContextoPublico } from '@/lib/voz-cliente/publico-validacion'

export const metadata: Metadata = {
    title: 'Tu opinión | Santa Catalina',
    description: 'Contanos cómo fue tu experiencia con Santa Catalina.',
    robots: { index: false, follow: false },
}

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
}

const preguntas = ['calidad', 'sabor', 'frescura', 'presentacion', 'precio_calidad', 'atencion', 'facilidad', 'puntualidad', 'exactitud']
const categorias = ['calidad_producto', 'sabor_producto', 'frescura_producto', 'presentacion_producto', 'producto_incorrecto', 'productos_faltantes', 'personalizacion_incorrecta', 'atencion_cliente', 'demora_entrega', 'demora_retiro', 'facilidad_compra', 'disponibilidad', 'precios', 'inocuidad', 'otros', 'ninguno']
const vistaPrevia: ContextoPublico = {
    tipo: 'libre', contextoFirmado: '', sucursales: [{ id: 'g', nombre: 'Gutiérrez' }, { id: 'v', nombre: 'Villa Elisa' }],
    sucursal: null, sucursalTexto: null, modalidad: null, canal: null, fechaCompra: null, referenciaPedido: null,
    tieneContactoPedido: false,
    preguntas: preguntas.map((codigo, i) => ({ id: `p-${i}`, codigo, texto: ({ precio_calidad: 'Relación precio-calidad', presentacion: 'Presentación', atencion: 'Atención al cliente', facilidad: 'Facilidad para realizar el pedido', puntualidad: 'Puntualidad de entrega o retiro', exactitud: 'Exactitud del pedido recibido', calidad: 'Calidad del producto' } as Record<string, string>)[codigo] ?? codigo[0].toUpperCase() + codigo.slice(1), tipo: 'ASPECTO', obligatoria: false, opciones: null, condiciones: null })),
    categorias: categorias.map((codigo, i) => ({ id: `c-${i}`, codigo, nombre: ({ calidad_producto: 'Calidad', sabor_producto: 'Sabor', frescura_producto: 'Frescura', presentacion_producto: 'Presentación', producto_incorrecto: 'Productos incorrectos', productos_faltantes: 'Productos faltantes', personalizacion_incorrecta: 'Personalización incorrecta', atencion_cliente: 'Atención al cliente', demora_entrega: 'Demora en la entrega', demora_retiro: 'Demora en el retiro', facilidad_compra: 'Facilidad para realizar el pedido', disponibilidad: 'Disponibilidad de productos', precios: 'Precio', inocuidad: 'Posible problema de seguridad alimentaria', otros: 'Otro inconveniente', ninguno: 'Nada, todo estuvo bien' } as Record<string, string>)[codigo], padreCodigo: null })),
}

export default async function OpinionPage({ params, searchParams }: {
    params: Promise<{ acceso?: string[] }>
    searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
    const partes = (await params).acceso ?? []
    const query = await searchParams
    const acceso: AccesoPublico | null = partes.length === 0 ? { tipo: 'libre' }
        : partes.length === 2 && partes[0] === 'i' ? { tipo: 'invitacion', token: partes[1] }
            : partes.length === 2 && partes[0] === 'e' ? { tipo: 'enlace', codigo: partes[1] } : null
    const preview = process.env.NODE_ENV !== 'production' && query.vista === '1'
    const paso = Number(query.paso ?? 1)
    const estado = typeof query.estado === 'string' ? query.estado : undefined
    return <FormularioOpinion acceso={acceso} vistaPrevia={preview ? vistaPrevia : undefined}
        pasoInicial={preview && Number.isInteger(paso) && paso >= 1 && paso <= 4 ? paso : 1}
        estadoInicial={preview ? estado : undefined} />
}
