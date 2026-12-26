import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { parse } from 'dotenv'

async function main() {
    const configurada = parse(readFileSync('.env')).DATABASE_URL
    if (!configurada || !/railway|rlwy/i.test(new URL(configurada).hostname)) throw new Error('Destino Railway no verificado.')
    process.env.DATABASE_URL = configurada
    const { prisma } = await import('../lib/prisma')
    const { registrarSacHistorico } = await import('../lib/services/sac-historico.service')
    try {
        const input = JSON.parse(readFileSync(0, 'utf8')) as Parameters<typeof registrarSacHistorico>[0] & {
            cuenta: string; cantidad: number; totales: Record<string, number>; respaldo: string
        }
        if (process.argv[2] !== '--aplicar-lote-verificado' || !input.respaldo || !input.cuenta || input.filas.length !== input.cantidad) {
            throw new Error('Se requieren manifiesto verificado y referencia de respaldo.')
        }
        if (input.respaldo !== basename(input.respaldo) || !/^backup_pre_migracion_[\dTZ-]+\.json$/.test(input.respaldo)) {
            throw new Error('La referencia del respaldo no es válida.')
        }
        const respaldo = JSON.parse(readFileSync(join('backups', input.respaldo), 'utf8'))
        if (respaldo._metadata?.consistente !== true || !Array.isArray(respaldo.datos?.liquidaciones_sueldos)
            || !Array.isArray(respaldo.datos?.movimientos_caja) || !Array.isArray(respaldo.datos?.saldos_caja)) {
            throw new Error('El respaldo no contiene las tablas a conciliar.')
        }
        const totales = new Map<string, number>()
        for (const fila of input.filas) totales.set(fila.caja, (totales.get(fila.caja) || 0) + fila.centavos)
        if (totales.size !== Object.keys(input.totales).length || [...totales].some(([k, v]) => input.totales[k] !== v)) {
            throw new Error('Los totales de control no concilian.')
        }
        const operador = await prisma.empleado.findUnique({ where: { email: input.cuenta }, select: { id: true } })
        if (!operador) throw new Error('El operador indicado no existe.')
        const resultado = await registrarSacHistorico({ ...input, operador: operador.id })
        console.log(JSON.stringify({ creados: resultado.creados, conciliados: resultado.movimientos.length, totales: input.totales }))
    } finally {
        await prisma.$disconnect()
    }
}

void main().catch(error => {
    console.error(error instanceof Error && error.name === 'Error' ? error.message : 'Error de base de datos; verificar antes de reintentar.')
    process.exitCode = 1
})
