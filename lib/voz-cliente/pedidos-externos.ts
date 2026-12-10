import { createHash, createHmac } from 'node:crypto'
import * as XLSX from 'xlsx'
import { diaArgentinaSheet, normalizarTexto, parsearFechaArgentina, parsearFechaEntregaArgentina } from '@/lib/google-sheets-caja'
import { interpretarLineasPaquetes } from '@/lib/reportes/pedidos-online'
import { normalizarModalidad } from './publico-validacion'
import { fechaArgentina, VozClienteError } from './reglas'

export type FuentePedidos = { spreadsheetId: string; hoja: string; gid: string }
export type ReferenciaPedido = Pick<FuentePedidos, 'spreadsheetId' | 'hoja'> & { externalId: string }

export function leerPedidos(csv: string, fuente: FuentePedidos) {
    const cabeceraCsv = csv.split(/\r?\n/, 1)[0]
    const separador = cabeceraCsv.includes(';') && !cabeceraCsv.includes(',') ? ';' : ','
    // SheetJS necesita una segunda línea para reconocer un CSV que sólo trae encabezados.
    const contenido = /\r?\n/.test(csv.trimEnd()) ? csv : csv.trimEnd() + '\n' + separador
    const libro = XLSX.read(contenido, { type: 'string', raw: true, FS: separador })
    const [primera] = libro.SheetNames
    const [cabecera = [], ...filas] = primera
        ? XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[primera], { header: 1, defval: '', raw: true }) : []
    const columnas = cabecera.map(c => normalizarTexto(c).replace(/[^a-z0-9]/g, ''))
    for (const campo of ['id', 'fechahora']) {
        if (columnas.filter(c => c === campo).length !== 1) throw new Error('Formato de hoja inválido.')
    }
    let sinIdentificador = 0
    const pedidos = filas.flatMap(fila => {
        const tomar = (...claves: string[]) => claves.map(c => String(fila[columnas.indexOf(c)] ?? '').trim()).find(Boolean) ?? ''
        const externalId = tomar('id')
        if (!externalId || externalId.length > 150) {
            if (fila.some(Boolean)) sinIdentificador++
            return []
        }
        const producto = tomar('producto')
        const cantidadTexto = tomar('cantidad')
        const cantidad = /^\d+$/.test(cantidadTexto) && Number.isSafeInteger(Number(cantidadTexto)) ? Number(cantidadTexto) : null
        const nombre = [tomar('nombre', 'cliente'), tomar('apellido')].filter(Boolean).join(' ')
        const telefono = tomar('telefono')
        const modalidad = normalizarModalidad(tomar('modalidad'))
        const ubicacionTexto = tomar('ubicacion') || null
        const datos = {
            spreadsheetId: fuente.spreadsheetId, hoja: fuente.hoja, externalId,
            fechaCompra: diaArgentinaSheet(parsearFechaArgentina(tomar('fechahora'))) ?? null,
            fechaEntrega: diaArgentinaSheet(parsearFechaEntregaArgentina(tomar('fechaentrega'))) ?? null,
            ubicacionTexto, modalidad, canal: tomar('canal') || null,
            productos: { texto: producto || null, cantidad, lineas: interpretarLineasPaquetes(producto, cantidadTexto) },
            estadoFuente: tomar('estado') || null,
        }
        return [{ ...datos, nombre, telefono, huellaFuente: createHash('sha256').update(JSON.stringify(datos)).digest('hex') }]
    })
    return { pedidos, sinIdentificador }
}

export type PedidoLeido = ReturnType<typeof leerPedidos>['pedidos'][number]

export function validarConsultaPedidos(input: Record<string, unknown>) {
    const desde = fechaArgentina(input.desde, 'Desde')
    const hasta = fechaArgentina(input.hasta, 'Hasta')
    const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000
    if (dias < 0 || dias >= 31) throw new VozClienteError('Elegí un período de hasta 31 días.')
    const texto = (campo: string) => {
        const valor = input[campo]
        if (valor == null) return ''
        if (typeof valor !== 'string' || valor.length > 150) throw new VozClienteError('Filtro inválido.')
        return valor.trim()
    }
    const entero = (campo: string, defecto: number, max: number) => {
        const valor = input[campo] ?? defecto
        if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 1 || valor > max) throw new VozClienteError('Paginación inválida.')
        return valor
    }
    const modalidad = texto('modalidad')
    if (modalidad && modalidad !== 'RETIRO' && modalidad !== 'DELIVERY') throw new VozClienteError('Modalidad inválida.')
    const campoFecha = texto('campoFecha') || 'compra'
    if (campoFecha !== 'compra' && campoFecha !== 'entrega') throw new VozClienteError('Tipo de fecha inválido.')
    return { desde, hasta, campoFecha, modalidad, sucursal: texto('sucursal'), referencia: texto('referencia'),
        canal: texto('canal'), contacto: texto('contacto'), pagina: entero('pagina', 1, 10000), limite: entero('limite', 25, 100) }
}

export function versionPedido(p: PedidoLeido) {
    const secreto = process.env.VOZ_PEDIDOS_SECRET || process.env.NEXTAUTH_SECRET
    if (!secreto) throw new VozClienteError('Falta configurar la firma de selección.', 503)
    return createHmac('sha256', secreto).update(JSON.stringify(['voz-pedido-v1', p.huellaFuente, p.nombre, p.telefono])).digest('hex')
}

export function motivoPedido(p: PedidoLeido, parcial: boolean, repetido: boolean) {
    if (parcial) return 'FUENTE_INDISPONIBLE'
    if (repetido) return 'ID_AMBIGUO'
    if (!p.fechaCompra) return 'FECHA_INVALIDA'
    const estado = normalizarTexto(p.estadoFuente)
    if (/^cancelad|^anulad/.test(estado)) return 'PEDIDO_CANCELADO'
    if (estado && !['entregado', 'sin estado', 'desconocido'].includes(estado)) return 'ESTADO_NO_ENTREGADO'
    return null
}

export function marcarAmbiguedades(pedidos: PedidoLeido[], parcial: boolean) {
    const frecuencias = new Map<string, number>()
    for (const p of pedidos) frecuencias.set(p.externalId, (frecuencias.get(p.externalId) ?? 0) + 1)
    return pedidos.map(p => {
        const bloqueo = motivoPedido(p, parcial, frecuencias.get(p.externalId) !== 1)
        return { ...p, vinculable: !bloqueo, bloqueo }
    })
}

export function consultarPedidos(pedidos: PedidoLeido[], filtros: ReturnType<typeof validarConsultaPedidos>, parcial: boolean) {
    const { desde, hasta, campoFecha, modalidad, sucursal, referencia, canal, contacto, pagina, limite } = filtros
    const coincidencias = marcarAmbiguedades(pedidos, parcial).filter(p => {
        const fecha = campoFecha === 'compra' ? p.fechaCompra : p.fechaEntrega
        const digitos = contacto.replace(/\D/g, '')
        return fecha && fecha >= desde && fecha <= hasta
            && (!modalidad || p.modalidad === modalidad)
            && (!sucursal || normalizarTexto(p.ubicacionTexto) === normalizarTexto(sucursal))
            && (!referencia || p.externalId === referencia)
            && (!canal || normalizarTexto(p.canal) === normalizarTexto(canal))
            && (!contacto || normalizarTexto(p.nombre).includes(normalizarTexto(contacto))
                || (digitos.length >= 4 && p.telefono.replace(/\D/g, '').includes(digitos)))
    })
    coincidencias.sort((a, b) => (b.fechaCompra ?? '').localeCompare(a.fechaCompra ?? '')
        || a.hoja.localeCompare(b.hoja) || a.externalId.localeCompare(b.externalId) || a.huellaFuente.localeCompare(b.huellaFuente))
    return { pagina, limite, total: coincidencias.length,
        pedidos: coincidencias.slice((pagina - 1) * limite, pagina * limite).map(p => ({
            spreadsheetId: p.spreadsheetId, hoja: p.hoja, externalId: p.externalId, fechaCompra: p.fechaCompra,
            fechaEntrega: p.fechaEntrega, ubicacionFuente: p.ubicacionTexto, sucursalComercial: null,
            sucursalRetiro: null, ubicacionProduccion: null, modalidad: p.modalidad, canal: p.canal,
            productos: p.productos, estadoFuente: p.estadoFuente, vinculable: p.vinculable, bloqueo: p.bloqueo, version: p.vinculable ? versionPedido(p) : null,
        })) }
}

export function datosFotografia(p: PedidoLeido, fotografiadoAt: Date) {
    return {
        spreadsheetId: p.spreadsheetId, hoja: p.hoja, externalId: p.externalId, fechaCompra: p.fechaCompra,
        fechaEntrega: p.fechaEntrega, ubicacionTexto: p.ubicacionTexto, modalidad: p.modalidad, canal: p.canal,
        productos: p.productos, estadoFuente: p.estadoFuente, huellaFuente: p.huellaFuente, fotografiadoAt,
    }
}
