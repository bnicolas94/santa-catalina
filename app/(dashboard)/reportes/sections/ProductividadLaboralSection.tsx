'use client'

import { useEffect, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import type { FiltrosCapacidad, ReporteCapacidadProductiva } from '@/lib/reportes/capacidad-productiva'
import type { DestinoProductivo, ReporteProductividadLaboral, SedeProductiva } from '@/lib/reportes/productividad-laboral'
import { exportProductividadLaboralToExcel } from '../utils/exportUtils'

type Vista = 'productividad' | 'productividad_evolucion' | 'dotacion' | 'equipos' | 'auditoria_laboral'
type Configuracion = { empleados: Array<{ id: string; nombre: string; apellido: string | null; rol: string; activo: boolean; ubicacion: { nombre: string; tipo: string } | null }>; asignaciones: Array<{ id: string; empleadoId: string; unidad: DestinoProductivo; desde: string; hasta: string | null; porcentaje: number; retrospectiva: boolean; observaciones: string | null }>; validaciones: Array<{ id: string; sede: SedeProductiva; desde: string; hasta: string; observaciones: string; createdAt: string; vigente: boolean }>; auditoria: Array<{ id: string; accion: string; createdAt: string; autor: { nombre: string; apellido: string | null } }> }
type SeleccionProductiva = DestinoProductivo | 'automatico'
const unidades: Record<string, string> = { gutierrez: 'Gutiérrez', villa_elisa: 'Villa Elisa', sin_capacidad: 'No aporta capacidad', empresa: 'Total empresa' }
const nombresMix: Record<string, string> = { ...unidades, gutierrez_estandar: 'Gutiérrez estándar', gutierrez_personalizados: 'Gutiérrez personalizados' }
const num = (n: number | null) => n === null ? 'No disponible' : n.toLocaleString('es-AR', { maximumFractionDigits: 2 })

export default function ProductividadLaboralSection({ vista, filtros, capacidad, revision }: { vista: Vista; filtros: FiltrosCapacidad; capacidad: ReporteCapacidadProductiva; revision: number }) {
    const [reporte, setReporte] = useState<ReporteProductividadLaboral | null>(null)
    const [config, setConfig] = useState<Configuracion | null>(null)
    const [error, setError] = useState('')
    const [cargando, setCargando] = useState(false)
    const [detalle, setDetalle] = useState(false)
    const [unidad, setUnidad] = useState('empresa')
    const [escala, setEscala] = useState<'diaria' | 'semanal' | 'movil'>('semanal')
    const [ventana, setVentana] = useState(7)
    const [form, setForm] = useState({ id: '', empleadoId: '', unidad: 'gutierrez' as DestinoProductivo, desde: filtros.desde, hasta: '', porcentaje: 100, retrospectiva: false, observaciones: '' })
    const [seleccion, setSeleccion] = useState<Record<string, SeleccionProductiva>>({})
    const [motivoSeleccion, setMotivoSeleccion] = useState('')
    const [filtroEmpleados, setFiltroEmpleados] = useState('')
    const [guardandoEmpleado, setGuardandoEmpleado] = useState<string | null>(null)
    const [validacion, setValidacion] = useState({ sede: 'gutierrez' as SedeProductiva, desde: filtros.desde, hasta: filtros.hasta, observaciones: '' })
    const [revisionConfig, setRevisionConfig] = useState(0)
    const bloqueado = !!filtros.unidad || !!filtros.familia || !!filtros.origen
    useEffect(() => { if (filtros.fabrica === 'villa_elisa') setUnidad('villa_elisa'); else if (filtros.fabrica === 'gutierrez') setUnidad('gutierrez'); else setUnidad('empresa') }, [filtros.fabrica])
    useEffect(() => {
        if (bloqueado) return
        const control = new AbortController()
        const params = new URLSearchParams({ desde: filtros.desde, hasta: filtros.hasta, ...(filtros.fabrica ? { fabrica: filtros.fabrica } : {}), ...(detalle ? { detalle: '1' } : {}) })
        queueMicrotask(() => { if (!control.signal.aborted) { setCargando(true); setError('') } })
        fetch(`/api/reportes/productividad-laboral?${params}`, { signal: control.signal }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setReporte(d) })
            .catch(e => { if (e.name !== 'AbortError') { setReporte(null); setError(e.message) } }).finally(() => { if (!control.signal.aborted) setCargando(false) })
        return () => control.abort()
    }, [filtros.desde, filtros.hasta, filtros.unidad, filtros.fabrica, bloqueado, detalle, revision, revisionConfig])
    useEffect(() => {
        if (vista !== 'equipos') return
        fetch('/api/reportes/productividad-laboral/equipos').then(async r => { if (r.status === 403) return null; const d = await r.json(); if (!r.ok) throw new Error(d.error); return d })
            .then(setConfig).catch(e => setError(e.message))
    }, [vista, revisionConfig])
    useEffect(() => {
        if (!config) return
        const valores: Record<string, SeleccionProductiva> = {}
        for (const empleado of config.empleados) {
            const exacta = config.asignaciones.find(a => a.empleadoId === empleado.id && a.desde.slice(0, 10) === filtros.desde && a.hasta?.slice(0, 10) === filtros.hasta)
            valores[empleado.id] = exacta?.unidad ?? 'automatico'
        }
        setSeleccion(valores)
    }, [config, filtros.desde, filtros.hasta])
    const asignacionExacta = (empleadoId: string) => config?.asignaciones.find(a => a.empleadoId === empleadoId && a.desde.slice(0, 10) === filtros.desde && a.hasta?.slice(0, 10) === filtros.hasta)
    const asignacionSuperpuesta = (empleadoId: string) => config?.asignaciones.some(a => a.empleadoId === empleadoId && a.id !== asignacionExacta(empleadoId)?.id && a.desde.slice(0, 10) <= filtros.hasta && (!a.hasta || a.hasta.slice(0, 10) >= filtros.desde))
    const guardarSeleccion = async (empleadoId: string) => {
        const actual = asignacionExacta(empleadoId)
        const destino = seleccion[empleadoId] ?? 'automatico'
        if (asignacionSuperpuesta(empleadoId) || (destino !== 'automatico' && !motivoSeleccion.trim())) { setError('Revisá excepciones superpuestas e indicá un respaldo para el cambio.'); return }
        setGuardandoEmpleado(empleadoId); setError('')
        try {
            const borrar = destino === 'automatico'
            const body = borrar ? actual : { id: actual?.id, empleadoId, unidad: destino, desde: filtros.desde, hasta: filtros.hasta, porcentaje: 100, retrospectiva: true, observaciones: motivoSeleccion.trim() }
            if (!body) return
            const r = await fetch('/api/reportes/productividad-laboral/equipos', { method: borrar ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
            const d = await r.json(); if (!r.ok) throw new Error(d.error)
            setRevisionConfig(n => n + 1)
        } catch (e) { setError((e as Error).message) } finally { setGuardandoEmpleado(null) }
    }
    const guardar = async (borrar = false) => {
        setError('')
        try {
            const r = await fetch('/api/reportes/productividad-laboral/equipos', { method: borrar ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
            const d = await r.json(); if (!r.ok) throw new Error(d.error)
            setForm({ id: '', empleadoId: '', unidad: 'gutierrez', desde: filtros.desde, hasta: '', porcentaje: 100, retrospectiva: false, observaciones: '' })
            setRevisionConfig(n => n + 1)
        } catch (e) { setError((e as Error).message) }
    }
    const eliminar = async (a: Configuracion['asignaciones'][number]) => {
        if (!window.confirm('¿Eliminar esta asignación productiva? El cambio quedará auditado.')) return
        try {
            const r = await fetch('/api/reportes/productividad-laboral/equipos', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...a, desde: a.desde.slice(0, 10), hasta: a.hasta?.slice(0, 10) ?? null }) })
            const d = await r.json(); if (!r.ok) throw new Error(d.error)
            setRevisionConfig(n => n + 1)
        } catch (e) { setError((e as Error).message) }
    }
    const guardarValidacion = async (id?: string) => {
        if (id && !window.confirm('¿Revocar la validación de dotación? Los ratios del período dejarán de estar disponibles.')) return
        setError('')
        try {
            const r = await fetch('/api/reportes/productividad-laboral/equipos', { method: id ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'validar_dotacion', ...(id ? { id } : validacion) }) })
            const d = await r.json(); if (!r.ok) throw new Error(d.error)
            setValidacion({ sede: 'gutierrez', desde: filtros.desde, hasta: filtros.hasta, observaciones: '' })
            setRevisionConfig(n => n + 1)
        } catch (e) { setError((e as Error).message) }
    }
    const series = escala === 'diaria' ? reporte?.dias.filter(d => unidad === 'empresa' || d.unidad === unidad).map(d => ({ etiqueta: `${d.fecha} ${unidades[d.unidad]}`, productividad: d.productividad, horas: d.horas, extras: d.extras }))
        : escala === 'semanal' ? reporte?.semanal.filter(s => s.clave === unidad).map(s => ({ etiqueta: s.desde, productividad: s.productividad, horas: s.horas, extras: s.extras }))
        : reporte?.moviles.filter(m => m.clave === unidad && m.ventana === ventana).map(m => ({ etiqueta: m.hasta, productividad: m.productividad, horas: m.horas, extras: m.extras }))
    return <div>
        {bloqueado && <p role="alert">Quitá los filtros por unidad, familia y origen: las horas corresponden a toda la fábrica y no se separan por sector o producto.</p>}
        {cargando && <p>Cargando asistencia y productividad…</p>}{error && <p role="alert" style={{ color: 'var(--color-danger)' }}>{error}</p>}
        {reporte && !bloqueado && <>
            <p>{reporte.aclaracion}</p>
            {reporte.resumen.some(r => !r.dotacionValidada) && <p role="alert" style={{ padding: 12, background: 'var(--color-warning-light)' }}>Dotación pendiente de validar: se muestran horas y planchas por sede, pero la productividad queda no disponible para evitar un denominador incompleto.</p>}
            <button className="btn btn-secondary btn-sm" onClick={() => exportProductividadLaboralToExcel(reporte, capacidad)}>Exportar Excel CAP-001 + CAP-002</button>
            {vista === 'productividad' && <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10, marginTop: 14 }}>{reporte.resumen.filter(r => r.clave === 'empresa' || reporte.resumen.length === 1).map(r => [
                    ['Horas-persona', num(r.horas)], ['Normales', num(r.normales)], ['Extras operativas', num(r.extras)], ['Dotación presente promedio', num(r.presentesPromedio)],
                    ['Planchas/hora-persona', num(r.productividad)], ['Planchas/hora de fábrica', 'No disponible: faltan turnos simultáneos verificados'], ['Cobertura comparable', `${num(r.cobertura * 100)} %`], ['Volumen comparable', num(r.planchasComparables)],
                ].map(([titulo, valor]) => <div className="card" style={{ padding: 12 }} key={titulo}><strong>{titulo}</strong><p>{valor}</p></div>))}</div>
                <h3>Comparación por fábrica</h3><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Sede</th><th>Origen</th><th>Planchas</th><th>Horas-persona</th><th>Productividad</th><th>Cobertura</th></tr></thead><tbody>{reporte.resumen.map(r => <tr key={r.clave}><td>{r.nombre}</td><td>{r.origen}</td><td>{num(r.planchas)}</td><td>{num(r.horas)}</td><td>{num(r.productividad)}</td><td>{num(r.cobertura * 100)} %</td></tr>)}</tbody></table></div>
                <p>Gutiérrez combina lotes estándar y ventas personalizadas en un único volumen de fábrica. El bruto y los rechazos de los lotes siguen visibles en CAP-001; no se calcula un ratio laboral separado para estándar o personalizados.</p>
                <h3>Estadísticas diarias válidas</h3><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Unidad</th><th>P25</th><th>Mediana</th><th>P75</th><th>P90</th><th>Válidas</th><th>Excluidas</th></tr></thead><tbody>{reporte.estadisticas.map(s => <tr key={s.clave}><td>{unidades[s.clave]}</td><td>{num(s.p25)}</td><td>{num(s.mediana)}</td><td>{num(s.p75)}</td><td>{num(s.p90)}</td><td>{s.observacionesValidas}</td><td>{s.observacionesExcluidas}</td></tr>)}</tbody></table></div>
                <h3>Jornadas normales y extraordinarias</h3><p>Comparación descriptiva: el volumen no está desglosado entre horas normales y extras.</p><table className="data-table"><thead><tr><th>Tipo</th><th>Jornadas</th><th>Extras</th><th>Productividad conjunta</th></tr></thead><tbody>{reporte.jornadasTipo.map(j => <tr key={j.tipo}><td>{j.tipo}</td><td>{j.jornadas}</td><td>{num(j.extras)}</td><td>{num(j.productividad)}</td></tr>)}</tbody></table>
                <h3>Composición del período</h3><p>Mix de CAP-001, sin tiempos teóricos por familia.</p><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Unidad</th><th>Familia</th><th>Planchas</th></tr></thead><tbody>{reporte.mix.map((m, i) => <tr key={i}><td>{nombresMix[m.unidad]}</td><td>{m.familia}</td><td>{num(m.planchas)}</td></tr>)}</tbody></table></div>
            </>}
            {vista === 'productividad_evolucion' && <>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><label>Fábrica <select className="form-select" value={unidad} onChange={e => setUnidad(e.target.value)}>{Object.entries(unidades).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                    <label>Escala <select className="form-select" value={escala} onChange={e => setEscala(e.target.value as typeof escala)}><option value="diaria">Diaria orientativa</option><option value="semanal">Semanal</option><option value="movil">Móvil</option></select></label>
                    {escala === 'movil' && <label>Días <select className="form-select" value={ventana} onChange={e => setVentana(Number(e.target.value))}>{[7, 14, 28].map(n => <option key={n}>{n}</option>)}</select></label>}</div>
                <div style={{ height: 320 }}><Bar data={{ labels: series?.map(s => s.etiqueta) ?? [], datasets: [{ label: 'Planchas/hora-persona', data: series?.map(s => s.productividad) ?? [], backgroundColor: '#2563eb' }] }} options={{ responsive: true, maintainAspectRatio: false }} /></div>
                <h3>Evolución diaria y calidad</h3><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Fecha</th><th>Fábrica</th><th>Planchas</th><th>Presentes</th><th>Normales</th><th>Extras</th><th>Horas</th><th>Productividad</th><th>Calidad</th></tr></thead><tbody>{reporte.dias.filter(d => unidad === 'empresa' || d.unidad === unidad).map(d => <tr key={`${d.fecha}:${d.unidad}`}><td>{d.fecha}</td><td>{unidades[d.unidad]}</td><td>{num(d.planchas)}</td><td>{d.presentes}</td><td>{num(d.normales)}</td><td>{num(d.extras)}</td><td>{num(d.horas)}</td><td>{num(d.productividad)}</td><td>{d.calidad}</td></tr>)}</tbody></table></div>
            </>}
            {vista === 'dotacion' && <>
                <h3>Dotación y asistencia agregada</h3><p>Se identifican automáticamente operarios `PRODUCCION` de sedes `FABRICA` durante el período confirmado. La referencia histórica de 10 en Gutiérrez y 5 en Villa Elisa sigue pendiente de contrastar con el padrón. Horas sin sede del personal parcialmente asignado: {num(reporte.horasSinAsignarDePersonalParcial)}.</p>
                <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Fecha</th><th>Fábrica</th><th>Asignados</th><th>Presentes</th><th>Ausentes</th><th>Incompletos</th><th>Sin fichadas</th><th>Horas</th><th>Programadas verificables</th></tr></thead><tbody>{reporte.dias.map(d => <tr key={`${d.fecha}:${d.unidad}`}><td>{d.fecha}</td><td>{unidades[d.unidad]}</td><td>{d.asignados}</td><td>{d.presentes}</td><td>{d.ausentes}</td><td>{d.incompletos}</td><td>{d.sinMarca}</td><td>{num(d.horas)}</td><td>{num(d.programadas)}</td></tr>)}</tbody></table></div>
                {!detalle && <button className="btn btn-secondary btn-sm" onClick={() => setDetalle(true)}>Ver detalle individual (requiere Asistencia)</button>}
                {detalle && reporte.detalle && <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Fecha</th><th>Unidad</th><th>Empleado</th><th>Distribución</th><th>Horas</th><th>Normales</th><th>Extras</th><th>Estado</th></tr></thead><tbody>{reporte.detalle.map((d, i) => <tr key={i}><td>{d.fecha}</td><td>{unidades[d.unidad]}</td><td>{d.nombre}</td><td>{d.porcentaje} %</td><td>{num(d.horas)}</td><td>{num(d.normales)}</td><td>{num(d.extras)}</td><td>{d.estado}</td></tr>)}</tbody></table></div>}
            </>}
            {vista === 'auditoria_laboral' && <><h3>Auditoría de productividad</h3><p>Incidencias de datos y situaciones operativas legítimas se muestran por separado. No se modifica ninguna fichada ni venta.</p><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Fecha</th><th>Unidad</th><th>Clase</th><th>Tipo</th><th>Detalle</th></tr></thead><tbody>{reporte.incidencias.map((i, n) => <tr key={n}><td>{i.fecha}</td><td>{i.unidad ? unidades[i.unidad] : 'Sin unidad'}</td><td>{i.clase}</td><td>{i.tipo}</td><td>{i.detalle}</td></tr>)}</tbody></table></div></>}
        </>}
        {vista === 'equipos' && <><h3>Personal productivo por sede</h3><p>Entre el 01/09 y el 30/11/2026 se toma automáticamente la sede del legajo para empleados `PRODUCCION` de sedes `FABRICA`. Los locales y `ADMIN_OPS` se excluyen. Las excepciones se cargan por empleado y fechas inclusivas; sólo ADMIN puede editarlas.</p>
            {!config && <p>La configuración individual requiere acceso de ADMIN.</p>}
            {config && <>
                <p>Operarios activos identificados hoy en el legajo: {config.empleados.filter(e => e.activo && e.rol === 'PRODUCCION' && e.ubicacion?.tipo === 'FABRICA' && e.ubicacion.nombre === 'Central').length} en Central y {config.empleados.filter(e => e.activo && e.rol === 'PRODUCCION' && e.ubicacion?.tipo === 'FABRICA' && e.ubicacion.nombre === 'Villa Elisa').length} en Villa Elisa. La referencia 10/5 sigue pendiente de contrastar.</p>
                <fieldset className="card" style={{ padding: 14, marginBottom: 16 }}><legend>Quién aporta capacidad por sede</legend>
                    <p>Selección para {filtros.desde} a {filtros.hasta}. “Según legajo” incluye automáticamente sólo personal PRODUCCION de una fábrica. Elegí otra fábrica o “No aporta capacidad” para corregir el cálculo en este período. Cada cambio queda auditado; revisá después la validación de dotación.</p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}><label>Buscar empleado <input className="form-control" value={filtroEmpleados} onChange={e => setFiltroEmpleados(e.target.value)} /></label><label>Respaldo del cambio <input className="form-control" maxLength={500} value={motivoSeleccion} onChange={e => setMotivoSeleccion(e.target.value)} placeholder="Motivo de la corrección" /></label></div>
                    <div style={{ overflowX: 'auto', maxHeight: 440, overflowY: 'auto' }}><table className="data-table"><thead><tr><th>Empleado</th><th>Legajo</th><th>Capacidad en el período</th><th></th></tr></thead><tbody>{config.empleados.filter(e => e.rol !== 'ADMIN_OPS' && `${e.nombre} ${e.apellido ?? ''} ${e.ubicacion?.nombre ?? ''}`.toLocaleLowerCase('es-AR').includes(filtroEmpleados.toLocaleLowerCase('es-AR'))).map(e => { const actual = asignacionExacta(e.id); const superpuesta = asignacionSuperpuesta(e.id); const legajo = e.rol === 'PRODUCCION' && e.ubicacion?.tipo === 'FABRICA' ? e.ubicacion.nombre === 'Central' ? 'Gutiérrez' : e.ubicacion.nombre === 'Villa Elisa' ? 'Villa Elisa' : 'Ninguna' : 'Ninguna'; const elegido = seleccion[e.id] ?? 'automatico'; return <tr key={e.id}><td>{e.nombre} {e.apellido ?? ''}{e.activo ? '' : ' (inactivo)'}</td><td>{legajo}</td><td><select className="form-select" aria-label={`Capacidad de ${e.nombre} ${e.apellido ?? ''}`} value={elegido} disabled={superpuesta} onChange={evento => setSeleccion({ ...seleccion, [e.id]: evento.target.value as SeleccionProductiva })}><option value="automatico">Según legajo ({legajo})</option><option value="gutierrez">Gutiérrez</option><option value="villa_elisa">Villa Elisa</option><option value="sin_capacidad">No aporta capacidad</option></select>{superpuesta && <small>Hay una excepción con otras fechas; editala abajo.</small>}</td><td><button className="btn btn-primary btn-sm" type="button" disabled={!!superpuesta || guardandoEmpleado === e.id || (actual?.unidad ?? 'automatico') === elegido} onClick={() => void guardarSeleccion(e.id)}>{guardandoEmpleado === e.id ? 'Guardando…' : 'Guardar'}</button></td></tr> })}</tbody></table></div>
                    <p><small>ADMIN_OPS está excluido siempre. Para dividir una jornada entre fábricas o usar otras fechas, utilizá las excepciones detalladas.</small></p>
                </fieldset>
                <h4>Excepciones de sede o función</h4>
                <form onSubmit={e => { e.preventDefault(); void guardar() }} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <label>Empleado <select required className="form-select" value={form.empleadoId} onChange={e => setForm({ ...form, empleadoId: e.target.value })}><option value="">Seleccionar</option>{config.empleados.filter(e => e.rol !== 'ADMIN_OPS').map(e => <option key={e.id} value={e.id}>{e.nombre} {e.apellido ?? ''} · {e.ubicacion?.nombre ?? 'Sin sede'}{e.activo ? '' : ' (inactivo)'}</option>)}</select></label>
                    <label>Fábrica <select className="form-select" value={form.unidad} onChange={e => setForm({ ...form, unidad: e.target.value as DestinoProductivo, porcentaje: e.target.value === 'sin_capacidad' ? 100 : form.porcentaje })}><option value="gutierrez">Gutiérrez</option><option value="villa_elisa">Villa Elisa</option><option value="sin_capacidad">No aporta capacidad</option></select></label>
                    <label>Desde <input className="form-control" type="date" required value={form.desde} onChange={e => setForm({ ...form, desde: e.target.value })} /></label><label>Hasta <input className="form-control" type="date" value={form.hasta} onChange={e => setForm({ ...form, hasta: e.target.value })} /></label>
                    <label>Porcentaje <input className="form-control" type="number" min="1" max="100" required disabled={form.unidad === 'sin_capacidad'} value={form.porcentaje} onChange={e => setForm({ ...form, porcentaje: Number(e.target.value) })} /></label>
                    <label><input type="checkbox" checked={form.retrospectiva} onChange={e => setForm({ ...form, retrospectiva: e.target.checked })} /> Retrospectiva confirmada</label>
                    <label>Respaldo <input className="form-control" maxLength={500} value={form.observaciones} onChange={e => setForm({ ...form, observaciones: e.target.value })} /></label>
                    <button className="btn btn-primary btn-sm" type="submit">{form.id ? 'Actualizar' : 'Agregar'}</button>{form.id && <button className="btn btn-secondary btn-sm" type="button" onClick={() => setForm({ id: '', empleadoId: '', unidad: 'gutierrez', desde: filtros.desde, hasta: '', porcentaje: 100, retrospectiva: false, observaciones: '' })}>Cancelar</button>}
                </form>
                <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Empleado</th><th>Fábrica</th><th>Desde</th><th>Hasta</th><th>%</th><th>Retrospectiva</th><th>Respaldo</th><th></th></tr></thead><tbody>{config.asignaciones.map(a => <tr key={a.id}><td>{config.empleados.find(e => e.id === a.empleadoId)?.nombre ?? a.empleadoId}</td><td>{unidades[a.unidad]}</td><td>{a.desde.slice(0, 10)}</td><td>{a.hasta?.slice(0, 10) ?? 'Abierta'}</td><td>{a.porcentaje}</td><td>{a.retrospectiva ? 'Sí' : 'No'}</td><td>{a.observaciones}</td><td><button className="btn btn-secondary btn-sm" onClick={() => setForm({ id: a.id, empleadoId: a.empleadoId, unidad: a.unidad, desde: a.desde.slice(0, 10), hasta: a.hasta?.slice(0, 10) ?? '', porcentaje: a.porcentaje, retrospectiva: a.retrospectiva, observaciones: a.observaciones ?? '' })}>Editar</button> <button className="btn btn-secondary btn-sm" onClick={() => void eliminar(a)}>Eliminar</button></td></tr>)}</tbody></table></div>
                <h4>Validación de la dotación</h4><p>Confirmá una fábrica y un período sólo después de revisar el padrón completo de operarios. Sin esta confirmación, el volumen y las horas se muestran, pero los ratios quedan no disponibles.</p>
                <form onSubmit={e => { e.preventDefault(); void guardarValidacion() }} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><label>Fábrica <select className="form-select" value={validacion.sede} onChange={e => setValidacion({ ...validacion, sede: e.target.value as SedeProductiva })}><option value="gutierrez">Gutiérrez</option><option value="villa_elisa">Villa Elisa</option></select></label><label>Desde <input className="form-control" type="date" required value={validacion.desde} onChange={e => setValidacion({ ...validacion, desde: e.target.value })} /></label><label>Hasta <input className="form-control" type="date" required value={validacion.hasta} onChange={e => setValidacion({ ...validacion, hasta: e.target.value })} /></label><label>Respaldo <input className="form-control" required maxLength={500} value={validacion.observaciones} onChange={e => setValidacion({ ...validacion, observaciones: e.target.value })} /></label><button className="btn btn-primary btn-sm" type="submit">Confirmar dotación</button></form>
                <ul>{config.validaciones.map(v => <li key={v.id}>{unidades[v.sede]} · {v.desde} a {v.hasta} · {v.vigente ? 'Vigente' : 'Desactualizada: revisar padrón'} · {v.observaciones} <button className="btn btn-secondary btn-sm" onClick={() => void guardarValidacion(v.id)}>Revocar</button></li>)}</ul>
                <h4>Últimos cambios</h4><ul>{config.auditoria.map(a => <li key={a.id}>{a.createdAt.slice(0, 16)} · {a.accion} · {a.autor.nombre} {a.autor.apellido ?? ''}</li>)}</ul>
            </>}
        </>}
    </div>
}
