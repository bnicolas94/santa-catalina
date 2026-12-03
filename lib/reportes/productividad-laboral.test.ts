import assert from 'node:assert/strict'
import test from 'node:test'
import { calcularProductividadLaboral, normalizarJornadas, validarAsignacionesProductivas, type AsignacionProductiva, type EmpleadoProductivo, type FichadaProductiva } from './productividad-laboral'
import type { ReporteCapacidadProductiva } from './capacidad-productiva'
import { canAccessPath } from '@/lib/access-control'

const fecha = '2026-09-01'
const dia = (n: number) => `2026-09-${String(n).padStart(2, '0')}`
const empleado = (id: string, activo = true): EmpleadoProductivo => ({ id, nombre: id, apellido: null, rol: 'PRODUCCION', activo, fechaIngreso: new Date('2026-01-01T00:00:00Z'), ubicacionId: 'fabrica-gutierrez', sedeLegajo: 'gutierrez' })
const asignacion = (id: string, unidad: AsignacionProductiva['unidad'] = 'gutierrez', desde = fecha, hasta: string | null = null, porcentaje = 100): AsignacionProductiva => ({ id: `${id}-${unidad}-${desde}`, empleadoId: id, unidad, desde: new Date(`${desde}T03:00:00Z`), hasta: hasta ? new Date(`${hasta}T03:00:00Z`) : null, porcentaje, retrospectiva: true })
const marcas = (id: string, horas = 8, day = fecha): FichadaProductiva[] => [{ empleadoId: id, fechaHora: new Date(`${day}T11:00:00Z`), tipo: 'entrada' }, { empleadoId: id, fechaHora: new Date(Date.parse(`${day}T11:00:00Z`) + horas * 3_600_000), tipo: 'salida' }]
const capacidad = (planchas: number | null = 56, dias = [fecha]): ReporteCapacidadProductiva => ({ filtros: { desde: dias[0], hasta: dias.at(-1)! }, actualizado: '2026-09-08T00:00:00Z', completo: true, composicion: [], dias: dias.map(d => ({ fecha: d, gutierrez: planchas === null ? null : { planchas, sandwiches: planchas * 8, paquetes: planchas / 6, bruto: planchas, rechazos: 0 }, unidades: { gutierrez_estandar: planchas === null ? null : { planchas, bruto: planchas, rechazos: 0 }, gutierrez_personalizados: null, villa_elisa: null } })) }) as unknown as ReporteCapacidadProductiva
const calcular = (ids: string[], horas = 8, volumen: number | null = 56, extra: Partial<Parameters<typeof calcularProductividadLaboral>[0]> = {}) => calcularProductividadLaboral({ capacidad: capacidad(volumen), empleados: ids.map(id => empleado(id)), asignaciones: ids.map(id => asignacion(id)), fichadas: ids.flatMap(id => marcas(id, horas)), inasistencias: [], plan: { plantillas: [], excepciones: [] }, incluirDetalle: false, dotacionValidada: { gutierrez: true, villa_elisa: true }, ...extra })

for (const [n, esperado] of [[7, 56], [3, 24], [5, 40]]) test(`${n} empleados con ocho horas generan ${esperado} horas-persona`, () => {
    const ids = Array.from({ length: n }, (_, i) => String(i))
    assert.equal(calcular(ids).resumen[0].horas, esperado)
})
test('doce horas son ocho normales y cuatro extras operativas', () => { const f = calcular(['a'], 12).dias[0]; assert.equal(f.normales, 8); assert.equal(f.extras, 4) })
test('ausencia y licencia paga no generan presencia', () => { const r = calcular(['a'], 8, 6, { fichadas: [{ empleadoId: 'a', fechaHora: new Date('2026-09-01T11:00:00Z'), tipo: 'ausencia' }], inasistencias: [{ empleadoId: 'a', fecha: new Date('2026-09-01T03:00:00Z'), tipo: 'VACACIONES' }] }); assert.equal(r.dias[0].horas, 0); assert.equal(r.dias[0].productividad, null) })
test('ausencia automática por falta de fichada no confirma presencia ni ausencia real', () => { const r = calcular(['a'], 8, 6, { fichadas: [], inasistencias: [{ empleadoId: 'a', fecha: new Date('2026-09-01T03:00:00Z'), tipo: 'INJUSTIFICADA', motivo: 'Ausencia detectada automáticamente por falta de fichada.', observaciones: 'Generado automáticamente por el sistema.' }] }); assert.equal(r.dias[0].sinMarca, 1); assert.equal(r.dias[0].ausentes, 0) })
test('fichada incompleta suspende la productividad del equipo', () => { const r = calcular(['a', 'b'], 8, 12, { fichadas: [...marcas('a'), marcas('b')[0]] }); assert.equal(r.dias[0].incompletos, 1); assert.equal(r.dias[0].productividad, null) })
test('personal sin asignación no aporta horas y empleados inactivos sí pueden aportar', () => { const r = calcular(['a'], 8, 6, { empleados: [empleado('a', false), { ...empleado('admin'), rol: 'ADMIN' }], fichadas: [...marcas('a'), ...marcas('admin')] }); assert.equal(r.dias[0].horas, 8); assert.equal(r.dias[0].productividad, .75) })
test('vigencia y porcentajes distribuyen horas sin duplicarlas', () => { const r = calcular(['a'], 8, 6, { asignaciones: [asignacion('a', 'gutierrez', fecha, fecha, 50), asignacion('a', 'villa_elisa', fecha, fecha, 50)] }); assert.equal(r.dias[0].horas, 4); assert.equal(r.dias[1].horas, 4); assert.equal(r.resumen[2].horas, 8) })
test('superposición superior al 100 % se rechaza', () => assert.throws(() => validarAsignacionesProductivas([asignacion('a'), asignacion('a', 'villa_elisa', fecha, null, 50)])))
test('fichadas duplicadas no duplican horas', () => { const j = normalizarJornadas([...marcas('a'), marcas('a')[0]]); assert.equal(j[0].minutos, 480); assert.equal(j[0].duplicadas, 1) })
test('varios pares y cruce de medianoche se asignan a la fecha de entrada', () => { const j = normalizarJornadas([{ empleadoId: 'a', fechaHora: new Date('2026-09-02T02:00:00Z'), tipo: 'entrada' }, { empleadoId: 'a', fechaHora: new Date('2026-09-02T06:00:00Z'), tipo: 'salida' }, ...marcas('a', 2)].sort((a,b) => a.fechaHora.getTime()-b.fechaHora.getTime())); assert.equal(j.find(x => x.fecha === fecha)?.minutos, 360) })
test('consolidado suma volúmenes y horas comparables', () => { const r = calcular(['a', 'b'], 8, 12, { asignaciones: [asignacion('a'), asignacion('b', 'villa_elisa')], capacidad: { ...capacidad(6), dias: [{ ...capacidad(6).dias[0], unidades: { ...capacidad(6).dias[0].unidades, villa_elisa: { planchas: 12, sandwiches: 96, paquetes: 2, bruto: 12, rechazos: 0 } } }] } as ReporteCapacidadProductiva }); assert.equal(r.resumen[2].productividad, 18 / 16) })
test('estadísticas de empresa usan un ratio por día con ambas fábricas', () => { const c = capacidad(6); c.dias[0].unidades.villa_elisa = { planchas: 12, sandwiches: 96, paquetes: 2, bruto: 12, rechazos: 0 }; const r = calcular(['a', 'b'], 8, 6, { capacidad: c, asignaciones: [asignacion('a'), asignacion('b', 'villa_elisa')] }); const e = r.estadisticas.find(s => s.clave === 'empresa')!; assert.equal(e.observacionesValidas, 1); assert.equal(e.mediana, 18 / 16) })
test('volumen sin horas conserva planchas pero no devuelve cero', () => { const r = calcular(['a'], 8, 6, { fichadas: [] }); assert.equal(r.dias[0].planchas, 6); assert.equal(r.dias[0].productividad, null); assert.equal(r.resumen[2].productividad, null) })
test('venta sin horas es incidencia operativa; fuente comercial es indirecta', () => { const c = capacidad(null); c.dias[0].unidades.villa_elisa = { planchas: 6, sandwiches: 48, paquetes: 1, bruto: 6, rechazos: 0 }; const r = calcular(['a'], 8, null, { capacidad: c, asignaciones: [asignacion('a', 'villa_elisa')], fichadas: [] }); assert.equal(r.dias[1].origen, 'indirecto'); assert.ok(r.incidencias.some(i => i.tipo === 'venta_sin_horas' && i.clase === 'operativa')) })
test('semanas comienzan en lunes y móviles requieren ventana completa', () => { const r = calcular(['a'], 8, 6, { capacidad: capacidad(6, [dia(1), dia(2), dia(3), dia(4), dia(5), dia(6), dia(7)]) }); assert.equal(r.semanal.find(s => s.clave === 'gutierrez')?.lunes, '2026-08-31'); assert.equal(r.moviles.filter(m => m.ventana === 14).length, 0) })
test('familia y origen no fabrican productividad específica', () => { const c = capacidad(6); c.filtros.familia = 'Premium'; assert.throws(() => calcular(['a'], 8, 6, { capacidad: c })) })
test('la API laboral exige Reportes y la configuración ADMIN', () => { assert.equal(canAccessPath('/api/reportes/productividad-laboral', { permisos: { permisoReportes: true } }), true); assert.equal(canAccessPath('/api/reportes/productividad-laboral', {}), false); assert.equal(canAccessPath('/api/reportes/productividad-laboral/equipos', { permisos: { permisoReportes: true } }), false); assert.equal(canAccessPath('/api/reportes/productividad-laboral/equipos', { rol: 'ADMIN' }), true) })
test('el legajo asigna automáticamente operarios a la fábrica confirmada, sin sector', () => {
    const r = calcular(['a'], 8, 6, { asignaciones: [] })
    assert.equal(r.dias[0].unidad, 'gutierrez')
    assert.equal(r.dias[0].horas, 8)
    assert.equal(r.resumen[0].productividad, .75)
})
test('los locales y ADMIN_OPS quedan excluidos aunque tengan fichadas', () => {
    const r = calcular(['a'], 8, 6, { asignaciones: [], empleados: [{ ...empleado('a'), sedeLegajo: null }, { ...empleado('ops'), rol: 'ADMIN_OPS' }], fichadas: [...marcas('a'), ...marcas('ops')] })
    assert.equal(r.dias[0].horas, 0)
    assert.equal(r.dias[0].productividad, null)
})
test('una selección manual puede excluir al operario incluido por el legajo', () => {
    const r = calcular(['a'], 8, 6, { asignaciones: [asignacion('a', 'sin_capacidad')] })
    assert.equal(r.dias[0].asignados, 0)
    assert.equal(r.dias[0].horas, 0)
    assert.equal(r.dias[0].productividad, null)
    assert.throws(() => validarAsignacionesProductivas([asignacion('a', 'sin_capacidad'), asignacion('a', 'villa_elisa')]))
})
test('dotación pendiente conserva volumen y horas, pero suspende todos los ratios', () => {
    const r = calcular(['a'], 8, 6, { asignaciones: [], dotacionValidada: {} })
    assert.equal(r.dias[0].planchas, 6)
    assert.equal(r.dias[0].horas, 8)
    assert.equal(r.dias[0].productividad, null)
    assert.equal(r.resumen[0].productividad, null)
    assert.equal(r.semanal[0].productividad, null)
    assert.equal(r.dias[0].calidad, 'dotación pendiente de validar')
})
test('empresa no publica ratio si una de las dos fábricas sigue sin validar', () => {
    const c = capacidad(6)
    c.dias[0].unidades.villa_elisa = { planchas: 6, sandwiches: 48, paquetes: 1, bruto: 0, rechazos: 0 }
    const r = calcular(['a', 'b'], 8, 6, { capacidad: c, asignaciones: [asignacion('a'), asignacion('b', 'villa_elisa')], dotacionValidada: { gutierrez: true } })
    assert.equal(r.resumen[0].productividad, .75)
    assert.equal(r.resumen[2].productividad, null)
    assert.equal(r.semanal.find(s => s.clave === 'empresa')?.productividad, null)
})
test('un operario activo sin marcas impide un ratio artificialmente alto', () => {
    const r = calcular(['a', 'b'], 8, 6, { asignaciones: [], fichadas: marcas('a') })
    assert.equal(r.dias[0].sinMarca, 1)
    assert.equal(r.dias[0].productividad, null)
})
test('la actividad histórica conserva al inactivo en un rango estrecho', () => {
    const c = capacidad(6, [dia(15)])
    const r = calcular(['a'], 8, 6, { capacidad: c, empleados: [empleado('a', false)], asignaciones: [], fichadas: [], actividadHistorica: [{ empleadoId: 'a', primera: dia(1), ultima: dia(30) }] })
    assert.equal(r.dias[0].asignados, 1)
    assert.equal(r.dias[0].sinMarca, 1)
})
test('Gutiérrez suma estándar y personalizados antes de dividir por las horas de fábrica', () => {
    const c = capacidad(6)
    c.dias[0].gutierrez = { planchas: 9, sandwiches: 72, paquetes: 1.5, bruto: 6, rechazos: 0 }
    c.dias[0].unidades.gutierrez_personalizados = { planchas: 3, sandwiches: 24, paquetes: .5, bruto: 0, rechazos: 0 }
    const r = calcular(['a'], 8, 6, { capacidad: c, asignaciones: [] })
    assert.equal(r.resumen[0].productividad, 9 / 8)
    assert.deepEqual(r.resumen.map(x => x.clave), ['gutierrez', 'villa_elisa', 'empresa'])
})
test('el promedio del período pondera por horas y no por ratios diarios', () => {
    const c = capacidad(6, [dia(1), dia(2)])
    c.dias[1].gutierrez = { planchas: 18, sandwiches: 144, paquetes: 3, bruto: 18, rechazos: 0 }
    const r = calcular(['a'], 8, 6, { capacidad: c, fichadas: [...marcas('a', 8, dia(1)), ...marcas('a', 12, dia(2))] })
    assert.equal(r.resumen[0].productividad, 24 / 20)
})
test('media hora extra conserva precisión de minutos', () => { const r = calcular(['a'], 8.5); assert.equal(r.dias[0].normales, 8); assert.equal(r.dias[0].extras, .5) })
test('cambio histórico de sede respeta Desde y Hasta', () => {
    const c = capacidad(6, [dia(1), dia(2)])
    const r = calcular(['a'], 8, 6, { capacidad: c, asignaciones: [asignacion('a', 'gutierrez', dia(1), dia(1)), asignacion('a', 'villa_elisa', dia(2), dia(2))], fichadas: [...marcas('a', 8, dia(1)), ...marcas('a', 8, dia(2))] })
    assert.equal(r.dias.find(f => f.fecha === dia(1) && f.unidad === 'gutierrez')?.horas, 8)
    assert.equal(r.dias.find(f => f.fecha === dia(2) && f.unidad === 'gutierrez')?.horas, 0)
    assert.equal(r.dias.find(f => f.fecha === dia(2) && f.unidad === 'villa_elisa')?.horas, 8)
})
test('semana indirecta incluye horas anteriores a la venta sin atribuir producción al día', () => {
    const c = capacidad(null, [dia(1), dia(2)])
    c.dias[1].unidades.villa_elisa = { planchas: 8, sandwiches: 64, paquetes: 1, bruto: 8, rechazos: 0 }
    const r = calcular(['a'], 8, null, { capacidad: c, asignaciones: [asignacion('a', 'villa_elisa')], fichadas: marcas('a', 8, dia(1)), inasistencias: [{ empleadoId: 'a', fecha: new Date('2026-09-02T03:00:00Z'), tipo: 'FRANCO' }] })
    assert.equal(r.dias.find(f => f.fecha === dia(2) && f.unidad === 'villa_elisa')?.productividad, null)
    assert.equal(r.semanal.find(s => s.clave === 'villa_elisa')?.productividad, 1)
})
test('una ficha faltante suspende también la ventana móvil', () => {
    const c = capacidad(6, Array.from({ length: 7 }, (_, i) => dia(i + 1)))
    const r = calcular(['a'], 8, 6, { capacidad: c, fichadas: Array.from({ length: 6 }, (_, i) => marcas('a', 8, dia(i + 1))).flat() })
    assert.equal(r.moviles.find(m => m.clave === 'gutierrez' && m.ventana === 7)?.productividad, null)
})
test('el filtro por sector no permite dividir volumen parcial por horas de fábrica', () => {
    const c = capacidad(6); c.filtros.unidad = 'gutierrez_estandar'
    assert.throws(() => calcular(['a', 'b'], 8, 6, { capacidad: c }), /volumen completo por sede/)
})
test('no se calcula rendimiento marginal de extras sin tiempos de producción', () => { const r = calcular(['a'], 12); assert.equal(r.jornadasTipo.find(j => j.tipo === 'extraordinaria')?.extras, 4); assert.match(r.aclaracion, /marginal/) })
test('Excel conserva los mismos indicadores y hojas de cobertura', async () => {
    const c = capacidad(6)
    Object.assign(c, { fuentes: ['ERP lotes'], referenciaJq24: { planchas: 0, sandwiches: 0, paquetes: 0 }, resumen: [], semanal: [], estadisticas: {}, incidencias: [], calidad: { diasSinCobertura: 0, diasParciales: 0 }, aclaracion: 'Prueba' })
    const r = calcular(['a'], 8, 6, { capacidad: c })
    const { crearLibroProductividadLaboral } = await import('../../app/(dashboard)/reportes/utils/exportUtils')
    const libro = crearLibroProductividadLaboral(r, c)
    assert.ok(libro.SheetNames.includes('Cobertura de datos'))
    assert.ok(libro.SheetNames.includes('Productividad resumen'))
    const celdas = libro.Sheets['Productividad resumen']
    assert.equal(celdas['I5'].v, r.resumen[0].productividad)
})
