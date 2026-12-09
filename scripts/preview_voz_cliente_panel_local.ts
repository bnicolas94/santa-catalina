import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { FORMULARIO_INICIAL_ID, inicializarVozCliente } from '@/lib/voz-cliente/inicial'
import { crearCaso, cambiarCaso } from '@/lib/voz-cliente/panel-casos'

const url = new URL(process.env.DATABASE_URL ?? '')
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/voz_cliente_test') throw new Error('Sólo se permite la base local voz_cliente_test.')
const clave = process.env.VOZ_PANEL_TEST_PASSWORD
if (!clave || clave.length < 12) throw new Error('Definí VOZ_PANEL_TEST_PASSWORD de al menos 12 caracteres para la vista local.')

async function main() {
    await inicializarVozCliente(prisma)
    const actor = await prisma.empleado.upsert({ where: { email: 'adminvoz@local.test' },
        create: { nombre: 'Admin', apellido: 'Prueba local', email: 'adminvoz@local.test', password: await bcrypt.hash(clave!, 10), rol: 'ADMIN', activo: true },
        update: { password: await bcrypt.hash(clave!, 10), activo: true } })
    const rolVisor = await prisma.rolEmpleado.upsert({ where: { nombre: 'VISOR_VOZ_TEST' },
        create: { nombre: 'VISOR_VOZ_TEST', permisoVozVer: true }, update: { permisoVozVer: true } })
    await prisma.empleado.upsert({ where: { email: 'visorvoz@local.test' },
        create: { nombre: 'Visor', apellido: 'Prueba local', email: 'visorvoz@local.test', password: await bcrypt.hash(clave!, 10), rol: 'VISOR_VOZ_TEST', rolId: rolVisor.id, activo: true },
        update: { password: await bcrypt.hash(clave!, 10), rolId: rolVisor.id, activo: true } })
    const sedes = []
    for (const nombre of ['Gutiérrez', 'Villa Elisa']) sedes.push(await prisma.ubicacion.upsert({ where: { nombre }, create: { nombre, tipo: 'LOCAL' }, update: {} }))
    const categorias = await prisma.vozCategoria.findMany({ where: { formularioId: FORMULARIO_INICIAL_ID, codigo: { in: ['inocuidad', 'demora_entrega', 'sabor_producto'] } } })
    const categoria = (codigo: string) => categorias.find(c => c.codigo === codigo)!.id
    const pedidos = await prisma.vozPedidoExterno.upsert({ where: { spreadsheetId_hoja_externalId: { spreadsheetId: 'LOCAL-PANEL', hoja: 'Pedidos_online', externalId: 'TEST-2026-001' } },
        create: { spreadsheetId: 'LOCAL-PANEL', hoja: 'Pedidos_online', externalId: 'TEST-2026-001', fechaCompra: '2026-12-08', fechaEntrega: '2026-12-09',
            ubicacionId: sedes[0].id, ubicacionTexto: sedes[0].nombre, modalidad: 'Delivery', canal: 'Online', productos: ['Sándwich de prueba', 'Bebida de prueba'],
            nombreCliente: 'Cliente de prueba', telefonoCliente: '+54 11 0000 0000', estadoFuente: 'Entregado' }, update: {} })
    const datos = [
        { n: 1, sede: sedes[0].id, estrellas: 2, tipo: 'VINCULADA' as const, modalidad: 'DELIVERY', comentario: 'La entrega llegó más tarde de lo previsto.', motivo: 'demora_entrega', pedidoExternoId: pedidos.id, contacto: true },
        { n: 2, sede: sedes[1].id, estrellas: 5, tipo: 'LIBRE' as const, modalidad: 'RETIRO', comentario: 'Todo muy rico y la atención fue excelente.', motivo: null, pedidoExternoId: null, contacto: false },
        { n: 3, sede: sedes[0].id, estrellas: 1, tipo: 'LIBRE' as const, modalidad: 'DELIVERY', comentario: 'Posible problema con la comida; requiere revisión urgente.', motivo: 'inocuidad', pedidoExternoId: null, contacto: false },
        { n: 4, sede: sedes[1].id, estrellas: 4, tipo: 'LIBRE' as const, modalidad: 'RETIRO', comentario: 'Buen sabor, aunque podría mejorar la presentación.', motivo: 'sabor_producto', pedidoExternoId: null, contacto: false },
        { n: 5, sede: sedes[1].id, estrellas: 4, tipo: 'LIBRE' as const, modalidad: 'RETIRO', comentario: '=HYPERLINK("https://invalid.test")', motivo: null, pedidoExternoId: null, contacto: false },
    ]
    for (const d of datos) {
        const hash = createHash('sha256').update(`voz-panel-local-${d.n}`).digest('hex')
        const opinion = await prisma.vozOpinion.upsert({ where: { envioClaveHash: hash }, update: {}, create: {
            envioClaveHash: hash, formularioId: FORMULARIO_INICIAL_ID, ubicacionId: d.sede, tipo: d.tipo, modalidad: d.modalidad,
            pedidoExternoId: d.pedidoExternoId, calificacion: d.estrellas, comentario: d.comentario,
            recompra: d.estrellas >= 4 ? 'SI' : d.estrellas === 2 ? 'TAL_VEZ' : 'NO', prioridad: d.motivo === 'inocuidad' ? 'CRITICA' : d.estrellas <= 2 ? 'ALTA' : 'BAJA',
            riesgoAlimentario: d.motivo === 'inocuidad', deseaContacto: d.contacto, usarContactoPedido: d.contacto,
            categorias: d.motivo ? { create: { categoriaId: categoria(d.motivo) } } : undefined,
        } })
        if (d.n === 1 && !(await prisma.vozCaso.findUnique({ where: { opinionId: opinion.id } }))) {
            const caso = await crearCaso(opinion.id, actor.id)
            await cambiarCaso(caso.id, { version: 1, estado: 'EN_GESTION', responsableId: actor.id, inconveniente: 'Demora en la entrega fotografiada', observacionInterna: 'Revisar logística.' }, actor.id)
        }
    }
    console.log('Vista local: http://127.0.0.1:3000/voz-cliente')
    console.log('Usuarios de prueba: adminvoz@local.test y visorvoz@local.test (contraseña desde VOZ_PANEL_TEST_PASSWORD).')
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
