'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { calcularReporteReservasFiestas } from '@/lib/reportes/reporte-reservas-fiestas'

type Datos = ReturnType<typeof calcularReporteReservasFiestas> & { actualizado: string; fuente: string; calidad: { sinFechaEntrega: number; duplicados: number; conflictos: number } }
const numero = (valor: number) => valor.toLocaleString('es-AR')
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
    const params = useMemo(() => new URLSearchParams({ desde, hasta, modalidad, ubicacion, estado, tipo }).toString(), [desde, hasta, modalidad, ubicacion, estado, tipo])
    const clave = `${params}:${revision}`
    const cargando = respuesta?.clave !== clave
    const datos = cargando ? null : respuesta?.datos
    const opciones = respuesta?.datos?.opciones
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
        return datos.porDia.find(x => x.fecha === dia) ?? { fecha: dia, pedidos: 0, paquetes: 0, planchas: 0, estandar: 0, personalizados: 0, planchasPersonalizadas: 0, premium: 0, comunes: 0, sinDesglose: 0 }
    }).filter(x => x.fecha >= desde && x.fecha <= hasta) : []
    const maxPlanchas = Math.max(1, ...dias.map(x => x.planchas))
    const maxPersonalizadas = Math.max(1, ...dias.map(x => x.planchasPersonalizadas))
    const totalPersonalizadas = dias.reduce((total, dia) => total + dia.planchasPersonalizadas, 0)
    const exportar = () => {
        if (!datos) return
        const filas = [
            ['Fecha', 'Pedidos', 'Paquetes', 'Planchas', 'Estándar', 'Personalizados', 'Planchas personalizadas', 'Planchas Premium', 'Planchas comunes', 'Planchas sin desglose'],
            ...dias.map(x => [x.fecha, x.pedidos, x.paquetes, x.planchas, x.estandar, x.personalizados, x.planchasPersonalizadas, x.premium, x.comunes, x.sinDesglose]),
            [], ['Paquete', 'Paquetes', 'Planchas'], ...datos.porPaquete.map(x => [x.nombre, x.paquetes, x.planchas]),
            [], ['Sabor', 'Tipo', 'Planchas'], ...datos.porSabor.map(x => [x.nombre, x.tipo, x.planchas]),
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
    const cambiarAnio = (valor: number) => {
        if (!Number.isInteger(valor) || valor < 2026 || valor > 2100) return
        setAnio(valor); setDesde(`${valor}-12-21`); setHasta(`${valor}-12-31`)
    }
    return <main className="fade-in" style={{ padding: '20px 24px 48px', maxWidth: 1600, margin: '0 auto' }}>
        <Link href="/reportes" className="btn btn-ghost btn-sm">← Reportes</Link>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', justifyContent: 'space-between', gap: 12, marginTop: 12 }}>
            <div><h1 style={{ marginBottom: 6 }}>Reservas de fiestas</h1><p style={{ margin: 0, color: 'var(--color-gray-600)' }}>Qué preparar del 21 al 31 de diciembre, según la Fecha Entrega de Pedidos_online.</p></div>
            <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-secondary" onClick={() => setRevision(x => x + 1)}>Actualizar</button><button className="btn btn-secondary" onClick={exportar} disabled={!datos}>Descargar CSV</button></div>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}><h2 style={{ fontSize: 20, margin: 0 }}>Planchas personalizadas por día</h2><strong style={{ color: '#9f1239' }}>{numero(totalPersonalizadas)} planchas en el rango</strong></div>
                <p style={{ color: 'var(--color-gray-600)', margin: '8px 0 14px' }}>Según la Fecha Entrega y los filtros elegidos. Cada plancha equivale a 8 sándwiches.</p>
                <div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Entrega</th><th>Paquetes personalizados</th><th>Sabores comunes</th><th>Premium</th><th>Sin desglose</th><th>Total planchas personalizadas</th></tr></thead><tbody>{dias.map(x => <tr key={x.fecha}><td>{fecha(x.fecha)}</td><td>{numero(x.personalizados)}</td><td>{numero(x.comunes)}</td><td>{numero(x.premium)}</td><td>{numero(x.sinDesglose)}</td><td style={{ minWidth: 180 }}><strong>{numero(x.planchasPersonalizadas)}</strong><div style={{ height: 8, borderRadius: 4, background: '#f3f4f6', marginTop: 5 }}><div style={{ width: `${x.planchasPersonalizadas / maxPersonalizadas * 100}%`, height: '100%', borderRadius: 4, background: '#cf1735' }} /></div></td></tr>)}</tbody><tfoot><tr style={{ fontWeight: 700, background: '#fff7ed' }}><td>Total</td><td>{numero(dias.reduce((s, x) => s + x.personalizados, 0))}</td><td>{numero(dias.reduce((s, x) => s + x.comunes, 0))}</td><td>{numero(dias.reduce((s, x) => s + x.premium, 0))}</td><td>{numero(dias.reduce((s, x) => s + x.sinDesglose, 0))}</td><td>{numero(totalPersonalizadas)}</td></tr></tfoot></table></div>
            </section>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 480px), 1fr))', gap: 16 }}>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Carga por fecha de entrega</h2>
                    <div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Fecha</th><th>Paquetes</th><th>Planchas</th><th>Composición</th></tr></thead><tbody>{dias.map(x => <tr key={x.fecha}><td>{fecha(x.fecha)}</td><td>{numero(x.paquetes)}</td><td>{numero(x.planchas)}</td><td style={{ minWidth: 120 }}><div style={{ height: 12, borderRadius: 6, background: '#f3f4f6' }}><div style={{ width: `${x.planchas / maxPlanchas * 100}%`, height: '100%', borderRadius: 6, background: '#cf1735' }} /></div><small>{x.estandar} estándar · {x.personalizados} personalizados</small></td></tr>)}</tbody></table></div>
                </section>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Paquetes por presentación</h2><div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Paquete</th><th>Paquetes</th><th>Planchas</th></tr></thead><tbody>{datos.porPaquete.map(x => <tr key={x.nombre}><td>{x.nombre}</td><td>{numero(x.paquetes)}</td><td>{numero(x.planchas)}</td></tr>)}</tbody></table></div>{!datos.porPaquete.length && <p>No hay paquetes verificables para estos filtros.</p>}</section>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Planchas por sabor elegido</h2><p style={{ color: 'var(--color-gray-600)' }}>Sirve para preparar los personalizados. La etiqueta Premium depende del sabor, no del nombre del paquete.</p><div style={{ overflowX: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Sabor</th><th>Tipo</th><th>Planchas</th></tr></thead><tbody>{datos.porSabor.map(x => <tr key={x.codigo}><td>{x.nombre}</td><td>{x.tipo}</td><td><strong>{numero(x.planchas)}</strong></td></tr>)}</tbody></table></div>{!datos.porSabor.length && <p>No hay sabores identificados para estos filtros.</p>}</section>
                <section className="card" style={{ padding: 20 }}><h2 style={{ fontSize: 20, marginTop: 0 }}>Datos para revisar</h2><p>{numero(datos.resumen.incidencias)} incidencias en el rango · {numero(datos.calidad.sinFechaEntrega)} filas del Sheet sin Fecha Entrega válida (no se pueden asignar a un período).</p>{datos.incidencias.length ? <div style={{ maxHeight: 300, overflowY: 'auto' }}><table className="table" style={{ width: '100%' }}><thead><tr><th>Fecha</th><th>ID</th><th>Motivo</th></tr></thead><tbody>{datos.incidencias.map((x, i) => <tr key={`${x.id}:${i}`}><td>{fecha(x.fecha)}</td><td>{x.id}</td><td>{x.motivo}</td></tr>)}</tbody></table></div> : <p>Sin incidencias para estos filtros.</p>}</section>
            </div>
            <p style={{ color: 'var(--color-gray-600)', fontSize: 13, marginTop: 18 }}>Fuente: {datos.fuente}. Última lectura: {new Date(datos.actualizado).toLocaleString('es-AR')}. Es una estimación de demanda, no un plan de lotes ni un descuento de stock. El panel privado de fiestas aún no está conciliado con el Sheet.</p>
        </>}
    </main>
}
