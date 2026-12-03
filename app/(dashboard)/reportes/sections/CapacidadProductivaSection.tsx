'use client'

import { useEffect, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import type { RangoFechas } from '../utils/dateUtils'
import type { FiltrosCapacidad, ReporteCapacidadProductiva } from '@/lib/reportes/capacidad-productiva'
import { exportReportToExcel } from '../utils/exportUtils'
import ProductividadLaboralSection from './ProductividadLaboralSection'
import ProyeccionCapacidadSection from './ProyeccionCapacidadSection'
import PlanificacionFiestasSection from './PlanificacionFiestasSection'

const diaArgentina = (fecha: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha)
const numero = (valor: number | null) => valor === null ? 'Sin dato' : valor.toLocaleString('es-AR', { maximumFractionDigits: 2 })
const nombres = { gutierrez_estandar: 'Gut. estándar', gutierrez_personalizados: 'Gut. personalizados', villa_elisa: 'Villa Elisa' }

export default function CapacidadProductivaSection({ rango, revision }: { rango: RangoFechas; revision: number }) {
    const [vista, setVista] = useState<'resumen' | 'evolucion' | 'composicion' | 'auditoria' | 'productividad' | 'productividad_evolucion' | 'dotacion' | 'equipos' | 'auditoria_laboral' | 'proyeccion' | 'fiestas'>('resumen')
    const [unidadMedida, setUnidadMedida] = useState<'planchas' | 'sandwiches' | 'paquetes'>('planchas')
    const [escala, setEscala] = useState<'diaria' | 'semanal'>('diaria')
    const [filtros, setFiltros] = useState<Omit<FiltrosCapacidad, 'desde' | 'hasta'>>({})
    const [reporte, setReporte] = useState<ReporteCapacidadProductiva | null>(null)
    const [cargando, setCargando] = useState(false)
    const [error, setError] = useState('')
    const desde = diaArgentina(rango.desde), hasta = diaArgentina(rango.hasta)
    useEffect(() => {
        const control = new AbortController()
        const params = new URLSearchParams({ desde, hasta, ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)) })
        queueMicrotask(() => { if (!control.signal.aborted) { setCargando(true); setError('') } })
        fetch(`/api/reportes/capacidad-productiva?${params}`, { signal: control.signal })
            .then(async res => {
                const data = await res.json()
                if (!res.ok) throw new Error(data.error ?? 'No se pudo cargar capacidad productiva.')
                setReporte(data)
            })
            .catch(err => { if (err.name !== 'AbortError') { setReporte(null); setError(err.message) } })
            .finally(() => { if (!control.signal.aborted) setCargando(false) })
        return () => control.abort()
    }, [desde, hasta, filtros, revision])

    const cambiarFiltro = (clave: keyof typeof filtros, valor: string) => setFiltros(actual => ({ ...actual, [clave]: valor }))
    const valor = (dato: { planchas: number; sandwiches: number; paquetes: number } | null) => dato ? numero(dato[unidadMedida]) : 'Sin dato'
    const exportar = () => { if (reporte) void exportReportToExcel(reporte, 'capacidad-productiva', desde.slice(5, 7), desde.slice(0, 4)) }
    const serie = escala === 'diaria' ? reporte?.dias.map(d => ({ etiqueta: d.fecha, registrado: d.unidades.gutierrez_estandar?.[unidadMedida] ?? 0,
        estimado: (d.unidades.gutierrez_personalizados?.[unidadMedida] ?? 0) + (d.unidades.villa_elisa?.[unidadMedida] ?? 0) })) ?? []
        : reporte?.semanal.map(s => ({ etiqueta: `${s.desde}–${s.hasta}${s.parcial ? ' (parcial)' : ''}`, registrado: s.registradoUnidades[unidadMedida], estimado: s.estimadoUnidades[unidadMedida] })) ?? []

    return <section style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <h2>Capacidad productiva</h2>
            <button className="btn btn-secondary btn-sm" onClick={exportar} disabled={!reporte || cargando}>Exportar Excel</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setVista('fiestas')}>Planificación de fiestas</button>
        </div>
        <p>Volumen productivo reconstruido. Gutiérrez estándar usa lotes aptos; Gutiérrez personalizados y Villa Elisa usan demanda entregada estimada por fecha de entrega.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <label>Unidad productiva <select className="form-select" value={filtros.unidad ?? ''} onChange={e => cambiarFiltro('unidad', e.target.value)}><option value="">Todas</option><option value="gutierrez_estandar">Gutiérrez estándar</option><option value="gutierrez_personalizados">Gutiérrez personalizados</option><option value="villa_elisa">Villa Elisa</option></select></label>
            <label>Fábrica <select className="form-select" value={filtros.fabrica ?? ''} onChange={e => cambiarFiltro('fabrica', e.target.value)}><option value="">Todas</option><option value="gutierrez">Gutiérrez</option><option value="villa_elisa">Villa Elisa</option></select></label>
            <label>Familia <select className="form-select" value={filtros.familia ?? ''} onChange={e => cambiarFiltro('familia', e.target.value)}><option value="">Todas</option>{['48 Jamón y Queso', '24 Jamón y Queso', '48 Clásicos', '48 Especiales', 'Elegidos comunes', 'Personalizados', 'Premium', 'Otros o no clasificados'].map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Origen <select className="form-select" value={filtros.origen ?? ''} onChange={e => cambiarFiltro('origen', e.target.value)}><option value="">Ambos</option><option value="registrado">Registrado</option><option value="estimado">Estimado</option></select></label>
        </div>
        {cargando && <p>Cargando fuentes…</p>}
        {error && <p role="alert" style={{ color: 'var(--color-danger)' }}>{error}</p>}
        {reporte && <>
            {!reporte.completo && <p role="alert" style={{ padding: 12, background: 'var(--color-warning-light)', fontWeight: 700 }}>Cobertura incompleta: falló la lectura de pedidos. Sólo se muestra el volumen registrado de lotes; el total de la empresa no está disponible.</p>}
            <p style={{ color: 'var(--color-gray-600)' }}>Actualizado: {new Date(reporte.actualizado).toLocaleString('es-AR')} · Fuentes: {reporte.fuentes.join(', ')} · Incidencias: {reporte.calidad.incidencias} · Planchas identificables excluidas: {numero(reporte.calidad.planchasIdentificablesExcluidas)}</p>
            {(filtros.unidad || filtros.fabrica || filtros.origen) && <p>Los filtros por unidad y origen reducen las fuentes que se suman. La ausencia de una fuente no representa cero.</p>}
            <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }} aria-label="Vistas de capacidad">
                {([['resumen', 'Resumen'], ['evolucion', 'Evolución histórica'], ['composicion', 'Composición productiva'], ['auditoria', 'Auditoría de datos'], ['productividad', 'Productividad laboral'], ['productividad_evolucion', 'Evolución laboral'], ['dotacion', 'Dotación y asistencia'], ['equipos', 'Personal por sede'], ['auditoria_laboral', 'Auditoría laboral'], ['proyeccion', 'Proyección y escenarios'], ['fiestas', 'Planificación de fiestas']] as const).map(([key, label]) =>
                    <button key={key} className={`btn btn-sm ${vista === key ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setVista(key)}>{label}</button>)}
            </nav>
            {vista === 'resumen' && <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
                    {reporte.resumen.map(r => <div key={r.clave} className="card" style={{ padding: 16 }}>
                        <h3>{r.nombre}</h3><strong>{reporte.completo || r.clave === 'gutierrez_estandar' ? numero(r.total.planchas) + ' planchas' : 'Sin consolidado disponible'}</strong><p>{reporte.completo || r.clave === 'gutierrez_estandar' ? `${numero(r.total.sandwiches)} sándwiches · ${numero(r.total.paquetes)} paquetes equivalentes` : 'Fuente de pedidos no disponible'}</p>
                        <p>Registrado: {numero(r.registrado.planchas)} · Estimado: {numero(r.estimado.planchas)}</p>
                        <p>Días con datos: {r.diasConDatos} · Promedio observado: {numero(r.promedioObservado)} · Registrado: {numero(r.porcentajeRegistrado)}%</p>
                    </div>)}
                </div>
                <h3>Estadísticas preliminares del consolidado</h3>
                {reporte.completo && <p><strong>24 Jamón y Queso:</strong> {numero(reporte.referenciaJq24.planchas)} planchas en {numero(reporte.referenciaJq24.paquetes)} paquetes entregados. Se arman desde paquetes de 48 y ya están contenidos en el volumen registrado; esta referencia no se suma.</p>}
                {!reporte.completo && <p>Las estadísticas consolidadas quedan suspendidas hasta recuperar la fuente de pedidos.</p>}
                {reporte.completo && <>
                <p>Observaciones: {reporte.estadisticas.observaciones} · Promedio diario: {numero(reporte.estadisticas.promedioDiario)} · Mediana: {numero(reporte.estadisticas.mediana)} · P75: {numero(reporte.estadisticas.p75)} · P90: {numero(reporte.estadisticas.p90)} planchas</p>
                <p>Máxima demanda diaria atendida: {numero(reporte.estadisticas.maximo)} ({reporte.estadisticas.fechaMaximo ?? 'sin fecha'}) · Promedio semanal: {numero(reporte.estadisticas.promedioSemanal)} · Promedio de hasta diez mejores días: {numero(reporte.estadisticas.promedioTop10)}</p>
                <p>Mejor tramo de 3 días: {numero(reporte.estadisticas.mejor3?.planchas ?? null)} · 4 días: {numero(reporte.estadisticas.mejor4?.planchas ?? null)} · 5 días: {numero(reporte.estadisticas.mejor5?.planchas ?? null)} planchas. Sólo se consideran tramos de cobertura completa.</p>
                </>}
                <p>{reporte.aclaracion}</p>
            </>}
            {vista === 'evolucion' && <>
                <div style={{ display: 'flex', gap: 8 }}><select className="form-select" value={escala} onChange={e => setEscala(e.target.value as typeof escala)}><option value="diaria">Diaria</option><option value="semanal">Semanal</option></select>
                    <select className="form-select" value={unidadMedida} onChange={e => setUnidadMedida(e.target.value as typeof unidadMedida)}><option value="planchas">Planchas</option><option value="sandwiches">Sándwiches</option><option value="paquetes">Paquetes equivalentes</option></select></div>
                <div style={{ maxHeight: 380 }}><Bar data={{ labels: serie.map(s => s.etiqueta), datasets: [
                    { label: 'Registrado (lotes)', data: serie.map(s => s.registrado), backgroundColor: '#2563eb' },
                    { label: 'Estimado (entregas)', data: serie.map(s => s.estimado), backgroundColor: '#f59e0b' }] }} options={{ responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true } } }} /></div>
                <p>El gráfico muestra {unidadMedida === 'planchas' ? 'planchas' : unidadMedida === 'sandwiches' ? 'sándwiches' : 'paquetes equivalentes'}. Las barras sin cobertura completa son parciales; consultá la calidad en la tabla.</p>
                <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Fecha</th><th>Gut. estándar</th><th>Gut. personalizados</th><th>Total Gut.</th><th>Villa Elisa</th><th>Total empresa</th><th>Calidad</th></tr></thead><tbody>
                    {reporte.dias.map(d => <tr key={d.fecha}><td>{d.fecha}</td><td>{valor(d.unidades.gutierrez_estandar)}</td><td>{reporte.completo ? valor(d.unidades.gutierrez_personalizados) : 'No disponible'}</td><td>{reporte.completo ? valor(d.gutierrez) : 'No disponible'}</td><td>{reporte.completo ? valor(d.unidades.villa_elisa) : 'No disponible'}</td><td>{reporte.completo ? valor(d.empresa) : 'No disponible'}</td><td>{reporte.completo ? d.calidad : 'fuente incompleta'}</td></tr>)}
                </tbody></table></div>
                <h3>Semanas de lunes a domingo</h3><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Desde</th><th>Hasta</th><th>Registrado</th><th>Estimado</th><th>Total (planchas)</th><th>Cobertura</th></tr></thead><tbody>{reporte.semanal.map(s => <tr key={s.lunes}><td>{s.desde}</td><td>{s.hasta}</td><td>{numero(s.registrado)}</td><td>{reporte.completo ? numero(s.estimado) : 'No disponible'}</td><td>{reporte.completo ? numero(s.planchas) : 'No disponible'}</td><td>{reporte.completo ? `${s.parcial ? 'Semana parcial · ' : ''}${s.calidad}` : 'fuente incompleta'}</td></tr>)}</tbody></table></div>
            </>}
            {vista === 'composicion' && <><p>Familias mutuamente excluyentes. Los sabores Premium usan la lista confirmada por operación.</p><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Unidad</th><th>Familia</th><th>Planchas</th><th>Sándwiches</th><th>Paquetes equivalentes</th></tr></thead><tbody>{reporte.composicion.map(c => <tr key={`${c.unidad}:${c.familia}`}><td>{nombres[c.unidad]}</td><td>{c.familia}</td><td>{numero(c.planchas)}</td><td>{numero(c.sandwiches)}</td><td>{numero(c.paquetes)}</td></tr>)}</tbody></table></div>{reporte.completo && <p>Referencia comercial, no aditiva: 24 Jamón y Queso entregados, {numero(reporte.referenciaJq24.planchas)} planchas ({numero(reporte.referenciaJq24.paquetes)} paquetes), armados desde producción de 48.</p>}</>}
            {vista === 'auditoria' && <><p>Incidencias: {reporte.calidad.incidencias} · Días sin cobertura verificable: {reporte.calidad.diasSinCobertura} · Días parciales: {reporte.calidad.diasParciales}. El volumen excluido se contabiliza sólo cuando puede determinarse.</p><div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Fuente</th><th>ID</th><th>Fecha</th><th>Producto</th><th>Cantidad</th><th>Motivo</th><th>Planchas excluidas</th></tr></thead><tbody>{reporte.incidencias.map((i, n) => <tr key={`${i.origen}:${i.id}:${n}`}><td>{i.origen}</td><td>{i.id}</td><td>{i.fecha ?? 'Sin fecha'}</td><td>{i.producto}</td><td>{i.cantidad}</td><td>{i.motivo}</td><td>{numero(i.planchasExcluidas)}</td></tr>)}</tbody></table></div></>}
            {['productividad', 'productividad_evolucion', 'dotacion', 'equipos', 'auditoria_laboral'].includes(vista) && <ProductividadLaboralSection vista={vista as 'productividad' | 'productividad_evolucion' | 'dotacion' | 'equipos' | 'auditoria_laboral'} filtros={{ desde, hasta, ...filtros }} capacidad={reporte} revision={revision} />}
            {vista === 'proyeccion' && <ProyeccionCapacidadSection desdeInicial={desde} hastaInicial={hasta} />}
        </>}
        {vista === 'fiestas' && <PlanificacionFiestasSection />}
    </section>
}
