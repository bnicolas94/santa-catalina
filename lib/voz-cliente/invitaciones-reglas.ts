import { isDeepStrictEqual } from 'node:util'

export function fotografiaCoincide(
    anterior: { huellaFuente: string | null },
    actual: { huellaFuente: string | null },
    datosAnteriores: unknown,
    datosActuales: unknown,
) {
    return !!anterior.huellaFuente && anterior.huellaFuente === actual.huellaFuente
        && isDeepStrictEqual(datosAnteriores, datosActuales)
}

export function ubicacionInequivoca(coincidencias: { ubicacionId: string }[]) {
    return coincidencias.length === 1 ? coincidencias[0].ubicacionId : null
}

export function telefonoManual(telefono: string, rol: string | undefined, habilitado: boolean, autorizado: boolean) {
    const digitos = telefono.replace(/[\s()+.-]/g, '')
    return rol === 'ADMIN' && habilitado && autorizado && /^549[1-9]\d{9}$/.test(digitos) ? digitos : null
}
