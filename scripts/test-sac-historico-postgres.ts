import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma'
import { registrarSacHistorico } from '../lib/services/sac-historico.service'

async function main() {
    const url = new URL(process.env.DATABASE_URL || '')
    assert.equal(url.hostname, '127.0.0.1')
    assert.equal(url.pathname, '/sac_sintetico')
    assert.equal(await prisma.empleado.count(), 0)
    const admin = await prisma.empleado.create({ data: { nombre: 'Administrador sintético', rol: 'ADMIN' } })
    const cajero = await prisma.empleado.create({ data: { nombre: 'Operador no autorizado', rol: 'LOCAL' } })
    await prisma.saldoCaja.createMany({ data: [{ tipo: 'sac_f', saldo: 1000 }, { tipo: 'sac_v', saldo: 1000 }] })
    const filas = await Promise.all(Array.from({ length: 29 }, async (_, i) => ({
        empleadoId: (await prisma.empleado.create({ data: { nombre: 'Prueba ' + i, rol: 'PRODUCCION' } })).id,
        caja: i < 11 ? 'sac_f' : 'sac_v', centavos: 123, diasComputados: 184,
    })))
    const input = { operador: admin.id, anio: 2025, semestre: 2 as const, fechaPago: '2025-12-23', lote: 'sintetico', filas }
    await assert.rejects(registrarSacHistorico({ ...input, operador: cajero.id }), /administrador/)
    await prisma.$executeRawUnsafe(`ALTER TABLE movimientos_caja ADD CONSTRAINT ensayo_sac CHECK ("caja_origen" <> 'sac_v')`)
    await assert.rejects(registrarSacHistorico(input))
    assert.equal(await prisma.liquidacionSueldo.count(), 0)
    assert.equal(await prisma.movimientoCaja.count(), 0)
    assert.equal((await prisma.saldoCaja.findUniqueOrThrow({ where: { tipo: 'sac_f' } })).saldo, 1000)
    await prisma.$executeRawUnsafe('ALTER TABLE movimientos_caja DROP CONSTRAINT ensayo_sac')
    const doble = await Promise.allSettled([registrarSacHistorico(input), registrarSacHistorico(input)])
    assert.ok(doble.some(r => r.status === 'fulfilled' && r.value.creados === 29))
    assert.equal((await registrarSacHistorico(input)).creados, 0)
    assert.equal(await prisma.liquidacionSueldo.count(), 29)
    assert.equal(await prisma.liquidacionSueldo.count({ where: {
        tipo: 'SAC', AND: [{ desglose: { path: ['origen'], equals: 'SAC_PAGO_HISTORICO' } },
            { desglose: { path: ['fechaPago'], gte: '2025-12-23', lte: '2025-12-23' } }],
    } }), 29)
    assert.equal(await prisma.movimientoCaja.count(), 29)
    assert.equal(await prisma.auditoriaMovimientoCaja.count(), 29)
    assert.equal(Math.round((await prisma.saldoCaja.findUniqueOrThrow({ where: { tipo: 'sac_f' } })).saldo * 100), 98647)
    assert.equal(Math.round((await prisma.saldoCaja.findUniqueOrThrow({ where: { tipo: 'sac_v' } })).saldo * 100), 97786)
    await assert.rejects(registrarSacHistorico({ ...input, filas: [{ ...filas[0], centavos: 124 }, ...filas.slice(1)] }), /diferencias/)
    console.log('SAC: lote de 29, permisos, rollback, concurrencia, idempotencia, auditoría y saldos verificados.')
}

void main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
