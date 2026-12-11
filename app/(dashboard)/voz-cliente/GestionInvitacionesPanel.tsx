'use client'

import { useEffect, useRef, useState } from 'react'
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

function useSeccion(seccion: string, query: string, revision: string, intervalo = 0) {
    const [intento, setIntento] = useState(0)
    const reintentar = () => setIntento(n => n + 1)
    const ultimoInicio = useRef(0)
    const clave = JSON.stringify([seccion, query, revision, intento])
    const [resultado, setResultado] = useState<{ clave: string; datos?: Datos; error?: string }>()
    useEffect(() => {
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
            if (document.visibilityState !== 'visible') return
            c = new AbortController()
            ultimoInicio.current = Date.now()
            void leer(c)
        }
        const refrescarSiVencio = () => {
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
        document.addEventListener('visibilitychange', refrescarSiVencio)
        window.addEventListener('focus', refrescarSiVencio)
        return () => {
            c?.abort()
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', refrescarSiVencio)
            window.removeEventListener('focus', refrescarSiVencio)
        }
    }, [clave, seccion, query, intervalo])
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
export default function GestionInvitacionesPanel({ revision = 0 }: { revision?: number }) {
    const [f, setF] = useState(() => ({ desde: hoy().slice(0, 8) + '01', hasta: hoy(), sede: '', estado: '', fuente: '',
        canal: '', modalidad: '', referencia: '', generador: '', enviada: '', vence: '' }))
    const [query, setQuery] = useState(() => new URLSearchParams(f).toString())
    const [pagina, setPagina] = useState(1)

    const [error, setError] = useState('')
    const [detalle, setDetalle] = useState<{ id: string; eventos: Fila[] }>()
    const [actualizar, setActualizar] = useState(0)
    const filtrosEstadisticos = new URLSearchParams(query)
    for (const campo of ['referencia', 'generador', 'estado', 'enviada', 'vence']) filtrosEstadisticos.delete(campo)
    const estadistico = filtrosEstadisticos.toString()
    const revisionActual = `${revision}:${actualizar}`
    const bandeja = useSeccion('bandeja', `${query}&pagina=${pagina}`, revisionActual, 60_000)
    const resumen = useSeccion('resumen', estadistico, revisionActual, 300_000)
    const sucursales = useSeccion('sucursales', estadistico, revisionActual, 300_000)
    const estadisticas = useSeccion('estadisticas', estadistico, '', 300_000)
    const sedes = useSeccion('sedes', '', '')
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
        <h2>Resumen de gestión</h2>
        <form onSubmit={e => { e.preventDefault(); filtrar() }}>
            <div className={styles.editGrid}>
                {(['desde', 'hasta'] as const).map(k => <label key={k}>{k}<input type="date" required value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}
                <label>Sucursal<select value={f.sede} onChange={e => setF({ ...f, sede: e.target.value })}><option value="">Todas</option><option value="-">Sin sucursal identificada</option>{sedes?.datos?.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
                {(['fuente', 'canal', 'modalidad', 'referencia', 'generador'] as const).map(k => <label key={k}>{k}<input value={f[k]} maxLength={150} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}
                <label>Estado<select value={f.estado} onChange={e => setF({ ...f, estado: e.target.value })}><option value="">Todos</option>{['GENERADA','ENVIADA','RESPONDIDA','VENCIDA','REVOCADA'].map(e => <option key={e}>{e}</option>)}</select></label>
                <label>Envío confirmado<select value={f.enviada} onChange={e => setF({ ...f, enviada: e.target.value })}><option value="">Todos</option><option value="si">Sí</option><option value="no">No</option></select></label>
                <label>Vencimiento<select value={f.vence} onChange={e => setF({ ...f, vence: e.target.value })}><option value="">Todos</option><option value="pronto">Próximos 3 días</option><option value="vencida">Vencidas</option></select></label>
            </div><button className={styles.primary}>Aplicar filtros</button>
        </form>
        {error && <p role="alert">{error}</p>}
        <EstadoSeccion resultado={resumen} />
        {resumen?.datos && <>
            <p>Cohorte por fecha de generación. Los estados vigentes se calculan al consultar. Las tasas usan su propio denominador.</p>
            <div className={styles.editGrid}>{Object.entries(resumen.datos.resumen).map(([k,v]) => <p key={k}><strong>{nombres[k] ?? k}</strong>{' '}
                {v == null ? 'N/D' : typeof v === 'number' && k.startsWith('tasa') ? v.toFixed(1) + '%' :
                    typeof v === 'number' && /promedio|mediana/.test(k) ? (v / 3600).toFixed(2) + ' h' : String(v)}</p>)}</div>
            <p>Actividad global por fecha del evento · Generadas {resumen.datos.actividad[0]?.generadas} · Envíos confirmados {resumen.datos.actividad[0]?.enviadas} · Respuestas {resumen.datos.actividad[0]?.respondidas}</p>
        </>}
        <EstadoSeccion resultado={bandeja} />
        {bandeja?.datos && <>
            <h2>Bandeja de invitaciones</h2><p>{bandeja.datos.total} en bandeja · {resumen?.datos?.resumen.generadas ?? "—"} en la cohorte</p>
            <div>{[['GENERADA','Pendientes'],['ENVIADA','Enviadas vigentes'],['RESPONDIDA','Respondidas'],['VENCIDA','Vencidas'],['REVOCADA','Revocadas'],['','Próximas a vencer']].map(([estado,label]) =>
                <button key={label} className={styles.secondary} onClick={() => { const v = { ...f, estado, vence: estado ? '' : 'pronto' }; setF(v); filtrar(v) }}>{label}</button>)}</div>
            {!bandeja.datos.filas.length && <p>No hay invitaciones para los filtros.</p>}
            {bandeja.datos.filas.map(i => <article className={styles.group} key={String(i.id)}>
                <strong>{i.referencia} · {i.fuente} · {i.estado}{i.reemitida ? ' · Reemitida' : ''}</strong>
                <p>{i.sucursal ?? 'Sin sucursal identificada'} · {i.canal ?? 'Sin canal'} · {i.modalidad ?? 'Sin modalidad'} · Generó {i.generador}</p>
                <p>Generada {fecha(i.generada)} · Enviada {fecha(i.enviada)} · Respondida {fecha(i.respondida)} · Vence {fecha(i.vence)}</p>
                <button className={styles.secondary} onClick={() => void fetch(base + '/' + encodeURIComponent(String(i.id))).then(async r => {
                    const d = await r.json(); if (!r.ok) throw new Error(d.error); setDetalle(d)
                }).catch(e => setError(e.message))}>Ver historial</button>
                {i.estado === 'GENERADA' && <button className={styles.secondary} onClick={() => void accion(String(i.id), 'MARCAR_ENVIADA')}>Confirmar envío</button>}
                {['GENERADA','ENVIADA','VENCIDA'].includes(String(i.estado)) && <button className={styles.secondary} onClick={() => void accion(String(i.id), 'REVOCAR')}>Revocar</button>}
                {detalle?.id === i.id && <ul>{detalle.eventos.map((e, j) => <li key={j}>{e.accion} · {e.actorId} · {fecha(e.createdAt)}{e.motivo ? " · Motivo: " + e.motivo : ""}{e.anteriorId ? " · Invitación anterior: " + e.anteriorId : ""}{e.entregaConfirmada ? " · Entrega confirmada administrativamente" : ""}</li>)}</ul>}
            </article>)}
            <button disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
            <button disabled={pagina * 25 >= bandeja.datos.total} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
        </>}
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
            {estadisticas.datos.agrupadas.slice(0, 100).map((r,j) => <p key={j}>{r.dia} · {r.sucursal} · {r.atribucion} · {r.origen} · {r.campana ?? 'Sin campaña'} · {r.opiniones}</p>)}
            {!estadisticas.datos.agrupadas.length && <p>No hay opiniones en el período.</p>}
            <h3>Participación por enlace</h3>
            <p>Mostrando {estadisticas.datos.enlaces.length} de {estadisticas.datos.totalEnlaces} grupos · {estadisticas.datos.totalOpinionesEnlaces} opiniones en total.</p>{estadisticas.datos.enlaces.map((e,j) => <p key={j}>{e.nombre} · {e.origen} · {e.campana ?? 'Sin campaña'} · Sede fija: {e.sucursalPredeterminada ?? 'Sin sede fija'} · Sede de opinión: {e.sucursalOpinion ?? 'Sin sede registrada'} · {e.activo ? 'Activo' : 'Desactivado'} · {e.opiniones} opiniones</p>)}
            </>}
            <div>{['invitaciones','resumen','enlaces','opiniones','sucursales'].map(tipo =>
                <p key={tipo}><a href={`${base}/gestion?${query}&csv=${tipo}`}>Descargar CSV de {tipo}</a></p>)}</div>
    </section>
}
