import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { CONFIG_INICIAL } from '@/lib/voz-cliente/inicial'
import { ejecutarRecurrencias } from '@/lib/voz-cliente/recurrencias'
import { cambiarEvidencias, cambiarOportunidad, consolidarOportunidades, crearOportunidad, evaluarOportunidad, guardarAccion } from '@/lib/voz-cliente/oportunidades'
import { identidadCategoria } from '@/lib/voz-cliente/oportunidades-reglas'
import { diaArgentinaSheet } from '@/lib/google-sheets-caja'
import { buscarDuplicadosDiario, candidatosDiario, registrosDiarioVinculados } from '@/lib/voz-cliente/diario-candidatos'

if (!process.env.DATABASE_URL) throw new Error('Definí DATABASE_URL para la base local aislada.')
const url = new URL(process.env.DATABASE_URL)
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '55433' || url.pathname !== '/voz_stage4_baseline') {
    throw new Error('Sólo se permite la base local aislada 127.0.0.1:55433/voz_stage4_baseline.')
}

const id = randomUUID().slice(0, 8), actor = `PRUEBA_41_${id}`
const formId = `test-voz41-${id}`, catId = `test-voz41-cat-${id}`, otraCatId = `test-voz41-otra-${id}`
const ubicacionId = `test-voz41-sede-${id}`, gutierrezId = `test-voz41-gut-${id}`, villaElisaId = `test-voz41-ve-${id}`
const hoy = diaArgentinaSheet(new Date())!
const dia = (restar: number) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - restar); return d.toISOString().slice(0, 10) }
const fecha = (restar: number) => new Date(`${dia(restar)}T12:00:00-03:00`)
let configuracionOriginal: unknown

async function opinion(categoriaId: string, createdAt = new Date(), riesgoAlimentario = false, sedeId: string | null = ubicacionId, modalidad = 'RETIRO', puntualidad = 5) {
    return prisma.vozOpinion.create({
        data: {
            formularioId: formId, ubicacionId: sedeId, tipo: 'LIBRE', modalidad, calificacion: 5, createdAt, riesgoAlimentario,
            categorias: { create: { categoriaId } },
            respuestas: { create: { preguntaId: `${formId}-puntualidad`, valor: puntualidad } },
        },
    })
}
async function version(opId: string) { return (await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: opId }, select: { version: true } })).version }

async function main() {
    const historicasSinCriterioDisponibles = await prisma.$queryRaw<Array<{ cantidad: bigint }>>`
        SELECT count(*)::bigint AS cantidad FROM voz_evaluaciones_oportunidad
        WHERE (criterio IS NULL OR criterio = 'null'::jsonb) AND medicion_disponible = true`
    assert.equal(Number(historicasSinCriterioDisponibles[0]?.cantidad ?? 0), 0,
        'La migración marca N/D en históricos sin criterio sin modificar sus valores guardados')
    const config = await prisma.vozConfiguracion.findUniqueOrThrow({ where: { clave: 'general' } })
    configuracionOriginal = config.valor
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL, recurrenciaDias: 1, reincidenciaDias: 7, muestraMinima: 1, seguimientoDias: 1 } } })
    await prisma.vozFormularioVersion.create({ data: { id: formId, numero: Math.floor(Math.random() * 100000000) + 200000000, publicadaAt: new Date() } })
    await prisma.vozPregunta.create({ data: { id: `${formId}-puntualidad`, formularioId: formId, codigo: 'puntualidad', texto: 'Puntualidad de entrega o retiro', tipo: 'ASPECTO', orden: 1 } })
    await prisma.ubicacion.createMany({ data: [
        { id: ubicacionId, nombre: `Local prueba 4.1 ${id}`, tipo: 'LOCAL' },
        { id: gutierrezId, nombre: `Gutiérrez prueba ${id}`, tipo: 'LOCAL' },
        { id: villaElisaId, nombre: `Villa Elisa prueba ${id}`, tipo: 'LOCAL' },
    ] })
    await prisma.vozCategoria.create({ data: { id: catId, formularioId: formId, codigo: `demora_${id}`, nombre: 'Demora de prueba', orden: 1 } })
    await prisma.vozCategoria.create({ data: { id: otraCatId, formularioId: formId, codigo: `otro_${id}`, nombre: 'Otro problema', orden: 2 } })

    // 1. Recuperación de ejecución interrumpida + consolidación técnica en principal
    const interrumpida = await prisma.vozEjecucionRecurrencia.create({
        data: { origen: 'PROGRAMADO', estado: 'EN_CURSO', inicioAt: new Date(Date.now() - 15 * 60000) },
    })
    const iniciales = await Promise.all([opinion(catId), opinion(catId), opinion(catId)])
    await ejecutarRecurrencias('MANUAL', actor)
    assert.equal((await prisma.vozEjecucionRecurrencia.findUniqueOrThrow({ where: { id: interrumpida.id } })).estado, 'INTERRUMPIDA', 'Recupera ejecuciones interrumpidas')
    const auto = await prisma.vozOportunidad.findMany({ where: { categoriaId: catId, origen: 'AUTOMATICA', estado: 'DETECTADA' } })
    assert.equal(auto.length, 1, 'Las dimensiones generan una oportunidad principal')
    assert.equal(auto[0].dimension, 'GENERAL')

    // 2. Diario de errores: candidatos, vinculados y duplicados reales vs incidentes distintos
    const area = await prisma.areaError.create({ data: { nombre: `Área prueba 4.1 ${id}`, clave: `area prueba 4.1 ${id}` } })
    const otraArea = await prisma.areaError.create({ data: { nombre: `Otra área 4.1 ${id}`, clave: `otra area 4.1 ${id}` } })
    const registro = await prisma.registroError.create({ data: { fecha: hoy, areaId: area.id, error: `Incidente de prueba ${id}`, responsable: 'Equipo de prueba', creadoPorId: actor, creadoPorNombre: 'Prueba' } })
    await prisma.vozOpinion.update({ where: { id: iniciales[0].id }, data: { registroErrorId: registro.id } })
    assert.ok((await candidatosDiario(auto[0].id)).some(x => x.id === registro.id), 'El Diario propone un registro vinculado a la reseña')
    assert.ok((await candidatosDiario(auto[0].id, `Incidente de prueba ${id}`)).some(x => x.id === registro.id), 'El Diario propone coincidencias textuales')
    await prisma.vozOportunidadError.create({ data: { oportunidadId: auto[0].id, registroId: registro.id } })
    const dupMismoIncidente = await buscarDuplicadosDiario(auto[0].id, { fecha: hoy, areaId: area.id, error: `Demora adicional ${id}` })
    assert.equal(dupMismoIncidente.length, 0, 'Un registro ya vinculado no dispara falsa advertencia')
    const incidenteDistinto = await buscarDuplicadosDiario(auto[0].id, { fecha: dia(2), areaId: otraArea.id, error: 'Faltante de empaque completamente diferente' })
    assert.equal(incidenteDistinto.length, 0, 'Un incidente en otra fecha y área no dispara advertencia')
    const registroSimilar = await prisma.registroError.create({ data: { fecha: dia(1), areaId: otraArea.id, error: `Falta temperatura en heladera ${id}`, responsable: 'Equipo', creadoPorId: actor, creadoPorNombre: 'Prueba' } })
    const dupDetectado = await buscarDuplicadosDiario(auto[0].id, { fecha: dia(1), areaId: otraArea.id, error: `Problema temperatura heladera ${id}` })
    assert.ok(dupDetectado.some(x => x.id === registroSimilar.id), 'Detecta potencial duplicado real por fecha/área/palabras clave')

    // 3. Exclusiones persistentes y reversión
    const posterior = await opinion(catId)
    await ejecutarRecurrencias('MANUAL', actor)
    assert.equal((await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: auto[0].id } })), 4)
    await cambiarEvidencias(auto[0].id, { version: await version(auto[0].id), accion: 'DESVINCULAR', opinionIds: [posterior.id], justificacion: 'No corresponde a este problema' }, actor)
    await ejecutarRecurrencias('MANUAL', actor)
    assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: auto[0].id, opinionId: posterior.id } }), 0, 'La exclusión sobrevive al detector')
    assert.equal(await prisma.vozExclusionOportunidad.count({ where: { oportunidadId: auto[0].id, opinionId: posterior.id, revertidaAt: null } }), 1)
    await cambiarEvidencias(auto[0].id, { version: await version(auto[0].id), accion: 'REVERTIR_EXCLUSION', opinionIds: [posterior.id], justificacion: 'Revisión humana' }, actor)
    await cambiarEvidencias(auto[0].id, { version: await version(auto[0].id), accion: 'VINCULAR', opinionIds: [posterior.id], justificacion: 'Corresponde tras revisar' }, actor)
    assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: auto[0].id, opinionId: posterior.id } }), 1)

    // 4. Riesgo alimentario: la señal específica no contamina otras señales al crear ni actualizar.
    const riesgoCatId = `test-voz41-riesgo-${id}`
    await prisma.vozCategoria.create({ data: { id: riesgoCatId, formularioId: formId, codigo: `riesgo_${id}`, nombre: 'Categoría con riesgo de prueba', orden: 5 } })
    await Promise.all([opinion(riesgoCatId), opinion(riesgoCatId), opinion(riesgoCatId)])
    await ejecutarRecurrencias('MANUAL', actor)
    const oportunidadNoRiesgo = await prisma.vozOportunidad.findFirstOrThrow({ where: { categoriaId: riesgoCatId, dimension: 'GENERAL' } })
    assert.equal(oportunidadNoRiesgo.riesgoAlimentario, false, 'La creación de señal de categoría no hereda riesgo alimentario')
    const riesgo = await opinion(riesgoCatId, new Date(), true)
    await ejecutarRecurrencias('MANUAL', actor)
    const urgente = await prisma.vozOportunidad.findFirstOrThrow({ where: { senalClave: 'R:INOCUIDAD', opiniones: { some: { opinionId: riesgo.id } } } })
    assert.equal(urgente.prioridad, 'CRITICA')
    assert.ok(urgente.casosDetectados >= 1)
    const actualizadaPorRiesgo = await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: oportunidadNoRiesgo.id } })
    assert.equal(actualizadaPorRiesgo.riesgoAlimentario, false, 'La actualización de señal categoría no hereda el riesgo de nueva opinión')
    await prisma.vozOportunidad.update({ where: { id: oportunidadNoRiesgo.id }, data: { riesgoAlimentario: true, prioridad: 'CRITICA' } })
    await opinion(riesgoCatId, new Date(), false)
    await ejecutarRecurrencias('MANUAL', actor)
    const oportunidadNoRiesgoActualizada = await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: oportunidadNoRiesgo.id } })
    assert.equal(oportunidadNoRiesgoActualizada.riesgoAlimentario, true, 'Actualizar una señal no alimentaria no propaga ni borra la bandera preexistente')
    assert.equal(oportunidadNoRiesgoActualizada.prioridad, 'CRITICA', 'Actualizar una señal no alimentaria no reescribe la prioridad preexistente')

    // Una opinión creada antes de la oportunidad y clasificada después se incorpora si sigue en ventana.
    const tardiaCatId = `test-voz41-tardia-${id}`
    await prisma.vozCategoria.create({ data: { id: tardiaCatId, formularioId: formId, codigo: `tardia_${id}`, nombre: 'Clasificación tardía de prueba', orden: 6 } })
    const clasificadaTarde = await opinion(otraCatId, new Date(Date.now() - 2 * 3600000))
    await Promise.all([opinion(tardiaCatId), opinion(tardiaCatId), opinion(tardiaCatId)])
    await ejecutarRecurrencias('MANUAL', actor)
    const oportunidadTardia = await prisma.vozOportunidad.findFirstOrThrow({ where: { categoriaId: tardiaCatId, dimension: 'GENERAL' } })
    assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: oportunidadTardia.id, opinionId: clasificadaTarde.id } }), 0)
    await prisma.vozOpinionCategoria.create({ data: { opinionId: clasificadaTarde.id, categoriaId: tardiaCatId } })
    await ejecutarRecurrencias('MANUAL', actor)
    assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: oportunidadTardia.id, opinionId: clasificadaTarde.id } }), 1,
        'La clasificación tardía se incorpora aunque la opinión sea anterior a la creación de oportunidad')

    const corteCatId = `test-voz41-corte-${id}`
    await prisma.vozCategoria.create({ data: { id: corteCatId, formularioId: formId, codigo: `corte_${id}`, nombre: 'Cierre previo de prueba', orden: 8 } })
    const senalCorte = `C:${identidadCategoria({ codigo: `corte_${id}`, nombre: 'Cierre previo de prueba' })}`
    const claveCorte = createHash('sha256').update(JSON.stringify([senalCorte, 'GENERAL', 'TODAS'])).digest('hex')
    const fechaCierre = new Date(Date.now() - 2 * 3600000)
    const anteriorCierre = await opinion(otraCatId, new Date(Date.now() - 3 * 3600000))
    await prisma.vozOportunidad.create({ data: { titulo: `Cierre previo ${id}`, creadaPorId: actor, origen: 'AUTOMATICA', dimension: 'GENERAL', categoriaId: corteCatId,
        senalClave: senalCorte, claveProblema: claveCorte, estado: 'CERRADA', cerradaAt: fechaCierre } })
    await Promise.all([opinion(corteCatId), opinion(corteCatId), opinion(corteCatId)])
    const corridaCorte = await ejecutarRecurrencias('MANUAL', actor)
    const oportunidadCorte = await prisma.vozOportunidad.findFirstOrThrow({ where: { categoriaId: corteCatId, dimension: 'GENERAL', estado: 'DETECTADA' } })
    assert.equal(oportunidadCorte.casosDetectados, 3, `El nuevo ciclo sólo inicia con opiniones posteriores al cierre; corrida=${JSON.stringify(corridaCorte)}`)
    await prisma.vozOpinionCategoria.create({ data: { opinionId: anteriorCierre.id, categoriaId: corteCatId } })
    await ejecutarRecurrencias('MANUAL', actor)
    assert.equal(await prisma.vozOportunidadOpinion.count({ where: { oportunidadId: oportunidadCorte.id, opinionId: anteriorCierre.id } }), 0,
        'La clasificación tardía no reincorpora una opinión anterior al cierre previo')

    // Consolidación estable: grupos inicialmente equivalentes divergen y siguen idempotentes en corridas siguientes.
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL, recurrenciaDias: 1,
        reincidenciaDias: 7, recurrenciaDimensiones: ['GENERAL', 'SUCURSAL', 'MODALIDAD'], muestraMinima: 1, seguimientoDias: 1 } } })
    const estableCatId = `test-voz41-estable-${id}`
    await prisma.vozCategoria.create({ data: { id: estableCatId, formularioId: formId, codigo: `estable_${id}`, nombre: 'Consolidación estable de prueba', orden: 7 } })
    const baseEstable = await Promise.all([opinion(estableCatId), opinion(estableCatId), opinion(estableCatId)])
    await ejecutarRecurrencias('MANUAL', actor)
    let estables = await prisma.vozOportunidad.findMany({ where: { categoriaId: estableCatId, estado: { not: 'CERRADA' }, principalId: null } })
    assert.equal(estables.length, 1, 'GENERAL, SUCURSAL y MODALIDAD con iguales evidencias se consolidan en una principal')
    assert.equal(estables[0].dimension, 'GENERAL')
    const opinionDivergente = await opinion(estableCatId, new Date(), false, gutierrezId, 'DELIVERY')
    await ejecutarRecurrencias('MANUAL', actor)
    await ejecutarRecurrencias('MANUAL', actor)
    estables = await prisma.vozOportunidad.findMany({ where: { categoriaId: estableCatId, estado: { not: 'CERRADA' }, principalId: null } })
    assert.equal(estables.length, 1, 'La divergencia de evidencias no genera duplicados en ejecuciones repetidas')
    const evidenciaEstable = await prisma.vozOportunidadOpinion.findMany({ where: { oportunidadId: estables[0].id }, select: { opinionId: true } })
    assert.deepEqual(new Set(evidenciaEstable.map(x => x.opinionId)), new Set([...baseEstable.map(x => x.id), opinionDivergente.id]),
        'La principal conserva el conjunto completo y actualizado de opiniones')

    // 5. Medición semántica, criterio ASPECTO, definición posterior y ciclo de cierre
    const sinCriterio = await crearOportunidad({ titulo: `Heredada sin criterio ${id}`, ubicacionId }, actor)
    const periodosAspecto = { anteriorDesde: dia(8), anteriorHasta: dia(8), posteriorDesde: dia(6), posteriorHasta: dia(6), intervencion: dia(7), indicador: 'Incidencias por 100 opiniones', conclusion: 'Seguimiento de aspecto' }
    await assert.rejects(evaluarOportunidad(sinCriterio.id, { ...periodosAspecto, version: await version(sinCriterio.id), resultado: 'EFECTIVA' }, actor), 'Sin criterio no admite EFECTIVA')
    await opinion(otraCatId, fecha(8), false, ubicacionId, 'RETIRO', 1)
    await opinion(otraCatId, fecha(6), false, ubicacionId, 'RETIRO', 2)
    const evSinCriterio = await evaluarOportunidad(sinCriterio.id, { ...periodosAspecto, version: await version(sinCriterio.id), resultado: 'EVIDENCIA_INSUFICIENTE' }, actor)
    assert.equal(evSinCriterio.medicionDisponible, false, 'Sin criterio la medición se representa como N/D')
    assert.equal(evSinCriterio.tasaAntes, null)
    assert.equal(evSinCriterio.tasaDespues, null)
    await cambiarOportunidad(sinCriterio.id, { version: await version(sinCriterio.id), criterioMedicion: { tipo: 'ASPECTO', codigo: 'puntualidad' } }, actor)
    const evAspecto = await evaluarOportunidad(sinCriterio.id, { ...periodosAspecto, version: await version(sinCriterio.id), resultado: 'EVIDENCIA_INSUFICIENTE' }, actor)
    assert.equal(evAspecto.medicionDisponible, true)
    assert.equal(evAspecto.incidenciasAntes, 1, 'Criterio ASPECTO mide incidencias reales no vinculadas')
    assert.equal(evAspecto.incidenciasDespues, 1)

    const periodos = { anteriorDesde: dia(4), anteriorHasta: dia(4), posteriorDesde: dia(2), posteriorHasta: dia(2), intervencion: dia(3), indicador: 'Incidencias por 100 opiniones', conclusion: 'Seguimiento de prueba' }
    const antes = await opinion(catId, fecha(4))
    const sinVincular = await opinion(catId, fecha(2))
    await opinion(otraCatId, fecha(2))
    const manual = await crearOportunidad({ titulo: `Medición ${id}`, ubicacionId, opinionIds: [antes.id, sinVincular.id], criterioMedicion: { tipo: 'CATEGORIA', categoriaId: catId } }, actor)
    await cambiarEvidencias(manual.id, { version: await version(manual.id), accion: 'DESVINCULAR', opinionIds: [sinVincular.id], justificacion: 'Prueba exclusión no altera medición' }, actor)
    await prisma.vozOportunidad.update({ where: { id: manual.id }, data: { estado: 'EN_SEGUIMIENTO' } })
    const pendiente = await evaluarOportunidad(manual.id, { ...periodos, version: await version(manual.id), resultado: 'PENDIENTE' }, actor)
    assert.equal(pendiente.incidenciasDespues, 1, 'Se cuenta la incidencia no vinculada incluso tras exclusión administrativa')
    assert.equal(pendiente.opinionesDespues, 2)
    assert.ok(pendiente.criterio)
    await assert.rejects(cambiarOportunidad(manual.id, { version: await version(manual.id), estado: 'CERRADA' }, actor))
    await evaluarOportunidad(manual.id, { ...periodos, version: await version(manual.id), resultado: 'NO_EFECTIVA' }, actor)
    assert.equal((await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: manual.id } })).estado, 'EN_ANALISIS')
    await prisma.vozOportunidad.update({ where: { id: manual.id }, data: { estado: 'EN_SEGUIMIENTO' } })
    await evaluarOportunidad(manual.id, { ...periodos, version: await version(manual.id), resultado: 'EFECTIVA' }, actor)
    await cambiarOportunidad(manual.id, { version: await version(manual.id), estado: 'CERRADA' }, actor)
    await assert.rejects(guardarAccion(manual.id, { version: await version(manual.id), tipo: 'CORRECTIVA', descripcion: 'No se permite', estado: 'PENDIENTE' }, actor))
    await cambiarOportunidad(manual.id, { version: await version(manual.id), estado: 'EN_ANALISIS', justificacion: 'Nueva evidencia' }, actor)
    await prisma.vozOportunidad.update({ where: { id: manual.id }, data: { estado: 'EN_SEGUIMIENTO' } })
    await assert.rejects(cambiarOportunidad(manual.id, { version: await version(manual.id), estado: 'CERRADA' }, actor), 'La evaluación previa está desactualizada')

    // 6. Ventanas temporales independientes (7d general vs 30d reincidencia)
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL, recurrenciaDias: 7, reincidenciaDias: 30, muestraMinima: 1, seguimientoDias: 1 } } })
    const reincCatId = `test-voz41-reinc-${id}`
    await prisma.vozCategoria.create({ data: { id: reincCatId, formularioId: formId, codigo: `reinc_${id}`, nombre: 'Reincidencia de prueba', orden: 4 } })
    const senalReinc = `C:${identidadCategoria({ codigo: `reinc_${id}`, nombre: 'Reincidencia de prueba' })}`
    const claveReinc = createHash('sha256').update(JSON.stringify([senalReinc, 'GENERAL', 'TODAS'])).digest('hex')
    const cerrada = await prisma.vozOportunidad.create({
        data: {
            titulo: `Anterior ${id}`, creadaPorId: actor, origen: 'AUTOMATICA',
            dimension: 'GENERAL', categoriaId: reincCatId, senalClave: senalReinc, claveProblema: claveReinc,
            estado: 'CERRADA', cerradaAt: fecha(20),
        },
    })
    await opinion(reincCatId, fecha(22)) // anterior al cierre: no debe contarse
    await Promise.all([opinion(reincCatId, fecha(12)), opinion(reincCatId, fecha(11)), opinion(reincCatId, fecha(10))]) // >7d, <=30d, posteriores al cierre
    await ejecutarRecurrencias('MANUAL', actor)
    const reincidencia = await prisma.vozOportunidad.findFirstOrThrow({ where: { reincideDeId: cerrada.id } })
    assert.equal(reincidencia.casosDetectados, 3, 'La ventana de reincidencia de 30 días opera independiente de la ventana general de 7 días')

    // 7. Multidimensionalidad sin GENERAL con Gutiérrez y Villa Elisa simultáneos
    await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: { ...CONFIG_INICIAL, recurrenciaDias: 7, reincidenciaDias: 30, recurrenciaDimensiones: ['SUCURSAL', 'MODALIDAD'], muestraMinima: 1, seguimientoDias: 1 } } })
    const catMultiId = `test-voz41-multi-${id}`
    await prisma.vozCategoria.create({ data: { id: catMultiId, formularioId: formId, codigo: `sabor_${id}`, nombre: 'Sabor de prueba', orden: 3 } })
    await Promise.all([
        opinion(catMultiId, fecha(1), false, gutierrezId, 'RETIRO'),
        opinion(catMultiId, fecha(1), false, gutierrezId, 'RETIRO'),
        opinion(catMultiId, fecha(1), false, gutierrezId, 'RETIRO'),
        opinion(catMultiId, fecha(1), false, villaElisaId, 'DELIVERY'),
        opinion(catMultiId, fecha(1), false, villaElisaId, 'DELIVERY'),
        opinion(catMultiId, fecha(1), false, villaElisaId, 'DELIVERY'),
    ])
    await ejecutarRecurrencias('MANUAL', actor)
    const multiOps = await prisma.vozOportunidad.findMany({ where: { categoriaId: catMultiId, estado: 'DETECTADA' } })
    assert.equal(multiOps.length, 2, 'Sin GENERAL, Gutiérrez y Villa Elisa generan oportunidades separadas sin perder opiniones')
    assert.ok(multiOps.some(o => o.ubicacionId === gutierrezId))
    assert.ok(multiOps.some(o => o.ubicacionId === villaElisaId))

    // 8. Consolidación: acciones de relacionada, Diario de relacionada, bloqueo directa de secundaria, circularidad
    const secundaria = await crearOportunidad({ titulo: `Secundaria ${id}`, opinionIds: [riesgo.id] }, actor)
    const accionSec = await guardarAccion(secundaria.id, { version: await version(secundaria.id), tipo: 'CORRECTIVA', descripcion: 'Acción conservada', estado: 'PENDIENTE' }, actor)
    await prisma.vozOportunidadError.create({ data: { oportunidadId: secundaria.id, registroId: registroSimilar.id } })
    const principal = await crearOportunidad({ titulo: `Principal ${id}`, opinionIds: [iniciales[0].id], criterioMedicion: { tipo: 'CATEGORIA', categoriaId: catId } }, actor)
    const fusion = await Promise.allSettled([
        consolidarOportunidades(principal.id, { secundariaId: secundaria.id, principalVersion: principal.version, secundariaVersion: await version(secundaria.id), justificacion: 'Mismo proceso operativo' }, actor),
        consolidarOportunidades(principal.id, { secundariaId: secundaria.id, principalVersion: principal.version, secundariaVersion: await version(secundaria.id), justificacion: 'Mismo proceso operativo' }, actor),
    ])
    assert.equal(fusion.filter(x => x.status === 'fulfilled').length, 1, 'Una consolidación concurrente')
    assert.equal((await prisma.vozOportunidad.findUniqueOrThrow({ where: { id: secundaria.id } })).principalId, principal.id)
    assert.equal(await prisma.vozAccionOportunidad.count({ where: { oportunidadId: secundaria.id } }), 1, 'La acción original se conserva')
    await assert.rejects(cambiarOportunidad(secundaria.id, { version: await version(secundaria.id), titulo: 'No permitido' }, actor), 'Secundaria bloqueada')
    await assert.rejects(guardarAccion(secundaria.id, { version: await version(secundaria.id), tipo: 'PREVENTIVA', descripcion: 'No' }, actor), 'Acción directa en secundaria bloqueada')
    await assert.rejects(consolidarOportunidades(secundaria.id, { secundariaId: principal.id, principalVersion: await version(secundaria.id), secundariaVersion: await version(principal.id), justificacion: 'Circular' }, actor), 'No permite relación circular')
    const diariosPrincipal = await registrosDiarioVinculados(principal.id)
    assert.ok(diariosPrincipal.some(x => x.id === registroSimilar.id && x.origen === 'RELACIONADA'), 'Principal expone Diario de relacionada')
    await prisma.vozOportunidad.update({ where: { id: principal.id }, data: { estado: 'EN_EJECUCION' } })
    await assert.rejects(cambiarOportunidad(principal.id, { version: await version(principal.id), estado: 'EN_SEGUIMIENTO' }, actor), 'Acción correctiva pendiente en relacionada bloquea En seguimiento')
    await guardarAccion(principal.id, { version: await version(principal.id), id: accionSec.id, tipo: 'CORRECTIVA', descripcion: 'Acción ejecutada desde principal', estado: 'EJECUTADA' }, actor)
    await cambiarOportunidad(principal.id, { version: await version(principal.id), estado: 'EN_SEGUIMIENTO' }, actor)

    assert.ok(sinVincular.id && Prisma.ModelName.VozOportunidad)
    console.log(JSON.stringify({
        resultado: 'OK', principal: auto[0].id, riesgo: urgente.id, excluida: posterior.id,
        incidenciasNoVinculadas: pendiente.incidenciasDespues, reincidencia: reincidencia.id,
        multiSucursales: multiOps.length, fusion: fusion.map(x => x.status), estabilidad: estables.length,
    }))
}

main().finally(async () => { if (configuracionOriginal) await prisma.vozConfiguracion.update({ where: { clave: 'general' }, data: { valor: configuracionOriginal as object } }); await prisma.$disconnect() })
    .catch(error => { console.error(error); process.exitCode = 1 })
