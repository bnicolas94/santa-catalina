'use client'

import { useEffect, useRef, useState } from 'react'
import { alRestaurar, pausada } from '@/components/layout/refrescoEscritorio'
import styles from './page.module.css'

const base = '/api/voz-cliente/invitaciones'
type Fila = Record<string, string | number | boolean | null>
type Datos = { actualizadoAt: string; filas: Fila[]; total: number; resumen: Fila; actividad: Fila[]; enlaces: Fila[]; agrupadas: Fila[];
    comparacion: Fila[]; totalEnlaces: number; totalOpinionesEnlaces: number; totalAgrupadas: number; totalOpiniones: number; sedes: { id: string; nombre: string }[] }
const nombres: Record<string, string> = {
    generadas: 'Generadas', pedidos: 'Pedidos únicos', enviadas: 'Con envío confirmado', respondidas: 'Respondidas',
    respondidasConEnvio: 'Respondidas con envío confirmado', vigentes: 'Vigentes sin respuesta', pendientes: 'Pendientes de envío',
    enviadasVigentes: 'Enviadas sin respuesta y vigentes', vencidas: 'Vencidas', revocadas: 'Revocadas', reemitidas: 'Reemitidas',
    promedioGeneracion: 'Promedio desde generación', medianaGeneracion: 'Mediana desde generación',
    promedioEnvio: 'Promedio desde envío', medianaEnvio: 'Mediana desde envío', muestraGeneracion: 'Muestra desde generación',
    muestraEnvio: 'Muestra desde envío', inconsistentes: 'Fechas inconsistentes',
    tasaGeneradas: 'Tasa sobre generadas', tasaEnviadas: 'Tasa sobre envíos confirmados',
}
const hoy = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
const fecha = (v: Fila[string]) => v ? new Date(String(v)).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }) : '—'

function useSeccion(seccion: string, query: string, revision: string, intervalo = 0, activa = true) {
    const [intento, setIntento] = useState(0)
    const reintentar = () => setIntento(n => n + 1)
    const ultimoInicio = useRef(0)
    const clave = JSON.stringify([seccion, query, revision, intento])
    const [resultado, setResultado] = useState<{ clave: string; datos?: Datos; error?: string }>()
    useEffect(() => {
        if (!activa) return
        let c: AbortController | undefined
        async function leer(c: AbortController) {
            try {
                const r = await fetch(`${base}/gestion?seccion=${seccion}&${query}`, { signal: c.signal, cache: 'no-store' })
                const datos = await r.json()
                if (!r.ok) throw new Error(datos.error)
                if (!c.signal.aborted) setResultado({ clave, datos })
            } catch (e) {
                if (!c.signal.aborted) setResultado({ clave, error: e instanceof Error ? e.message : 'Error de consulta.' })
            }
        }
        const iniciar = () => {
            if (document.visibilityState !== 'visible' || pausada()) return
            c = new AbortController()
            ultimoInicio.current = Date.now()
            void leer(c)
        }
        const refrescarSiVencio = () => {
            if (pausada()) return
            if (document.visibilityState !== 'visible') {
                c?.abort()
                c = undefined
            } else if (!c || (intervalo && Date.now() - ultimoInicio.current >= intervalo)) {
                c?.abort()
                iniciar()
            }
        }
        iniciar()
        const timer = intervalo ? window.setInterval(refrescarSiVencio, intervalo) : undefined
        const desconectar = alRestaurar(refrescarSiVencio)
        document.addEventListener('visibilitychange', refrescarSiVencio)
        window.addEventListener('focus', refrescarSiVencio)
        return () => {
            c?.abort()
            window.clearInterval(timer)
            desconectar()
            document.removeEventListener('visibilitychange', refrescarSiVencio)
            window.removeEventListener('focus', refrescarSiVencio)
        }
    }, [clave, seccion, query, intervalo, activa])
    return { ...(resultado?.clave === clave ? resultado : undefined), reintentar }
}

function EstadoSeccion({ resultado }: { resultado: ReturnType<typeof useSeccion> }) {
    return <div>
        {resultado.error ? <p role="alert">{resultado.error}</p> : resultado.datos
            ? <p>Actualizado {fecha(resultado.datos.actualizadoAt)}</p> : <p role="status">Cargando…</p>}
        {(resultado.error || resultado.datos) && <button type="button" className={styles.secondary} onClick={resultado.reintentar}>
            {resultado.error ? 'Reintentar' : 'Actualizar'}
        </button>}
    </div>
}
export default function GestionInvitacionesPanel({ revision = 0, vista = 'resumen', activa = true, cambiarVista }: { revision?: number; vista?: 'resumen' | 'individuales' | 'estadisticas'; activa?: boolean; cambiarVista?: (vista: 'resumen' | 'individuales' | 'enlaces' | 'estadisticas') => void }) {
    const [f, setF] = useState(() => ({ desde: hoy().slice(0, 8) + '01', hasta: hoy(), sede: '', estado: '', fuente: '',
        canal: '', modalidad: '', referencia: '', generador: '', enviada: '', vence: '' }))
    const [query, setQuery] = useState(() => new URLSearchParams(f).toString())
    const [pagina, setPagina] = useState(1)

    const [error, setError] = useState('')
    const [detalle, setDetalle] = useState<{ id: string; eventos: Fila[] }>()
    const [menuFila, setMenuFila] = useState<string | null>(null)
    const [filtrosAvanzados, setFiltrosAvanzados] = useState(false)
    const botonHistorial = useRef<HTMLButtonElement | null>(null)
    const panelHistorial = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!detalle) return
        panelHistorial.current?.focus()
        const origen = botonHistorial.current
        const cerrar = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setDetalle(undefined)
            if (event.key === 'Tab' && panelHistorial.current) {
                const controles = Array.from(panelHistorial.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(el => !el.hasAttribute('disabled'))
                if (controles.length && event.shiftKey && document.activeElement === controles[0]) { event.preventDefault(); controles.at(-1)?.focus() }
                else if (controles.length && !event.shiftKey && document.activeElement === controles.at(-1)) { event.preventDefault(); controles[0].focus() }
            }
        }
        window.addEventListener('keydown', cerrar)
        return () => { window.removeEventListener('keydown', cerrar); origen?.focus() }
    }, [detalle])
    const [actualizar, setActualizar] = useState(0)
    const filtrosEstadisticos = new URLSearchParams(query)
    for (const campo of ['referencia', 'generador', 'estado', 'enviada', 'vence']) filtrosEstadisticos.delete(campo)
    const estadistico = filtrosEstadisticos.toString()
    const revisionActual = `${revision}:${actualizar}`
    const bandeja = useSeccion('bandeja', `${query}&pagina=${pagina}`, revisionActual, 60_000, activa && vista !== 'estadisticas')
    const resumen = useSeccion('resumen', estadistico, revisionActual, 300_000, activa && vista !== 'individuales')
    const sucursales = useSeccion('sucursales', estadistico, revisionActual, 300_000, activa && vista === 'estadisticas')
    const estadisticas = useSeccion('estadisticas', estadistico, '', 300_000, activa && vista === 'estadisticas')
    const sedes = useSeccion('sedes', '', '', 0, activa && vista !== 'resumen')
    function filtrar(valores = f) {
        setError('')
        const siguiente = new URLSearchParams(valores).toString()
        if (siguiente === query) {
            if (pagina === 1) bandeja.reintentar()
            resumen.reintentar()
            sucursales.reintentar()
            estadisticas.reintentar()
        }
        setPagina(1)
        setQuery(siguiente)
    }
    async function accion(id: string, accion: string) {
        const motivo = accion === 'REVOCAR' ? window.prompt('Motivo de revocación')?.trim() : undefined
        if (accion === 'REVOCAR' && !motivo) return
        try {
            const r = await fetch(base, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, accion, motivo }) })
            if (!r.ok) throw new Error((await r.json()).error)
            setActualizar(n => n + 1)
        } catch (e) { setError(e instanceof Error ? e.message : 'Error al actualizar.') }
    }
    return <section className={styles.panel}>
        <div className={styles.sectionHead}><div><h2>{vista === 'resumen' ? 'Resumen de invitaciones' : vista === 'individuales' ? 'Bandeja de invitaciones' : 'Estadísticas de invitaciones'}</h2><p>Período aplicado: {new URLSearchParams(query).get('desde')} a {new URLSearchParams(query).get('hasta')} · Hora argentina</p></div></div>
        {vista !== 'resumen' && <details className={styles.invFilters} open={vista === 'individuales'}><summary>Filtros {vista === 'estadisticas' ? 'estadísticos' : 'de la bandeja'}</summary>
        <form onSubmit={e => { e.preventDefault(); filtrar() }}>
            <div className={styles.editGrid}>
                {(['desde', 'hasta'] as const).map(k => <label key={k}>{k}<input type="date" required value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}
                <label>Sucursal<select value={f.sede} onChange={e => setF({ ...f, sede: e.target.value })}><option value="">Todas</option><option value="-">Sin sucursal identificada</option>{sedes?.datos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
                {vista === 'individuales' && <><label>ID exacto del pedido<input value={f.referencia} maxLength={150} onChange={e => setF({ ...f, referencia: e.target.value })} /></label><label>Estado<select value={f.estado} onChange={e => setF({ ...f, estado: e.target.value })}><option value="">Todos</option>{['GENERADA','ENVIADA','RESPONDIDA','VENCIDA','REVOCADA'].map(e => <option key={e}>{e}</option>)}</select></label></>}
                {vista === 'estadisticas' && (['fuente', 'canal', 'modalidad'] as const).map(k => <label key={k}>{k}<input value={f[k]} maxLength={150} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}
            </div><button className={styles.primary}>Aplicar filtros</button>
            {vista === 'individuales' && <><button type="button" className={styles.secondary} onClick={() => setFiltrosAvanzados(v => !v)} aria-expanded={filtrosAvanzados}>Filtros avanzados</button>{filtrosAvanzados && <div className={styles.editGrid}>{(['fuente', 'canal', 'modalidad', 'generador'] as const).map(k => <label key={k}>{k}<input value={f[k]} maxLength={150} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}<label>Envío confirmado<select value={f.enviada} onChange={e => setF({ ...f, enviada: e.target.value })}><option value="">Todos</option><option value="si">Sí</option><option value="no">No</option></select></label><label>Vencimiento<select value={f.vence} onChange={e => setF({ ...f, vence: e.target.value })}><option value="">Todos</option><option value="pronto">Próximos 3 días</option><option value="vencida">Vencidas</option></select></label></div>}</>}
        </form></details>}
        {error && <p role="alert">{error}</p>}
        {vista === 'resumen' && <><EstadoSeccion resultado={resumen} />{resumen.datos && <><div className={styles.invKpis}>{(['generadas','pendientes','enviadas','respondidas','tasaGeneradas'] as const).map(k => <article key={k} data-kpi={k}><span>{nombres[k]}</span><strong>{resumen.datos!.resumen[k] == null ? 'N/D' : k === 'tasaGeneradas' ? Number(resumen.datos!.resumen[k]).toFixed(1) + '%' : String(resumen.datos!.resumen[k])}</strong></article>)}</div><p>La tasa usa la cohorte completa de invitaciones generadas.</p><div className={styles.actions}><button className={styles.primary} onClick={() => cambiarVista?.('individuales')}>Gestionar invitaciones</button><button className={styles.secondary} onClick={() => cambiarVista?.('enlaces')}>Ver enlaces y QR</button><button className={styles.secondary} onClick={() => cambiarVista?.('estadisticas')}>Analizar estadísticas</button></div><h3>Actividad global del período</h3><p>Conteos por fecha de evento. El endpoint entrega un agregado para todo el período.</p><div className={styles.invKpis}>{(['generadas', 'enviadas', 'respondidas'] as const).map(k => <article key={k} data-kpi={k}><span>{nombres[k]}</span><strong>{String(resumen.datos!.actividad[0]?.[k] ?? 0)}</strong></article>)}</div></>}{bandeja.datos && <><h3>Últimas invitaciones</h3><div className={styles.tableWrap}><table><thead><tr><th>Referencia</th><th>Sucursal</th><th>Estado</th><th>Generada</th></tr></thead><tbody>{bandeja.datos.filas.slice(0, 5).map(i => <tr key={String(i.id)}><td>{i.referencia}</td><td>{i.sucursal ?? 'Sin identificar'}</td><td>{i.estado}</td><td>{fecha(i.generada)}</td></tr>)}</tbody></table></div>{!bandeja.datos.filas.length && <p>Sin invitaciones en el período.</p>}</>}</>}
        {vista === 'estadisticas' && <>
        <EstadoSeccion resultado={resumen} />
        {resumen?.datos && <>
            <p>Cohorte por fecha de generación. Los estados vigentes se calculan al consultar. Las tasas usan su propio denominador.</p>
            <div className={styles.invKpis}>{Object.entries(resumen.datos.resumen).map(([k,v]) => <article key={k}><span>{nombres[k] ?? k}</span><strong>
                {v == null ? 'N/D' : typeof v === 'number' && k.startsWith('tasa') ? v.toFixed(1) + '%' :
                    typeof v === 'number' && /promedio|mediana/.test(k) ? (v / 3600).toFixed(2) + ' h' : String(v)}</strong></article>)}</div>
            <p>Actividad global por fecha del evento · Generadas {resumen.datos.actividad[0]?.generadas} · Envíos confirmados {resumen.datos.actividad[0]?.enviadas} · Respuestas {resumen.datos.actividad[0]?.respondidas}</p>
        </>}
        </>}
        {vista === 'individuales' && <><EstadoSeccion resultado={bandeja} />
        {bandeja?.datos && <>
            <h2>Bandeja de invitaciones</h2><p>{bandeja.datos.total} en bandeja · {resumen?.datos?.resumen.generadas ?? "—"} en la cohorte</p>
            <div>{[['GENERADA','Pendientes'],['ENVIADA','Enviadas vigentes'],['RESPONDIDA','Respondidas'],['VENCIDA','Vencidas'],['REVOCADA','Revocadas'],['','Próximas a vencer']].map(([estado,label]) =>
                <button key={label} className={styles.secondary} onClick={() => { const v = { ...f, estado, vence: estado ? '' : 'pronto' }; setF(v); filtrar(v) }}>{label}</button>)}</div>
            {!bandeja.datos.filas.length && <p>No hay invitaciones para los filtros.</p>}
            <div className={styles.tableWrap}><table className={styles.invTable}><thead><tr><th>Pedido</th><th>Sucursal</th><th>Origen</th><th>Generada</th><th>Vence</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{bandeja.datos.filas.map(i => <tr key={String(i.id)}><td><strong>{i.referencia}</strong>{i.reemitida ? ' · Reemitida' : ''}</td><td>{i.sucursal ?? 'Sin identificar'}</td><td>{i.fuente} · {i.canal ?? 'Sin canal'}</td><td>{fecha(i.generada)}</td><td>{fecha(i.vence)}</td><td><span className={styles.invStatus} data-estado={i.estado}>{String(i.estado).replaceAll('_', ' ')}</span></td><td><div className={styles.invRowActions}><button type="button" className={styles.secondary} aria-expanded={menuFila === i.id} onClick={() => setMenuFila(menuFila === i.id ? null : String(i.id))}>Acciones</button>{menuFila === i.id && <div className={styles.invRowMenu}><button type="button" onClick={event => { botonHistorial.current = event.currentTarget.parentElement?.parentElement?.querySelector('button') ?? null; setMenuFila(null); void fetch(base + '/' + encodeURIComponent(String(i.id))).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setDetalle(d) }).catch(e => setError(e.message)) }}>Ver historial</button>{i.estado === 'GENERADA' && <button type="button" onClick={() => { setMenuFila(null); void accion(String(i.id), 'MARCAR_ENVIADA') }}>Confirmar envío</button>}{['GENERADA','ENVIADA','VENCIDA'].includes(String(i.estado)) && <button type="button" onClick={() => { setMenuFila(null); void accion(String(i.id), 'REVOCAR') }}>Revocar</button>}</div>}</div></td></tr>)}</tbody></table></div>
            {detalle && <div className={styles.overlay} role="presentation" onClick={() => setDetalle(undefined)}><div className={styles.drawer} role="dialog" aria-modal="true" aria-label="Historial de invitación" tabIndex={-1} ref={panelHistorial} onClick={e => e.stopPropagation()}><div className={styles.sectionHead}><h2>Historial de invitación</h2><button type="button" className={styles.secondary} onClick={() => setDetalle(undefined)}>Cerrar</button></div><ul className={styles.timeline}>{detalle.eventos.map((e, j) => <li key={j}><strong>{e.accion}</strong><p>{fecha(e.createdAt)} · Actor {e.actorId}</p>{e.motivo && <p>Motivo: {e.motivo}</p>}{e.anteriorId && <p>Invitación anterior: {e.anteriorId}</p>}{e.entregaConfirmada && <p>Entrega confirmada administrativamente</p>}</li>)}</ul></div></div>}
            <button disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
            <button disabled={pagina * 25 >= bandeja.datos.total} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
        </>}
        </>}
        {vista === 'estadisticas' && <>
            <h2>Estadísticas por sucursal, origen y campaña</h2>
            <p>Opiniones del período. La sede del pedido, la fija del enlace y la seleccionada por el cliente se muestran por separado.</p>
            <EstadoSeccion resultado={sucursales} />
            {sucursales?.datos && <div style={{ overflowX: 'auto' }}><table>
                <caption>Comparación por sucursal. Invitaciones por sede fotografiada y opiniones de enlace por sede registrada.</caption>
                <thead><tr><th>Sucursal</th>{[...Object.keys(sucursales.datos!.resumen), 'opinionesEnlace'].map(k => <th key={k}>{nombres[k] ?? 'Opiniones de enlace'}</th>)}</tr></thead>
                <tbody>{sucursales.datos.comparacion.map((r, j) => <tr key={j}><th>{r.sucursal}</th>{[...Object.keys(sucursales.datos!.resumen), 'opinionesEnlace'].map(k => {
                    const v = r[k]
                    return <td key={k}>{v == null ? 'N/D' : typeof v === 'number' && k.startsWith('tasa') ? v.toFixed(1) + '%' :
                        typeof v === 'number' && /promedio|mediana/.test(k) ? (v / 3600).toFixed(2) + ' h' : String(v)}</td>
                })}</tr>)}</tbody>
            </table></div>}
            <EstadoSeccion resultado={estadisticas} />
            {estadisticas?.datos && <>
            <p>Mostrando {estadisticas.datos.agrupadas.length} de {estadisticas.datos.totalAgrupadas} grupos · {estadisticas.datos.totalOpiniones} opiniones en total.</p>
            <div className={styles.tableWrap}><table><thead><tr><th>Día</th><th>Sucursal de opinión</th><th>Atribución</th><th>Origen</th><th>Campaña</th><th>Opiniones</th></tr></thead><tbody>{estadisticas.datos.agrupadas.map((r,j) => <tr key={j}><td>{r.dia}</td><td>{r.sucursal}</td><td>{r.atribucion}</td><td>{r.origen}</td><td>{r.campana ?? 'Sin campaña'}</td><td>{r.opiniones}</td></tr>)}</tbody></table></div>
            {!estadisticas.datos.agrupadas.length && <p>No hay opiniones en el período.</p>}
            <h3>Participación por enlace</h3>
            <p>Mostrando {estadisticas.datos.enlaces.length} de {estadisticas.datos.totalEnlaces} grupos · {estadisticas.datos.totalOpinionesEnlaces} opiniones en total.</p><div className={styles.tableWrap}><table><thead><tr><th>Enlace</th><th>Origen</th><th>Campaña</th><th>Sede fija</th><th>Sede de opinión</th><th>Estado</th><th>Opiniones</th></tr></thead><tbody>{estadisticas.datos.enlaces.map((r,j) => <tr key={j}><td>{r.nombre}</td><td>{r.origen}</td><td>{r.campana ?? 'Sin campaña'}</td><td>{r.sucursalPredeterminada ?? 'Sin sede fija'}</td><td>{r.sucursalOpinion ?? 'Sin sede registrada'}</td><td>{r.activo ? 'Activo' : 'Desactivado'}</td><td>{r.opiniones}</td></tr>)}</tbody></table></div>
            </>}
            <details className={styles.invFilters}><summary>Exportaciones CSV</summary><div>{['invitaciones','resumen','enlaces','opiniones','sucursales'].map(tipo =>
                <p key={tipo}><a href={`${base}/gestion?${query}&csv=${tipo}`}>Descargar CSV de {tipo}</a></p>)}</div>
            </details></>}
    </section>
}
