import { randomBytes } from 'node:crypto'
import { prisma } from '../lib/prisma'
import { inicializarVozCliente } from '../lib/voz-cliente/inicial'
import { crearInvitacionParaPedido } from '../lib/voz-cliente/invitaciones'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('Definí DATABASE_URL para una base PostgreSQL local de prueba.')
const url = new URL(databaseUrl)
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/voz_cliente_test') {
    throw new Error('Este script sólo funciona con la base local voz_cliente_test.')
}

async function main() {
    await inicializarVozCliente(prisma)
    const nombres = ['Gutiérrez', 'Villa Elisa']
    const sedes = []
    for (const nombre of nombres) {
        sedes.push(await prisma.ubicacion.upsert({ where: { nombre }, create: { nombre, tipo: 'LOCAL' }, update: { activo: true } }))
    }
    const general = await prisma.vozConfiguracion.findUniqueOrThrow({ where: { clave: 'general' } })
    const valor = general.valor as Record<string, unknown>
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: {
        ...valor, formularioLibreHabilitado: true, formularioVinculadoHabilitado: true,
        sucursalesHabilitadas: sedes.map(s => s.id),
    } } })
    const referencia = `LOCAL-TEST-${Date.now()}`
    const invitacion = await crearInvitacionParaPedido({ spreadsheetId: 'sheet-local-de-prueba', hoja: 'Pedidos_online', externalId: referencia,
        estadoFuente: 'Entregado', fechaCompra: '2026-12-08', ubicacionId: sedes[0].id, ubicacionTexto: sedes[0].nombre,
        modalidad: 'Delivery', canal: 'Online', nombreCliente: 'Cliente de prueba', telefonoCliente: '+54 11 0000 0000',
        productos: ['Sándwich de prueba'] }, 'PRUEBA_LOCAL', 7)
    const codigo = randomBytes(16).toString('hex')
    await prisma.vozEnlaceGeneral.create({ data: { codigo, ubicacionId: sedes[1].id, creadoPorId: 'PRUEBA_LOCAL' } })
    console.log('Enlaces de prueba (sólo base local):')
    console.log('Libre:      http://localhost:3000/opinion')
    console.log(`Vinculada:  http://localhost:3000/opinion/i/${invitacion.token}`)
    console.log(`Sede/QR:    http://localhost:3000/opinion/e/${codigo}`)
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
