import { createHash, randomBytes } from 'node:crypto'
import { rangoDiaArgentinaSheet } from '@/lib/google-sheets-caja'

export class VozClienteError extends Error {
    constructor(message: string, public status = 400) { super(message) }
}

export const ESTADOS_CASO = ['NUEVA', 'REVISADA', 'PENDIENTE_CONTACTO', 'EN_GESTION', 'RESUELTA', 'CERRADA_SIN_INTERVENCION'] as const
export const ESTADOS_OPORTUNIDAD = ['DETECTADA', 'EN_ANALISIS', 'ACCION_PLANIFICADA', 'EN_EJECUCION', 'EN_SEGUIMIENTO', 'CERRADA'] as const
export const PRIORIDADES = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'] as const
export const REGLAS_PRIORIDAD_INICIAL = {
    categoriasCriticas: ['inocuidad'],
    palabrasCriticas: ['cuerpo extrano', 'intoxicacion', 'alergia', 'riesgo para la salud'],
    categoriasAltas: ['producto_incorrecto', 'productos_faltantes'],
    categoriasMedias: ['demora_entrega', 'demora_retiro', 'atencion_cliente'],
}
export type ReglasPrioridad = typeof REGLAS_PRIORIDAD_INICIAL

export function objeto(input: unknown): Record<string, unknown> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new VozClienteError('Datos inválidos.')
    return input as Record<string, unknown>
}

export function texto(input: unknown, campo: string, max: number, obligatorio = true): string {
    if (!obligatorio && (input === null || input === undefined || input === '')) return ''
    if (typeof input !== 'string') throw new VozClienteError(`${campo}: ingresá un texto válido.`)
    const valor = input.trim()
    if ((obligatorio && !valor) || valor.length > max) throw new VozClienteError(`${campo}: longitud inválida.`)
    return valor
}

export function fechaArgentina(input: unknown, campo: string): string {
    const valor = texto(input, campo, 10)
    try { rangoDiaArgentinaSheet(valor) } catch { throw new VozClienteError(`${campo}: fecha inválida.`) }
    return valor
}

export function tokenNuevo(): string { return randomBytes(32).toString('hex') }
export function tokenValido(token: unknown): token is string { return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) }
export function hashToken(token: string): string { return createHash('sha256').update(token).digest('hex') }

export function estadoInvitacion(invitacion: { venceAt: Date; enviadaAt: Date | null; respondidaAt: Date | null; revocadaAt: Date | null }, ahora = new Date()) {
    if (invitacion.revocadaAt) return 'REVOCADA'
    if (invitacion.respondidaAt) return 'RESPONDIDA'
    if (invitacion.venceAt <= ahora) return 'VENCIDA'
    return invitacion.enviadaAt ? 'ENVIADA' : 'GENERADA'
}

export function prioridadInicial(calificacion: number, categorias: string[], comentario = '', reglas: ReglasPrioridad = REGLAS_PRIORIDAD_INICIAL): typeof PRIORIDADES[number] {
    const textoNormalizado = comentario.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    if (categorias.some(c => reglas.categoriasCriticas.includes(c)) || reglas.palabrasCriticas.some(palabra => textoNormalizado.includes(palabra.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()))) return 'CRITICA'
    if (calificacion === 1 || categorias.some(c => reglas.categoriasAltas.includes(c))) return 'ALTA'
    if (calificacion <= 3 || categorias.some(c => reglas.categoriasMedias.includes(c))) return 'MEDIA'
    return 'BAJA'
}

export function posibleRiesgoAlimentario(categorias: string[], comentario = ''): boolean {
    const normalizado = comentario.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    return categorias.includes('inocuidad') || ['cuerpo extrano', 'intoxicacion', 'alergia', 'riesgo para la salud']
        .some(palabra => normalizado.includes(palabra))
}

export function validarReferenciaPedido(input: unknown) {
    const data = objeto(input)
    return {
        spreadsheetId: texto(data.spreadsheetId, 'Spreadsheet', 150),
        hoja: texto(data.hoja, 'Hoja', 80),
        externalId: texto(data.externalId, 'ID externo', 150),
        fechaCompra: data.fechaCompra ? fechaArgentina(data.fechaCompra, 'Fecha de compra') : null,
        fechaEntrega: data.fechaEntrega ? fechaArgentina(data.fechaEntrega, 'Fecha de entrega') : null,
        ubicacionId: texto(data.ubicacionId, 'Sede', 100, false) || null,
        ubicacionTexto: texto(data.ubicacionTexto, 'Ubicación', 150, false) || null,
        modalidad: texto(data.modalidad, 'Modalidad', 80, false) || null,
        canal: texto(data.canal, 'Canal', 80, false) || null,
        estadoFuente: texto(data.estadoFuente, 'Estado', 80, false) || null,
        nombreCliente: texto(data.nombreCliente, 'Cliente', 150, false) || null,
        telefonoCliente: texto(data.telefonoCliente, 'Teléfono', 50, false) || null,
        huellaFuente: texto(data.huellaFuente, 'Huella', 64, false) || null,
        productos: Array.isArray(data.productos) ? data.productos.slice(0, 50).map(x => texto(x, 'Producto', 200)) : [],
    }
}

export function validarConfiguracion(input: unknown) {
    const data = objeto(input)
    const entero = (campo: string, min: number, max: number) => {
        const valor = data[campo]
        if (!Number.isSafeInteger(valor) || Number(valor) < min || Number(valor) > max) throw new VozClienteError(`${campo}: valor inválido.`)
        return Number(valor)
    }
    if (typeof data.formularioLibreHabilitado !== 'boolean' || typeof data.formularioVinculadoHabilitado !== 'boolean') throw new VozClienteError('Indicá qué formularios están habilitados.')
    if (!Array.isArray(data.sucursalesHabilitadas) || data.sucursalesHabilitadas.length > 100 ||
        data.sucursalesHabilitadas.some(id => typeof id !== 'string' || !id.trim() || id.length > 100) ||
        new Set(data.sucursalesHabilitadas).size !== data.sucursalesHabilitadas.length) throw new VozClienteError('Sucursales habilitadas inválidas.')
    const reglas = objeto(data.reglasPrioridad)
    const lista = (clave: keyof ReglasPrioridad) => {
        const valores = reglas[clave]
        if (!Array.isArray(valores) || valores.length > 30 || valores.some(v => typeof v !== 'string' || !v.trim() || v.length > 100)) throw new VozClienteError('Reglas de prioridad inválidas.')
        return valores as string[]
    }
    return {
        formularioLibreHabilitado: data.formularioLibreHabilitado,
        formularioVinculadoHabilitado: data.formularioVinculadoHabilitado,
        vigenciaEnlaceDias: entero('vigenciaEnlaceDias', 1, 30),
        recurrenciaCasos: entero('recurrenciaCasos', 2, 100),
        recurrenciaDias: entero('recurrenciaDias', 1, 90),
        recurrenciaDimensiones: (() => { const v = data.recurrenciaDimensiones ?? ['GENERAL', 'SUCURSAL', 'MODALIDAD', 'CANAL']; if (!Array.isArray(v) || !v.length || v.length > 6 || v.some(x => !['GENERAL', 'SUCURSAL', 'MODALIDAD', 'CANAL', 'PRODUCTO'].includes(x)) || new Set(v).size !== v.length) throw new VozClienteError('Dimensiones inválidas.'); return v as string[] })(),
        aspectosDisconformidad: (() => { const v = data.aspectosDisconformidad ?? ['calidad', 'sabor', 'frescura', 'presentacion', 'precio_calidad', 'atencion', 'facilidad', 'puntualidad', 'exactitud']; if (!Array.isArray(v) || v.length > 30 || v.some(x => typeof x !== 'string' || !/^[a-z0-9_]{1,80}$/.test(x)) || new Set(v).size !== v.length) throw new VozClienteError('Aspectos inválidos.'); return v as string[] })(),
        seguimientoDias: data.seguimientoDias === undefined ? 14 : entero('seguimientoDias', 1, 180),
        muestraMinima: data.muestraMinima === undefined ? 20 : entero('muestraMinima', 1, 10000),
        frecuenciaDeteccionMinutos: data.frecuenciaDeteccionMinutos === undefined ? 60 : entero('frecuenciaDeteccionMinutos', 5, 1440),
        reincidenciaDias: data.reincidenciaDias === undefined ? 7 : entero('reincidenciaDias', 1, 90),
        accionesProximasDias: data.accionesProximasDias === undefined ? 3 : entero('accionesProximasDias', 1, 30),
        plazosPrioridadHoras: (() => { const v = objeto(data.plazosPrioridadHoras ?? { BAJA: 168, MEDIA: 72, ALTA: 24, CRITICA: 4 }); const out: Record<string, number> = {}; for (const k of PRIORIDADES) { if (!Number.isSafeInteger(v[k]) || Number(v[k]) < 1 || Number(v[k]) > 720) throw new VozClienteError('Plazos de prioridad inválidos.'); out[k] = Number(v[k]) } return out })(),
        plazoResolucionHoras: entero('plazoResolucionHoras', 1, 720),
        umbralAlertaEstrellas: entero('umbralAlertaEstrellas', 1, 5),
        sucursalesHabilitadas: data.sucursalesHabilitadas as string[],
        reglasPrioridad: {
            categoriasCriticas: lista('categoriasCriticas'), palabrasCriticas: lista('palabrasCriticas'),
            categoriasAltas: lista('categoriasAltas'), categoriasMedias: lista('categoriasMedias'),
        },
    }
}
