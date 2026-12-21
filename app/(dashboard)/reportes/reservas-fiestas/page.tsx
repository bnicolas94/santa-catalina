'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { excelFiestas } from '@/lib/reportes/excel-fiestas'
import type { obtenerReporteReservasFiestas } from '@/lib/services/reporte-reservas-fiestas.service'

type Datos = Awaited<ReturnType<typeof obtenerReporteReservasFiestas>>
type ProduccionManual = { id: string; fecha: string; nombre: string; sede: string; cantidad: number }
const pesos = (valor: number | null) => valor == null ? 'Sin calcular' : valor.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
const numero = (valor: number) => valor.toLocaleString('es-AR')
const ubicaciones = (valor: { villaElisa: number; gutierrez: number; sinClasificar: number }) => `Villa Elisa ${numero(valor.villaElisa)} · Gutiérrez ${numero(valor.gutierrez)}${valor.sinClasificar ? ` · Sin clasificar ${numero(valor.sinClasificar)}` : ''}`
const fecha = (valor: string) => new Date(`${valor}T12:00:00Z`).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', timeZone: 'UTC' })
const anioActual = () => Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()))
const tarjeta: React.CSSProperties = { padding: 20, minWidth: 170, flex: '1 1 170px' }

export default function ReservasFiestasPage() {
    const [anio, setAnio] = useState(anioActual)
    const [desde, setDesde] = useState(() => `${anioActual()}-12-21`)
    const [hasta, setHasta] = useState(() => `${anioActual()}-12-31`)
    const [modalidad, setModalidad] = useState('')
    const [ubicacion, setUbicacion] = useState('')
    const [estado, setEstado] = useState('')
    const [tipo, setTipo] = useState('')
    const [revision, setRevision] = useState(0)
    const [respuesta, setRespuesta] = useState<{ clave: string; datos: Datos | null; error: string } | null>(null)
    const [incidenciaAbierta, setIncidenciaAbierta] = useState<Datos['incidencias'][number] | null>(null)
    const [produccionManual, setProduccionManual] = useState<ProduccionManual[]>([])
    const [produccionFecha, setProduccionFecha] = useState('')
    const [produccionNombre, setProduccionNombre] = useState('')
    const [produccionSede, setProduccionSede] = useState('Gutiérrez')
    const [produccionCantidad, setProduccionCantidad] = useState('')
    const params = useMemo(() => new URLSearchParams({ desde, hasta, modalidad, ubicacion, estado, tipo }).toString(), [desde, hasta, modalidad, ubicacion, estado, tipo])
    const clave = `${params}:${revision}`
    const cargando = respuesta?.clave !== clave
    const datos = cargando ? null : respuesta?.datos
    const opciones = respuesta?.datos?.opciones
    useEffect(() => {
        try { const guardado = localStorage.getItem('reservas-fiestas-produccion-manual'); if (guardado) setProduccionManual(JSON.parse(guardado)) } catch { /* almacenamiento no disponible */ }
    }, [])
    useEffect(() => { localStorage.setItem('reservas-fiestas-produccion-manual', JSON.stringify(produccionManual)) }, [produccionManual])
    useEffect(() => { if (!produccionFecha) setProduccionFecha(desde) }, [desde, produccionFecha])
    useEffect(() => {
        const controller = new AbortController()
        fetch(`/api/reportes/reservas-fiestas?${params}`, { signal: controller.signal }).then(async res => {
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'No se pudo cargar el reporte.')
            return json as Datos
        }).then(json => { if (!controller.signal.aborted) setRespuesta({ clave, datos: json, error: '' }) })
            .catch(error => { if (!controller.signal.aborted) setRespuesta({ clave, datos: null, error: error instanceof Error ? error.message : 'No se pudo cargar el reporte.' }) })
        return () => controller.abort()
    }, [params, clave])
    const dias = datos ? Array.from({ length: 11 }, (_, i) => {
        const dia = new Date(Date.UTC(anio, 11, 21 + i)).toISOString().slice(0, 10)
        return datos.porDia.find(x => x.fecha === dia) ?? { fecha: dia, pedidos: 0, paquetes: 0, planchas: 0, estandar: 0, personalizados: 0, premium: 0, comunes: 0, sinDesglose: 0 }
    }).filter(x => x.fecha >= desde && x.fecha <= hasta) : []
    const maxPlanchas = Math.max(1, ...dias.map(x => x.planchas))
    const detalleSabor = (codigo: string) => {
        const filas = datos?.porDiaSabor.filter(dia => dia.codigo === codigo) ?? []
        const porFecha = new Map<string, number>()
        for (const fila of filas) porFecha.set(fila.fecha, (porFecha.get(fila.fecha) ?? 0) + fila.planchas)
        return { filas, totales: [...porFecha.entries()] }
    }
    const paquetesEstandar = datos?.porPaquete.filter(x => /^(?:24|48) (?:Jamón y Queso|Clásicos|Especiales|Vegetarianos)$/.test(x.nombre)) ?? []
    const producidoPara = (nombre: string) => produccionManual.filter(x => x.nombre === nombre && x.fecha >= desde && x.fecha <= hasta).reduce((a, x) => a + x.cantidad, 0)
    const agregarProduccion = () => {
        const cantidad = Number(produccionCantidad)
        if (!produccionFecha || !produccionNombre || !Number.isInteger(cantidad) || cantidad <= 0) return
        setProduccionManual(actual => [...actual, { id: crypto.randomUUID(), fecha: produccionFecha, nombre: produccionNombre, sede: produccionSede, cantidad }])
        setProduccionCantidad('')
    }
    const exportar = () => {
        if (!datos) return
        const filas = [
            ['Fecha', 'Pedidos', 'Paquetes', 'Planchas', 'Estándar', 'Personalizados', 'Planchas Premium', 'Planchas comunes', 'Planchas sin desglose'],
            ...dias.map(x => [x.fecha, x.pedidos, x.paquetes, x.planchas, x.estandar, x.personalizados, x.premium, x.comunes, x.sinDesglose]),
            [], ['Fecha Entrega', 'Paquete', 'Ubicación', 'Paquetes', 'Planchas'], ...datos.porDiaPaquete.map(x => [x.fecha, x.nombre, x.ubicacion, x.paquetes, x.planchas]),
            [], ['Fecha Entrega', 'Sabor', 'Tipo', 'Ubicación', 'Planchas'], ...datos.porDiaSabor.map(x => [x.fecha, x.nombre, x.tipo, x.ubicacion, x.planchas]),
        ]
        const csv = '\uFEFF' + filas.map(fila => fila.map(valor => {
            const texto = String(valor ?? '')
            const seguro = /^[\s\u0000-\u001f]*[=+\-@]/.test(texto) ? `'${texto}` : texto
            return `"${seguro.replaceAll('"', '""')}"`
        }).join(';')).join('\r\n')
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
        const enlace = document.createElement('a')
        enlace.href = url; enlace.download = `reservas-fiestas-${desde}-${hasta}.csv`; enlace.click(); URL.revokeObjectURL(url)
    }
    const exportarExcel = () => {
        if (!datos) return
        const enlace = document.createElement('a')
        enlace.href = URL.createObjectURL(new Blob([excelFiestas(datos, dias)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
        enlace.download = `reservas-fiestas-${desde}-${hasta}.xlsx`
        enlace.click()
        setTimeout(() => URL.revokeObjectURL(enlace.href), 30000)
    }
    const cambiarAnio = (valor: number) => {
        if (!Number.isInteger(valor) || valor < 2026 || valor > 2100) return
        setAnio(valor); setDesde(`${valor}-12-21`); setHasta(`${valor}-12-31`)
    }
    return <main className="fade-in" style={{ padding: '20px 24px 48px', maxWidth: 1600, margin: '0 auto' }}>
        <Link href="/reportes" className="btn btn-ghost btn-sm">← Reportes</Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', justifyContent: 'space-between', gap: 12, marginTop: 12 }}>
            <div><h1 style={{ marginBottom: 6 }}>Reservas de fiestas</h1><p style={{ margin: 0, color: 'var(--color-gray-600)' }}>Qué preparar del 21 al 31 de diciembre, según la Fecha Entrega de Pedidos_online.</p></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-secondary" onClick={() => setRevision(x => x + 1)}>Actualizar</button><button className="btn btn-secondary" onClick={exportar} disabled={!datos}>Descargar CSV</button><button className="btn btn-primary" onClick={exportarExcel} disabled={!datos}>Descargar Excel</button></div>
        </div>
        <div className="card" style={{ padding: 20, margin: '20px 0', display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'end' }}>
            <label>Año<input className="form-input" type="number" min="2026" max="2100" value={anio} onChange={e => cambiarAnio(Number(e.target.value))} style={{ width: 100 }} /></label>
            <label>Entrega desde<input className="form-input" type="date" min={`${anio}-12-21`} max={`${anio}-12-31`} value={desde} onChange={e => setDesde(e.target.value)} /></label>
            <label>Entrega hasta<input className="form-input" type="date" min={`${anio}-12-21`} max={`${anio}-12-31`} value={hasta} onChange={e => setHasta(e.target.value)} /></label>
            <label>Modalidad<select className="form-select" value={modalidad} onChange={e => setModalidad(e.target.value)}><option value="">Todas</option>{opciones?.modalidades.map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Ubicación<select className="form-select" value={ubicacion} onChange={e => setUbicacion(e.target.value)}><option value="">Todas</option>{opciones?.ubicaciones.map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Estado<select className="form-select" value={estado} onChange={e => setEstado(e.target.value)}><option value="">Todos los no cancelados</option>{opciones?.estados.map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Paquetes<select className="form-select" value={tipo} onChange={e => setTipo(e.target.value)}><option value="">Todos</option><option value="estandar">Estándar</option><option value="personalizado">Personalizados</option><option value="premium">Con sabor Premium</option><option value="comun">Con sabor común</option></select></label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, width: '100%' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDesde(`${anio}-12-21`); setHasta(`${anio}-12-31`) }}>Toda la campaña</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDesde(`${anio}-12-21`); setHasta(`${anio}-12-24`) }}>Navidad · 21–24</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDesde(`${anio}-12-26`); setHasta(`${anio}-12-31`) }}>Año Nuevo · 26–31</button>
            </div>
        </div>
        {cargando ? <p role="status">Leyendo reservas…</p> : respuesta?.error ? <p role="alert" style={{ color: 'var(--color-danger)' }}>{respuesta.error}</p> : datos && <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                {[
                    ['Pedidos', datos.resumen.pedidos, 'IDs válidos'], ['Paquetes a preparar', datos.resumen.paquetes, 'Estándar + personalizados'],
                    ['Planchas totales', datos.resumen.planchas, '8 sándwiches por plancha'], ['Paquetes estándar', datos.resumen.estandar, 'Presentaciones cerradas'],
                    ['Paquetes personalizados', datos.resumen.personalizados, 'Elegidos y Premium'], ['Planchas Premium', datos.resumen.premiumPlanchas, 'Sabores identificados'],
                ].map(([titulo, valor, nota]) => <div className="card" style={tarjeta} key={titulo}><span style={{ color: 'var(--color-gray-600)' }}>{titulo}</span><strong style={{ display: 'block', fontSize: 28, margin: '7px 0' }}>{numero(valor as number)}</strong><small>{nota}</small></div>)}
            </div>
            <p style={{ margin: '16px 0', color: 'var(--color-gray-600)' }}>Se incluyen estados no cancelados, también entregados. Premium y común indican planchas por sabor dentro de los personalizados; un mismo paquete puede mezclar ambos. {datos.resumen.sinDesglose > 0 && <strong>{numero(datos.resumen.sinDesglose)} planchas personalizadas aún no tienen sabores verificables.</strong>}</p>
            <section className="card" style={{ padding: 20, marginBottom: 16 }}>
                <h2 style={{ fontSize: 20, marginTop: 0 }}>Producción cargada y pendiente</h2>
                <p>Cargá los paquetes estándar que ya produjiste. El saldo se recalcula al instante para el rango seleccionado y queda guardado en este navegador.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end' }}>
                    <label>Fecha<input className="form-input" type="date" min={desde} max={hasta} value={produccionFecha} onChange={e => setProduccionFecha(e.target.value)} /></label>
                    <label>Presentación<select className="form-select" value={produccionNombre} onChange={e => setProduccionNombre(e.target.value)}><option value="">Seleccionar</option>{paquetesEstandar.map(x => <option key={x.nombre}>{x.nombre}</option>)}</select></label>
                    <label>Sede<select className="form-select" value={produccionSede} onChange={e => setProduccionSede(e.target.value)}><option>Gutiérrez</option><option>Villa Elisa</option></select></label>
                    <label>Paquetes producidos<input className="form-input" type="number" min="1" step="1" value={produccionCantidad} onChange={e => setProduccionCantidad(e.target.value)} /></label>
                    <button type="button" className="btn btn-primary" onClick={agregarProduccion}>Cargar producción</button>
                </div>
                <div style={{ overflowX: 'auto', marginTop: 16 }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Presentación</th><th>Necesarios</th><th>Producidos</th><th>Pendientes</th></tr></thead><tbody>{paquetesEstandar.map(x => { const producidos = producidoPara(x.nombre); return <tr key={x.nombre}><th>{x.nombre}</th><td>{numero(x.paquetes)}</td><td>{numero(producidos)}</td><td><strong>{numero(Math.max(0, x.paquetes - producidos))}</strong></td></tr> })}</tbody></table></div>
                <h3 style={{ marginBottom: 8 }}>Pendiente por día</h3>
                <div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Fecha</th><th>Paquetes estándar necesarios</th><th>Producidos cargados</th><th>Pendientes</th></tr></thead><tbody>{dias.map(dia => { const producidos = produccionManual.filter(x => x.fecha === dia.fecha).reduce((a, x) => a + x.cantidad, 0); return <tr key={dia.fecha}><th>{fecha(dia.fecha)}</th><td>{numero(dia.estandar)}</td><td>{numero(producidos)}</td><td><strong>{numero(Math.max(0, dia.estandar - producidos))}</strong></td></tr> })}</tbody></table></div>
                {!!produccionManual.length && <details style={{ marginTop: 12 }}><summary>Ver cargas realizadas</summary><ul>{produccionManual.filter(x => x.fecha >= desde && x.fecha <= hasta).map(x => <li key={x.id}>{fecha(x.fecha)} · {x.sede} · {x.nombre} · {numero(x.cantidad)} paquetes <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProduccionManual(actual => actual.filter(y => y.id !== x.id))}>Quitar</button></li>)}</ul></details>}
            </section>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 480px), 1fr))', gap: 16 }}>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Carga por fecha de entrega</h2>
                    <div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Fecha</th><th>Paquetes</th><th>Planchas</th><th>Composición</th></tr></thead><tbody>{dias.map(x => <tr key={x.fecha}><td>{fecha(x.fecha)}</td><td>{numero(x.paquetes)}</td><td>{numero(x.planchas)}</td><td style={{ minWidth: 120 }}><div style={{ height: 12, borderRadius: 6, background: '#f3f4f6' }}><div style={{ width: `${x.planchas / maxPlanchas * 100}%`, height: '100%', borderRadius: 6, background: '#cf1735' }} /></div><small>{x.estandar} estándar · {x.personalizados} personalizados</small></td></tr>)}</tbody></table></div>
                </section>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Paquetes por presentación</h2><p style={{ color: 'var(--color-gray-600)' }}>Total por paquete y ubicación. Desplegá una presentación para ver las fechas de entrega.</p><div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Paquete y ubicación</th><th>Totales</th></tr></thead><tbody>{datos.porPaquete.map(x => <tr key={x.nombre}><td colSpan={2}><details><summary style={{ cursor: 'pointer' }}><strong>{x.nombre}</strong><span style={{ display: 'block', margin: '4px 0 0 18px', color: 'var(--color-gray-600)' }}>{ubicaciones(x)} paquetes · Total {numero(x.paquetes)} paquetes / {numero(x.planchas)} planchas</span></summary><table className="table" style={{ width: '100%', marginTop: 10 }}><thead><tr><th>Fecha de entrega</th><th>Ubicación</th><th>Paquetes</th><th>Planchas</th></tr></thead><tbody>{datos.porDiaPaquete.filter(dia => dia.nombre === x.nombre).map(dia => <tr key={`${dia.fecha}:${dia.ubicacion}`}><td>{fecha(dia.fecha)}</td><td>{dia.ubicacion}</td><td>{numero(dia.paquetes)}</td><td><strong>{numero(dia.planchas)}</strong></td></tr>)}</tbody></table></details></td></tr>)}</tbody></table></div>{!datos.porPaquete.length && <p>No hay paquetes verificables para estos filtros.</p>}</section>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Planchas por sabor elegido</h2><p style={{ color: 'var(--color-gray-600)' }}>Total por sabor y ubicación. Desplegá un sabor para ver las fechas de entrega.</p><div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Sabor y ubicación</th><th>Planchas</th></tr></thead><tbody>{datos.porSabor.map(x => { const detalle = detalleSabor(x.codigo); return <tr key={x.codigo}><td colSpan={2}><details><summary style={{ cursor: 'pointer' }}><strong>{x.nombre} · {x.tipo}</strong><span style={{ display: 'block', margin: '4px 0 0 18px', color: 'var(--color-gray-600)' }}>{ubicaciones(x)} planchas · Total {numero(x.planchas)}</span></summary><table className="table" style={{ width: '100%', marginTop: 10 }}><thead><tr><th>Fecha de entrega</th><th>Ubicación</th><th>Planchas</th></tr></thead><tbody>{detalle.totales.map(([dia, total]) => <><tr key={`${dia}:total`} style={{ background: '#fff7ed' }}><th>{fecha(dia)}</th><th>Total del día</th><th>{numero(total)}</th></tr>{detalle.filas.filter(fila => fila.fecha === dia).map(fila => <tr key={`${fila.fecha}:${fila.ubicacion}`}><td></td><td>{fila.ubicacion}</td><td><strong>{numero(fila.planchas)}</strong></td></tr>)}</>)}</tbody></table></details></td></tr> })}</tbody></table></div>{!datos.porSabor.length && <p>No hay sabores identificados para estos filtros.</p>}</section>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Datos para revisar</h2><p>{numero(datos.resumen.incidencias)} incidencias en el rango · {numero(datos.calidad.sinFechaEntrega)} filas del Sheet sin Fecha Entrega válida (no se pueden asignar a un período).</p>{datos.incidencias.length ? <div style={{ maxHeight: 300, overflowY: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Fecha</th><th>ID</th><th>Motivo</th><th>Información recibida</th></tr></thead><tbody>{datos.incidencias.map((x, i) => <tr key={`${x.id}:${i}`}><td>{fecha(x.fecha)}</td><td>{x.id}</td><td>{x.motivo}</td><td><button className="btn btn-ghost btn-sm" type="button" onClick={() => setIncidenciaAbierta(x)}>Ver pedido</button></td></tr>)}</tbody></table></div> : <p>Sin incidencias para estos filtros.</p>}</section>
            </div>
            <section className="card" style={{ padding: 20, marginTop: 16 }}>
                <h2 style={{ fontSize: 20, marginTop: 0 }}>Insumos para las reservas por semana</h2>
                {datos.insumosSemanales.length > 0 && <p style={{ fontSize: 19 }}><strong>Costo estimado del período {datos.insumosSemanales.some(s => s.pendientes.length) && '(parcial)'} · {pesos(datos.costoPeriodo)}</strong></p>}
                <p>Insumos y empaques a precios actuales, con la merma de cada ficha. Se agrupan de lunes a domingo por fecha de entrega. El costo parcial suma sólo lo que pudo valorarse.</p>
                {!datos.insumosSemanales.length && <p>No hay reservas para calcular en este rango.</p>}
                {datos.insumosSemanales.map(semana => <div key={semana.desde} style={{ marginTop: 16 }}>
                    <h3>{fecha(semana.desde)} al {fecha(semana.hasta)}</h3>
                    {semana.insumos.length ? <div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}>
                        <thead><tr><th>Insumo</th><th>Cantidad estimada</th><th>Unidad</th><th>Precio unitario</th><th>Costo estimado</th></tr></thead>
                        <tbody>{semana.insumos.map(insumo => <tr key={insumo.id}><th scope="row">{insumo.nombre}</th><td>{insumo.cantidad.toLocaleString('es-AR', { maximumFractionDigits: 4 })}</td><td>{insumo.unidad}</td><td>{insumo.precioUnitario == null ? 'Sin precio' : pesos(insumo.precioUnitario)}</td><td>{pesos(insumo.costo)}</td></tr>)}</tbody>
                        <tfoot><tr><th colSpan={4}>Costo semanal {semana.pendientes.length > 0 && '(parcial)'}</th><td><strong>{pesos(semana.costo)}</strong></td></tr></tfoot>
                    </table></div> : <p>Sin cantidades calculables.</p>}
                    {semana.pendientes.length > 0 && <details><summary>Cálculo parcial · ver datos pendientes</summary><ul>{semana.pendientes.map(motivo => <li key={motivo}>{motivo}</li>)}</ul></details>}
                </div>)}
            </section>
            <p style={{ color: 'var(--color-gray-600)', fontSize: 13, marginTop: 18 }}>Fuente: {datos.fuente}. Última lectura: {new Date(datos.actualizado).toLocaleString('es-AR')}. Es una estimación de demanda, no un plan de lotes ni un descuento de stock. El panel privado de fiestas aún no está conciliado con el Sheet.</p>
            {incidenciaAbierta && <div role="dialog" aria-modal="true" aria-label={`Información del pedido ${incidenciaAbierta.id}`} onClick={() => setIncidenciaAbierta(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'grid', placeItems: 'center', zIndex: 20, padding: 20 }}><div className="card" onClick={e => e.stopPropagation()} style={{ maxWidth: 620, width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: 24 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start' }}><h2 style={{ marginTop: 0 }}>Información recibida</h2><button className="btn btn-ghost btn-sm" type="button" onClick={() => setIncidenciaAbierta(null)}>Cerrar</button></div><p><strong>ID:</strong> {incidenciaAbierta.id}<br /><strong>Motivo:</strong> {incidenciaAbierta.motivo}<br /><strong>Fecha de entrega:</strong> {fecha(incidenciaAbierta.fecha)}</p><dl style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '8px 14px' }}><dt><strong>Cliente</strong></dt><dd>{incidenciaAbierta.cliente || '—'}</dd><dt><strong>Producto</strong></dt><dd style={{ whiteSpace: 'pre-wrap' }}>{incidenciaAbierta.producto || '—'}</dd><dt><strong>Cantidad</strong></dt><dd>{incidenciaAbierta.cantidad || '—'}</dd><dt><strong>Modalidad</strong></dt><dd>{incidenciaAbierta.modalidad || '—'}</dd><dt><strong>Ubicación</strong></dt><dd>{incidenciaAbierta.ubicacion || '—'}</dd><dt><strong>Observaciones</strong></dt><dd style={{ whiteSpace: 'pre-wrap' }}>{incidenciaAbierta.observaciones || '—'}</dd></dl></div></div>}
        </>}
    </main>
}
