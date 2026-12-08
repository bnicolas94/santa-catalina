export const CICLOS_ROL = ['DIARIO', 'SEMANAL', 'MENSUAL'] as const

export type CicloRol = typeof CICLOS_ROL[number]

export interface RolEmpleadoInput {
    nombre?: unknown
    descripcion?: unknown
    color?: unknown
    permisoDashboard?: unknown
    permisoStock?: unknown
    permisoCaja?: unknown
    permisoPersonal?: unknown
    permisoProduccion?: unknown
    permisoPantallaProduccion?: unknown
    permisoCostos?: unknown
    permisoCompras?: unknown
    permisoClientes?: unknown
    permisoPedidos?: unknown
    permisoLogistica?: unknown
    permisoFlota?: unknown
    permisoReportes?: unknown
    permisoDiarioErrores?: unknown
    permisoAtencion?: unknown
    permisoAtencionAdmin?: unknown
    permisoVozVer?: unknown
    permisoVozCasos?: unknown
    permisoVozOportunidades?: unknown
    permisoVozEstadisticas?: unknown
    permisoVozInvitaciones?: unknown
    permisoVozConfiguracion?: unknown
    limitarCajas?: unknown
    cajasPermitidas?: unknown
    jornal?: unknown
    valorHoraExtra?: unknown
    horasTrabajoDiarias?: unknown
    cicloPago?: unknown
}

export class RolEmpleadoValidationError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'RolEmpleadoValidationError'
    }
}

export function normalizarCajasPermitidas(value: unknown): string[] {
    if (value === undefined) return []
    if (!Array.isArray(value)) throw new RolEmpleadoValidationError('La selección de cajas no es válida.')
    const ids = value.map(item => String(item || '').trim())
    if (ids.some(id => !id)) throw new RolEmpleadoValidationError('La selección contiene una caja inválida.')
    if (new Set(ids).size !== ids.length) throw new RolEmpleadoValidationError('Hay cajas repetidas en la selección.')
    if (ids.length > 100) throw new RolEmpleadoValidationError('La selección de cajas supera el máximo permitido.')
    return ids
}

function montoNoNegativo(value: unknown, field: string): number {
    const parsed = Number(value ?? 0)
    if (!Number.isFinite(parsed) || parsed < 0) throw new RolEmpleadoValidationError(`${field} debe ser un importe válido mayor o igual a cero.`)
    return Math.round(parsed * 100) / 100
}

function horasEsperadas(value: unknown): number {
    const parsed = Number(value ?? 8)
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 24) {
        throw new RolEmpleadoValidationError('Las horas esperadas deben ser mayores a cero y no superar las 24 horas.')
    }
    return Math.round(parsed * 60) / 60
}

export function normalizarRolEmpleado(input: RolEmpleadoInput) {
    const nombre = String(input.nombre || '').trim().toUpperCase().replace(/\s+/g, '_')
    if (nombre.length < 2) throw new RolEmpleadoValidationError('El nombre del tipo de empleado debe tener al menos 2 caracteres.')
    if (nombre.length > 40) throw new RolEmpleadoValidationError('El nombre del tipo de empleado no puede superar los 40 caracteres.')

    const cicloPago = String(input.cicloPago || 'SEMANAL').toUpperCase()
    if (!CICLOS_ROL.includes(cicloPago as CicloRol)) throw new RolEmpleadoValidationError('El período salarial seleccionado no es válido.')

    const color = String(input.color || '#9b1c31').trim().toLowerCase()
    if (!/^#[0-9a-f]{6}$/.test(color)) throw new RolEmpleadoValidationError('El color del tipo de empleado no es válido.')

    const descripcion = String(input.descripcion || '').trim()
    return {
        nombre,
        descripcion: descripcion || null,
        color,
        permisoDashboard: input.permisoDashboard === true,
        permisoStock: input.permisoStock === true,
        permisoCaja: input.permisoCaja === true,
        permisoPersonal: input.permisoPersonal === true,
        permisoProduccion: input.permisoProduccion === true,
        permisoPantallaProduccion: input.permisoPantallaProduccion === true,
        permisoCostos: input.permisoCostos === true,
        permisoCompras: input.permisoCompras === true,
        permisoClientes: input.permisoClientes === true,
        permisoPedidos: input.permisoPedidos === true,
        permisoLogistica: input.permisoLogistica === true,
        permisoFlota: input.permisoFlota === true,
        permisoReportes: input.permisoReportes === true,
        permisoDiarioErrores: input.permisoDiarioErrores === true,
        permisoAtencion: input.permisoAtencion === true,
        permisoAtencionAdmin: input.permisoAtencionAdmin === true,
        permisoVozVer: input.permisoVozVer === true,
        permisoVozCasos: input.permisoVozCasos === true,
        permisoVozOportunidades: input.permisoVozOportunidades === true,
        permisoVozEstadisticas: input.permisoVozEstadisticas === true,
        permisoVozInvitaciones: input.permisoVozInvitaciones === true,
        permisoVozConfiguracion: input.permisoVozConfiguracion === true,
        limitarCajas: input.limitarCajas === true,
        jornal: montoNoNegativo(input.jornal, 'El monto base'),
        valorHoraExtra: montoNoNegativo(input.valorHoraExtra, 'El valor de hora extra'),
        horasTrabajoDiarias: horasEsperadas(input.horasTrabajoDiarias),
        cicloPago: cicloPago as CicloRol,
    }
}
