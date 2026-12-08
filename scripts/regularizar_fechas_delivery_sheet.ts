import 'dotenv/config'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { diaArgentinaSheet, parsearCsvSheetCaja, type FilaSheetCaja } from '@/lib/google-sheets-caja'
import { descargarHoja, obtenerConfiguracionSheetCaja } from '@/lib/services/google-sheets-caja.service'

// Vista previa: npx tsx scripts/regularizar_fechas_delivery_sheet.ts
// Aplicar después de npm run db:backup: npx tsx scripts/regularizar_fechas_delivery_sheet.ts --apply
const aplicar = process.argv.includes('--apply')

type Registro = Awaited<ReturnType<typeof prisma.movimientoSheetCaja.findMany<{ include: { movimientoCaja: true } }>>>[number]
type Candidato = { hoja: string; fila: FilaSheetCaja; registro: Registro }

function fotoMovimiento(movimiento: NonNullable<Registro['movimientoCaja']>, fecha: Date) {
    return {
        tipo: movimiento.tipo, concepto: movimiento.concepto, monto: movimiento.monto,
        medioPago: movimiento.medioPago, cajaOrigen: movimiento.cajaOrigen,
        descripcion: movimiento.descripcion, fecha: fecha.toISOString(), estado: movimiento.estado,
    }
}

function elegible(candidato: Candidato) {
    const { fila, registro } = candidato
    const movimiento = registro.movimientoCaja
    return Boolean(
        fila.fechaEntrega && movimiento && registro.estadoProcesamiento === 'REGISTRADO' &&
        registro.huellaFinanciera === fila.huellaFinanciera && registro.estadoFuente === 'entregado' &&
        fila.estadoClave === 'entregado' && registro.modalidad.toLocaleLowerCase('es-AR') === 'delivery' &&
        movimiento.estado === 'activo' && movimiento.tipo === 'ingreso' &&
        movimiento.medioPago === fila.pagoClave &&
        Math.round(movimiento.monto * 100) === Math.round(fila.precio * 100) &&
        diaArgentinaSheet(movimiento.fecha) === diaArgentinaSheet(registro.fechaExterna) &&
        diaArgentinaSheet(movimiento.fecha) !== diaArgentinaSheet(fila.fechaEntrega),
    )
}

async function main() {
    const config = await obtenerConfiguracionSheetCaja()
    const candidatos: Candidato[] = []
    let duplicados = 0
    for (const hoja of config.hojas) {
        const filas = parsearCsvSheetCaja(await descargarHoja(config.spreadsheetId, hoja.gid))
            .filter(fila => fila.modalidadClave === 'delivery' && fila.fechaEntrega)
        const conteo = new Map<string, number>()
        for (const fila of filas) conteo.set(fila.externalId, (conteo.get(fila.externalId) ?? 0) + 1)
        duplicados += [...conteo.values()].filter(total => total > 1).length
        const unicas = filas.filter(fila => conteo.get(fila.externalId) === 1)
        for (let i = 0; i < unicas.length; i += 500) {
            const bloque = unicas.slice(i, i + 500)
            const registros = await prisma.movimientoSheetCaja.findMany({
                where: { spreadsheetId: config.spreadsheetId, hoja: hoja.nombre, externalId: { in: bloque.map(fila => fila.externalId) } },
                include: { movimientoCaja: true },
            })
            const porId = new Map(registros.map(registro => [registro.externalId, registro]))
            for (const fila of bloque) {
                const registro = porId.get(fila.externalId)
                if (registro) candidatos.push({ hoja: hoja.nombre, fila, registro })
            }
        }
    }

    const fechasCaja = candidatos.filter(elegible)
    const metadatos = candidatos.filter(({ fila, registro }) =>
        diaArgentinaSheet(fila.fechaEntrega) !== diaArgentinaSheet(registro.fechaExterna))
    const revisiones = candidatos.filter(({ registro }) => registro.movimientoCajaId && registro.estadoProcesamiento === 'REQUIERE_REVISION').length
    const totalImporte = fechasCaja.reduce((total, { registro }) => total + (registro.movimientoCaja?.monto ?? 0), 0)
    console.log(JSON.stringify({ modo: aplicar ? 'APLICAR' : 'VISTA_PREVIA', filas: candidatos.length,
        fechasCaja: fechasCaja.length, importeSinCambio: totalImporte, metadatos: metadatos.length,
        revisionesExcluidas: revisiones, idsDuplicadosExcluidos: duplicados,
        fechaEntrega_2026_12_07: fechasCaja.filter(({ fila }) => diaArgentinaSheet(fila.fechaEntrega) === '2026-12-07').length }, null, 2))
    if (!aplicar) return
    // Los IDs repetidos quedan fuera de la corrección: no se puede elegir una fecha de entrega inequívoca.

    let corregidos = 0
    let omitidos = 0
    for (let i = 0; i < fechasCaja.length; i += 50) {
        const bloque = fechasCaja.slice(i, i + 50)
        const resultado = await prisma.$transaction(async tx => {
            await tx.$queryRaw`SELECT id FROM movimientos_sheet_caja WHERE id IN (${Prisma.join(bloque.map(({ registro }) => registro.id))}) ORDER BY id FOR UPDATE`
            await tx.$queryRaw`SELECT id FROM movimientos_caja WHERE id IN (${Prisma.join(bloque.map(({ registro }) => registro.movimientoCajaId!))}) ORDER BY id FOR UPDATE`
            const actuales = await tx.movimientoSheetCaja.findMany({
                where: { id: { in: bloque.map(({ registro }) => registro.id) } }, include: { movimientoCaja: true },
            })
            const porId = new Map(actuales.map(actual => [actual.id, actual]))
            const seguros = bloque.filter(({ hoja, fila, registro }) => {
                const actual = porId.get(registro.id)
                return actual && elegible({ hoja, fila, registro: actual }) &&
                    actual.movimientoCajaId === registro.movimientoCajaId &&
                    actual.movimientoCaja?.fecha.getTime() === registro.movimientoCaja?.fecha.getTime()
            })
            if (!seguros.length) return 0
            const cambiosCaja = seguros.map(({ fila, registro }) => Prisma.sql`(${registro.movimientoCajaId}, ${fila.fechaEntrega}, ${registro.movimientoCaja!.fecha})`)
            const cajasActualizadas = await tx.$executeRaw(Prisma.sql`
                UPDATE movimientos_caja AS m SET fecha = v.nueva::timestamp, "updatedAt" = NOW()
                FROM (VALUES ${Prisma.join(cambiosCaja)}) AS v(id, nueva, anterior)
                WHERE m.id = v.id AND m.fecha = v.anterior::timestamp
            `)
            if (cajasActualizadas !== seguros.length) throw new Error('Cambió un movimiento durante el lote; no se aplicó ninguna fecha del lote.')
            const cambiosSheet = seguros.map(({ fila, registro }) => Prisma.sql`(${registro.id}, ${fila.fechaEntrega})`)
            const metadatosActualizados = await tx.$executeRaw(Prisma.sql`
                UPDATE movimientos_sheet_caja AS m SET fecha_externa = v.nueva::timestamp, "updatedAt" = NOW()
                FROM (VALUES ${Prisma.join(cambiosSheet)}) AS v(id, nueva)
                WHERE m.id = v.id
            `)
            if (metadatosActualizados !== seguros.length) throw new Error('Cambió el vínculo del Sheet durante el lote.')
            await tx.auditoriaMovimientoCaja.createMany({ data: seguros.map(({ fila, registro }) => ({
                movimientoId: registro.movimientoCajaId!, accion: 'MODIFICACION',
                motivo: 'Regularización de fecha de ingreso Delivery según Fecha Entrega de Google Sheets. Importe y saldo sin cambios.',
                valoresAnteriores: fotoMovimiento(registro.movimientoCaja!, registro.movimientoCaja!.fecha),
                valoresNuevos: fotoMovimiento(registro.movimientoCaja!, fila.fechaEntrega!),
            })) })
            return seguros.length
        }, { timeout: 30000 })
        corregidos += resultado
        omitidos += bloque.length - resultado
    }
    let metadatosCorregidos = 0
    const metadatosSeguros = metadatos.filter(({ fila, registro }) =>
        !(registro.movimientoCajaId && registro.estadoProcesamiento === 'REGISTRADO' &&
            diaArgentinaSheet(registro.movimientoCaja?.fecha) !== diaArgentinaSheet(fila.fechaEntrega)))
    for (let i = 0; i < metadatosSeguros.length; i += 100) {
        const bloque = metadatosSeguros.slice(i, i + 100)
        const valores = bloque.map(({ fila, registro }) => Prisma.sql`(${registro.id}, ${registro.huellaFinanciera}, ${registro.fechaExterna}, ${fila.fechaEntrega})`)
        metadatosCorregidos += await prisma.$executeRaw(Prisma.sql`
            UPDATE movimientos_sheet_caja AS m SET fecha_externa = v.nueva::timestamp, "updatedAt" = NOW()
            FROM (VALUES ${Prisma.join(valores)}) AS v(id, huella, anterior, nueva)
            WHERE m.id = v.id AND m.huella_financiera = v.huella
                AND m.fecha_externa IS NOT DISTINCT FROM v.anterior::timestamp
        `)
    }
    console.log(JSON.stringify({ corregidos, omitidos, metadatosCorregidos }))
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => prisma.$disconnect())
