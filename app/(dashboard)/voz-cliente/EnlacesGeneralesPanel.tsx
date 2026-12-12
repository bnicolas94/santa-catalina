'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import styles from './enlaces.module.css'

const origenes = ['MOSTRADOR', 'PACKAGING', 'CARTELERIA', 'REDES_SOCIALES', 'CAMPANA', 'INSTITUCIONAL', 'OTRO']
const ruta = '/api/voz-cliente/invitaciones/enlaces'
const nuevo = { nombre: '', descripcion: '', origen: 'MOSTRADOR', campana: '', ubicacionId: '', activo: true, vence: '' }
type Enlace = typeof nuevo & { id: string; version: number; venceAt: string | null; url: string | null; motivos: string[]; pruebaLocal?: boolean; ubicacion: { nombre: string } | null }
type Sede = { id: string; nombre: string }
const mensajes = {
    mostrador: ['¡Tu opinión nos importa!', 'Queremos conocer tu experiencia. Escaneá el código y contanos. Solo te llevará un minuto.'],
    packaging: ['¿Disfrutaste tus sándwiches?', 'Ayudanos a seguir mejorando. Escaneá el código y contanos tu experiencia.'],
}

async function consultar(payload?: unknown, filtros = '') {
    const r = await fetch(ruta + filtros, payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : { cache: 'no-store' })
    const data = await r.json()
    if (!r.ok) throw new Error(data.error ?? 'No se pudo guardar el enlace.')
    return data
}

export default function EnlacesGeneralesPanel({ activa = true }: { activa?: boolean }) {
    const [datos, setDatos] = useState<{ enlaces: Enlace[]; sedes: Sede[]; total: number }>({ enlaces: [], sedes: [], total: 0 })
    const [f, setF] = useState({ nombre: '', origen: '', sede: '', estado: '' })
    const [pagina, setPagina] = useState(1)
    const [editando, setEditando] = useState<Enlace>()
    const [form, setForm] = useState(nuevo)
    const [elegido, setElegido] = useState('')
    const [formato, setFormato] = useState<keyof typeof mensajes>('mostrador')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [copiado, setCopiado] = useState(false)
    const [formAbierto, setFormAbierto] = useState(false)
    const [cargando, setCargando] = useState(true)
    const [revision, setRevision] = useState(0)
    const botonAbrir = useRef<HTMLButtonElement>(null)
    const dialogo = useRef<HTMLDivElement>(null)
    const cerrarPanel = () => { setFormAbierto(false); setElegido('') }
    useEffect(() => {
        if (!activa || (!formAbierto && !elegido)) return
        const origen = document.activeElement instanceof HTMLElement ? document.activeElement : botonAbrir.current
        dialogo.current?.focus()
        const cerrar = (event: KeyboardEvent) => {
            if (event.key === 'Escape') cerrarPanel()
            if (event.key === 'Tab' && dialogo.current) {
                const controles = Array.from(dialogo.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea')).filter(el => !el.hasAttribute('disabled'))
                if (controles.length && event.shiftKey && document.activeElement === controles[0]) { event.preventDefault(); controles.at(-1)?.focus() }
                else if (controles.length && !event.shiftKey && document.activeElement === controles.at(-1)) { event.preventDefault(); controles[0].focus() }
            }
        }
        window.addEventListener('keydown', cerrar)
        return () => { window.removeEventListener('keydown', cerrar); origen?.focus() }
    }, [formAbierto, elegido, activa])
    const query = '?' + new URLSearchParams({ ...f, pagina: String(pagina) })
    useEffect(() => {
        if (!activa) return
        let vigente = true
        void consultar(undefined, query).then(r => { if (vigente) { setDatos(r); setError(''); setCargando(false) } }).catch(e => { if (vigente) { setError(e.message); setCargando(false) } })
        return () => { vigente = false }
    }, [query, revision, activa])
    const enlace = datos.enlaces.find(e => e.id === elegido)
    const qr = ruta + '/qr?id=' + encodeURIComponent(elegido)
    const listado = datos.enlaces
    async function distribuir(accion: 'copiar' | 'imprimir') {
        try {
            const r = await fetch(qr + '&formato=url', { cache: 'no-store' })
            const data = await r.json()
            if (!r.ok) {
                setElegido('')
                setDatos(await consultar(undefined, query))
                throw new Error(data.error)
            }
            if (accion === 'imprimir') window.print()
            else { await navigator.clipboard.writeText(data.url); setCopiado(true) }
        } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo distribuir el material.') }
    }

    async function guardar(payload: unknown) {
        setError('')
        setBusy(true)
        try {
            const r = await consultar(payload)
            setDatos(await consultar(undefined, query))
            setElegido(r.id)
            setForm(nuevo)
            setEditando(undefined)
            setFormAbierto(false)
        } catch (e) { setError(e instanceof Error ? e.message : 'Error al guardar.') }
        finally { setBusy(false) }
    }
    function editar(e: Enlace) {
        setFormAbierto(true)
        setEditando(e)
        setForm({ ...e, vence: e.venceAt ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(e.venceAt)) : '',
            descripcion: e.descripcion ?? '', campana: e.campana ?? '', ubicacionId: e.ubicacionId ?? '' })
    }

    return <section className={styles.panel}>
        <div className={styles.sectionHead}><h2>Enlaces generales y QR</h2><button ref={botonAbrir} className={styles.primary} onClick={() => { setEditando(undefined); setForm(nuevo); setFormAbierto(true) }}>+ Nuevo enlace</button></div>
        {error && <div role="alert"><p>{error}</p><button type="button" onClick={() => { setCargando(true); setRevision(n => n + 1) }}>Reintentar</button></div>}
        {cargando && <p role="status">Cargando enlaces…</p>}
        {formAbierto && <div className={styles.overlay} role="presentation" onClick={cerrarPanel}><div ref={dialogo} tabIndex={-1} className={styles.drawer} role="dialog" aria-modal="true" aria-label={editando ? 'Editar enlace' : 'Nuevo enlace'} onClick={e => e.stopPropagation()}><button type="button" onClick={cerrarPanel}>Cerrar</button><form onSubmit={e => {
            e.preventDefault()
            const { nombre, descripcion, vence } = form
            void guardar(editando ? { id: editando.id, version: editando.version, nombre, descripcion, vence, activo: editando.activo } : form)
        }}>
            <h3>{editando ? 'Editar enlace' : 'Crear enlace'}</h3>
            <div className={styles.grid}>
                <label>Nombre<input required maxLength={120} value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} /></label>
                <label>Descripción<input maxLength={500} value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} /></label>
                <label>Origen<select disabled={!!editando} value={form.origen} onChange={e => setForm({ ...form, origen: e.target.value })}>{origenes.map(o => <option key={o}>{o}</option>)}</select></label>
                <label>Sucursal<select disabled={!!editando} value={form.ubicacionId} onChange={e => setForm({ ...form, ubicacionId: e.target.value })}><option value="">Sin sucursal predeterminada</option>{datos.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
                <label>Campaña<input disabled={!!editando} maxLength={120} value={form.campana} onChange={e => setForm({ ...form, campana: e.target.value })} /></label>
                <label>Vencimiento<input type="date" value={form.vence} onChange={e => setForm({ ...form, vence: e.target.value })} /></label>
            </div>
            <button disabled={busy}>Guardar</button>
            {editando && <button type="button" onClick={() => { setEditando(undefined); setForm(nuevo); setFormAbierto(false) }}>Cancelar edición</button>}
        </form></div></div>}
        <h3>Buscar enlaces</h3>
        <div className={styles.grid}>
            <label>Nombre<input value={f.nombre} onChange={e => { setPagina(1); setF({ ...f, nombre: e.target.value }) }} /></label>
            <label>Sucursal<select value={f.sede} onChange={e => { setPagina(1); setF({ ...f, sede: e.target.value }) }}><option value="">Todas</option><option value="-">Sin sucursal</option>{datos.sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
            <label>Origen<select value={f.origen} onChange={e => { setPagina(1); setF({ ...f, origen: e.target.value }) }}><option value="">Todos</option>{origenes.map(o => <option key={o}>{o}</option>)}</select></label>
            <label>Estado<select value={f.estado} onChange={e => { setPagina(1); setF({ ...f, estado: e.target.value }) }}><option value="">Todos</option><option value="activo">Activo</option><option value="inactivo">Desactivado</option></select></label>
        </div>
        {!cargando && !error && !listado.length && <p>No hay enlaces para estos filtros.</p>}
        <div className={styles.cards}>{listado.map(e => <article key={e.id}>
            <div className={styles.cardHead}><strong>{e.nombre}</strong><span className={e.activo ? styles.active : styles.inactive}>{e.activo ? 'Activo' : 'Desactivado'}</span></div>
            <p>{e.ubicacion?.nombre ?? 'Sin sucursal predeterminada'} · {e.origen}</p>
            <p>Campaña: {e.campana || 'Sin campaña'} · Vigencia: {e.venceAt ? new Date(e.venceAt).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }) : 'Sin vencimiento'}</p>
            {e.descripcion && <p>{e.descripcion}</p>}
            <div className={styles.cardActions}><button onClick={() => { setElegido(e.id); setCopiado(false) }}>Ver QR</button><button onClick={() => editar(e)}>Editar</button>
                <button disabled={busy} onClick={() => {
                    const motivo = window.prompt(e.activo ? 'Motivo de desactivación' : 'Motivo de activación')
                    if (!motivo?.trim()) return
                    const vence = e.venceAt ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(e.venceAt)) : ''
                    void guardar({ id: e.id, version: e.version, nombre: e.nombre, descripcion: e.descripcion, activo: !e.activo, vence, motivo })
                }}>{e.activo ? 'Desactivar' : 'Activar'}</button></div>
        </article>)}</div>
                <button disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
        <button disabled={pagina * 25 >= datos.total} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
        {enlace && <div className={styles.overlay} role="presentation" onClick={() => setElegido('')}><div ref={dialogo} tabIndex={-1} className={styles.drawer} role="dialog" aria-modal="true" aria-label={'Código QR de ' + enlace.nombre} onClick={e => e.stopPropagation()}><div className={styles.sectionHead}><h3>{enlace.nombre}</h3><button onClick={() => setElegido('')}>Cerrar</button></div>{!enlace.url ? <p role="alert">Vista administrativa. No disponible para distribuir: {enlace.motivos.join(', ')}.</p> : <>
            <label>Formato de impresión<select value={formato} onChange={e => setFormato(e.target.value as keyof typeof mensajes)}><option value="mostrador">Cartelería de mostrador</option><option value="packaging">Tarjeta para packaging</option></select></label>
            <div className={styles.material} data-voz-print>
                <Image alt="Santa Catalina" src="/logo.png" width={84} height={84} unoptimized />
                {enlace.pruebaLocal && <strong>PRUEBA — NO DISTRIBUIR</strong>}
                <h3>{mensajes[formato][0]}</h3><p>{mensajes[formato][1]}</p>
                <Image alt="Código QR para dejar una opinión" src={qr + '&formato=svg'} width={240} height={240} unoptimized />
                {enlace.ubicacion && <p>{enlace.ubicacion.nombre}</p>}
            </div>
            <button onClick={() => void distribuir('copiar')}>{copiado ? 'Copiado' : 'Copiar URL'}</button>
            <a href={qr + '&descarga=1'}>Descargar PNG</a>
            <a href={qr + '&descarga=1&formato=svg'}>Descargar SVG</a>
            <button onClick={() => void distribuir('imprimir')}>Imprimir</button>
        </>}</div></div>}
    </section>
}
