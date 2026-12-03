import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarioInicialFiestas, configuracionInicialFiestas, planchasDePaquetes, simularPlanificacionFiestas, unidadParaDemanda, type ConfiguracionFiestas } from './planificacion-fiestas'
import { escenarioInicial, type EscenarioCapacidad, type FuentesProyeccion } from './proyeccion-capacidad'

const fuentes = { laboral: { resumen: [], semanal: [], dias: [], mixDiario: [] } } as unknown as FuentesProyeccion
function escenario(productividad = 1): EscenarioCapacidad {
    const e = escenarioInicial('Conservador')
    e.modoGutierrez = 'separado'
    for (const u of ['gutierrez_estandar', 'gutierrez_personalizados', 'villa_elisa'] as const) {
        const x = e.unidades[u]; x.referencia = 'manual'; x.productividadManual = productividad; x.justificacionManual = 'Ensayo validado'; x.factorHistoricoManual = 1; x.justificacionFactorHistorico = 'Ensayo validado'; x.eficienciaExtra = 1; x.margenSeguridad = 0
        x.mixProyectado = { [u === 'gutierrez_personalizados' ? 'Premium' : '48 Jamón y Queso']: 100 }
        x.factores.Premium = { valor: 1.5, validado: true, justificacion: 'Ensayo validado' }
    }
    return e
}
function config(fechaRetiro = '2026-12-24', horaRetiro = '13:00'): ConfiguracionFiestas {
    const c = configuracionInicialFiestas()
    c.demanda = [{ id: 'p1', origen: 'propuesta', fechaRetiro, horaRetiro, sucursal: 'gutierrez', familia: '48 Jamón y Queso', presentacion: 48, paquetes: 1 }]
    return c
}

test('calendario 2026 excluye producción 24, 25 y 31 y retiro 20 y 25', () => {
    const c = calendarioInicialFiestas(2026)
    assert.equal(c.length, 12)
    assert.deepEqual(c.filter(d => !d.produccion).map(d => d.fecha), ['2026-12-24', '2026-12-25', '2026-12-31'])
    assert.deepEqual(c.filter(d => !d.retiro).map(d => d.fecha), ['2026-12-20', '2026-12-25'])
    assert.equal(c.filter(d => d.produccion).reduce((s, d) => s + Object.values(d.jornadas).reduce((h, j) => h + j.empleados * (j.horasNormales + j.horasExtras), 0), 0), 1620)
})

test('paquetes se convierten a planchas físicas sin alterar la unidad comercial', () => {
    assert.equal(planchasDePaquetes(2, 48), 12)
    assert.equal(planchasDePaquetes(1, 24), 3)
    assert.throws(() => planchasDePaquetes(1, 25))
})

test('productos de Gutiérrez se asignan al equipo correcto y Villa Elisa no transfiere', () => {
    assert.equal(unidadParaDemanda({ sucursal: 'gutierrez', familia: '48 Especiales' }), 'gutierrez_estandar')
    assert.equal(unidadParaDemanda({ sucursal: 'gutierrez', familia: 'Premium' }), 'gutierrez_personalizados')
    assert.equal(unidadParaDemanda({ sucursal: 'villa_elisa', familia: '48 Especiales' }), 'villa_elisa')
})

test('el motor toma capacidad de CAP-003 y no vuelve a aplicar su margen', () => {
    const e = escenario(); e.unidades.gutierrez_estandar.margenSeguridad = .5
    const r = simularPlanificacionFiestas(config(), e, fuentes)
    const dia = r.capacidades.filter(x => x.unidad === 'gutierrez_estandar' && x.fecha === '2026-12-23')
    assert.equal(dia.reduce((s, x) => s + x.capacidadMili, 0), 42000)
    assert.equal(r.asignaciones.reduce((s, x) => s + x.planchas, 0), 6)
})

test('72 horas exactas y vida útil menor restringen la elaboración', () => {
    const c = config('2026-12-24', '09:00')
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.ok(r.asignaciones.every(x => x.antiguedadHoras <= 72 && x.antiguedadHoras >= 0))
    c.vidaUtilHoras['48 Jamón y Queso'] = 12
    const corto = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.equal(corto.estado, 'inviabilidad_confirmada')
})

test('retiro matutino del 26 no usa producción posterior ni fuera de ventana', () => {
    const c = config('2026-12-26', '09:00')
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.ok(r.asignaciones.every(x => x.fechaProduccion < '2026-12-26' || x.finProduccion <= '09:00'))
    assert.ok(r.asignaciones.every(x => x.antiguedadHoras <= 72))
    c.vidaUtilHoras['48 Jamón y Queso'] = 24
    assert.ok(simularPlanificacionFiestas(c, escenario(), fuentes).asignaciones.every(x => x.fechaProduccion === '2026-12-26'))
})

test('demanda premium consume carga equivalente y planchas físicas separadas', () => {
    const c = config(); c.demanda[0].familia = 'Premium'; c.demanda[0].presentacion = 8; c.demanda[0].paquetes = 2
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.equal(r.totalPlanchas, 2)
    assert.equal(r.totalEsfuerzo, 3)
    assert.equal(r.asignaciones.reduce((s, x) => s + x.esfuerzo, 0), 3)
    assert.ok(r.asignaciones.every(x => x.unidad === 'gutierrez_personalizados'))
})

test('sabores mixtos conservan planchas físicas y elevan sólo la carga', () => {
    const c = config(); c.demanda[0] = { id: 'mixto', origen: 'reserva', fechaRetiro: '2026-12-24', horaRetiro: '13:00', sucursal: 'gutierrez', familia: 'Elegidos comunes', presentacion: 24, paquetes: 1,
        componentes: [{ familia: 'Elegidos comunes', sandwiches: 16 }, { familia: 'Premium', sandwiches: 8 }] }
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.equal(r.asignaciones.reduce((s, x) => s + x.planchas, 0), 3)
    assert.ok(Math.abs(r.asignaciones.reduce((s, x) => s + x.esfuerzo, 0) - 3.501) < 1e-9)
})

test('fechas compiten por la misma capacidad y no se asigna dos veces', () => {
    const c = config('2026-12-24', '09:00')
    c.dias.forEach(d => { for (const j of Object.values(d.jornadas)) { j.empleados = 1; j.horasNormales = d.produccion ? 8 : 0; j.horasExtras = 0 } })
    c.demanda.push({ ...c.demanda[0], id: 'p2', fechaRetiro: '2026-12-23', horaRetiro: '09:00' })
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.equal(r.asignaciones.reduce((s, x) => s + x.planchas, 0), 12)
    for (const franja of r.capacidades) assert.ok(franja.restanteMili >= 0)
})

test('una reserva premium sustituye cupo físico estándar y actualiza el esfuerzo', () => {
    const c = config('2026-12-24', '13:00')
    c.demanda.push({ id: 'reserva', origen: 'reserva', fechaRetiro: '2026-12-24', horaRetiro: '13:00', sucursal: 'gutierrez', familia: 'Premium', presentacion: 48, paquetes: 1 })
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.equal(r.totalPlanchas, 6)
    assert.equal(r.planchasReservadas, 6)
    assert.equal(r.planchasAsignadas, 6)
    assert.equal(r.asignaciones.reduce((s, x) => s + x.planchas, 0), 6)
    assert.equal(r.asignaciones.reduce((s, x) => s + x.esfuerzo, 0), 9)
    assert.ok(r.asignaciones.every(x => x.unidad === 'gutierrez_personalizados'))
})

test('la cámara se verifica en el pico intradiario, no sólo al cierre', () => {
    const c = config('2026-12-24', '13:00')
    c.capacidadRefrigeracion.gutierrez = 2
    const r = simularPlanificacionFiestas(c, escenario(), fuentes)
    assert.ok(r.refrigeracion.find(x => x.fabrica === 'gutierrez')!.picoPlanchas >= 6)
    assert.ok(r.incidencias.some(x => x.codigo === 'CAMARA_SATURADA'))
    assert.equal(r.estado, 'restricciones_incumplidas')
})

test('retiro cerrado y modo Gutiérrez integrado se rechazan', () => {
    const c = config('2026-12-25')
    assert.equal(simularPlanificacionFiestas(c, escenario(), fuentes).estado, 'restricciones_incumplidas')
    const e = escenario(); e.modoGutierrez = 'integrado'
    assert.throws(() => simularPlanificacionFiestas(c, e, fuentes))
})
