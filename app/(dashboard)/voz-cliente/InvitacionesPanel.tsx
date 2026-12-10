'use client'

import { useEffect, useState } from 'react'
import styles from './page.module.css'

type Pedido = { spreadsheetId: string; hoja: string; externalId: string; fechaCompra: string | null; fechaEntrega: string | null;
    ubicacionFuente: string | null; modalidad: string | null; estadoFuente: string | null; bloqueo: string | null;
    version: string | null; productos: { texto: string | null; cantidad: number | null } }
type Invitacion = { id: string; estado: string; venceAt: string; pedidoExterno: { hoja: string; externalId: string } }
type Consulta = { pedidos: Pedido[]; parcial: boolean; total: number; pagina: number; limite: number }

const motivos: Record<string, string> = {
    FUENTE_INDISPONIBLE: 'Una fuente de pedidos no está disponible.',
    ID_AMBIGUO: 'El identificador aparece más de una vez.',
    FECHA_INVALIDA: 'La fecha del pedido es inválida.',
    ESTADO_NO_ENTREGADO: 'La fuente no registra el pedido como entregado.',
    PEDIDO_CANCELADO: 'El pedido está cancelado.',
    FOTOGRAFIA_NO_COINCIDE: 'El pedido difiere de la fotografía histórica. Solicitá una revisión administrativa.',
    PEDIDO_MODIFICADO: 'El pedido cambió. Volvé a consultarlo y revisar los datos.',
    IDENTIDAD_NO_VERIFICABLE: 'El pedido ya no puede identificarse en la fuente.',
}

async function peticion(ruta: string, method = 'GET', payload?: unknown) {
    const r = await fetch('/api/voz-cliente/invitaciones' + ruta, { method, cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: payload ? JSON.stringify(payload) : undefined })
    const datos = await r.json()
    if (!r.ok) throw new Error(motivos[datos.codigo] || datos.error || 'No se pudo completar la operación.')
    return datos
}

export default function InvitacionesPanel() {
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
    const [filtros, setFiltros] = useState({ desde: hoy, hasta: hoy, sucursal: '', referencia: '', canal: '', modalidad: '', contacto: '', campoFecha: 'compra' })
    const [datos, setDatos] = useState<Consulta>()
    const [seleccion, setSeleccion] = useState<Pedido>()
    const [invitaciones, setInvitaciones] = useState<Invitacion[]>([])
    const [confirmarEntrega, setConfirmarEntrega] = useState(false)
    const [reemitir, setReemitir] = useState(false)
    const [contactoAutorizado, setContactoAutorizado] = useState(false)
    const [compartir, setCompartir] = useState<{ id: string; venceAt: string; enlace: string; telefono: string | null; mensaje: string }>()
    const { enlace, telefono: telefonoWhatsApp, mensaje } = compartir ?? { enlace: '', telefono: null, mensaje: '' }
    const [error, setError] = useState('')
    const [estado, setEstado] = useState('')
    const [busy, setBusy] = useState(false)
    const [revocacion, setRevocacion] = useState('')
    const [motivo, setMotivo] = useState('')

    useEffect(() => { void peticion('').then(setInvitaciones).catch(e => setError(e.message)) }, [])

    useEffect(() => {
        if (!compartir) return
        const { id, venceAt } = compartir
        const limpiar = () => setCompartir(actual => actual?.id === id ? undefined : actual)
        const timer = window.setInterval(() => { if (Date.parse(venceAt) <= Date.now()) limpiar() }, 1000)
        const revisar = () => {
            if (Date.parse(venceAt) <= Date.now()) limpiar()
            void peticion('').then((filas: Invitacion[]) => {
                setInvitaciones(filas)
                if (!filas.some(i => i.id === id && ['GENERADA', 'ENVIADA'].includes(i.estado))) limpiar()
            }).catch(() => {})
        }
        window.addEventListener('focus', revisar)
        return () => { window.clearInterval(timer); window.removeEventListener('focus', revisar) }
    }, [compartir])

    async function ejecutar(fn: () => Promise<void>) {
        setBusy(true)
        setError('')
        setEstado('')
        try { await fn() } catch (e) { setError(e instanceof Error ? e.message : 'Ocurrió un error.') }
        finally { setBusy(false) }
    }

    function consultar(pagina = 1) {
        setSeleccion(undefined)
        return ejecutar(async () => {
            setDatos(undefined)
            setDatos(await peticion('/pedidos', 'POST', { ...filtros, pagina }))
        })
    }

    return <section className={styles.panel}>
        <h2>Invitaciones individuales</h2>
        <form onSubmit={e => { e.preventDefault(); void consultar() }}>
            <div className={styles.editGrid}>
                <label>Desde<input type="date" value={filtros.desde} onChange={e => setFiltros({ ...filtros, desde: e.target.value })} required /></label>
                <label>Hasta<input type="date" value={filtros.hasta} onChange={e => setFiltros({ ...filtros, hasta: e.target.value })} required /></label>
                <label>Fecha de<select value={filtros.campoFecha} onChange={e => setFiltros({ ...filtros, campoFecha: e.target.value })}><option value="compra">Compra</option><option value="entrega">Entrega prevista</option></select></label>
                {(['sucursal', 'referencia', 'canal', 'contacto'] as const).map(campo => <label key={campo}>{campo}<input value={filtros[campo]} maxLength={150} onChange={e => setFiltros({ ...filtros, [campo]: e.target.value })} /></label>)}
                <label>Modalidad<select value={filtros.modalidad} onChange={e => setFiltros({ ...filtros, modalidad: e.target.value })}><option value="">Todas</option><option value="RETIRO">Retiro</option><option value="DELIVERY">Envío</option></select></label>
            </div>
            <button type="submit" className={styles.primary} disabled={busy}>Consultar pedidos</button>
        </form>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {estado && <p role="status">{estado}</p>}
        {datos && <div>
            {datos.parcial && <p>Consulta parcial. La generación requiere ambas hojas disponibles.</p>}
            <p>{datos.total} pedidos</p>
            {datos.pedidos.map((p, i) => <div className={styles.group} key={p.hoja + '/' + p.externalId + '/' + i}>
                <strong>{p.externalId} · {p.hoja}</strong>
                <p>{p.fechaCompra ?? 'Fecha inválida'} · {p.ubicacionFuente ?? 'Ubicación sin identificar'} · {p.estadoFuente ?? 'Sin estado'}</p>
                {p.bloqueo && <p>{motivos[p.bloqueo] ?? p.bloqueo}</p>}
                <button className={styles.secondary} disabled={busy || !p.version} onClick={() => {
                    setSeleccion(p); setConfirmarEntrega(false); setReemitir(false); setContactoAutorizado(false)
                }}>Revisar pedido</button>
            </div>)}
            <button className={styles.secondary} disabled={busy || datos.pagina <= 1} onClick={() => consultar(datos.pagina - 1)}>Anterior</button>
            <button className={styles.secondary} disabled={busy || datos.pagina * datos.limite >= datos.total} onClick={() => consultar(datos.pagina + 1)}>Siguiente</button>
        </div>}
        {seleccion && <div className={styles.group}>
            <h3>Revisar pedido {seleccion.externalId}</h3>
            <p>{seleccion.hoja} · {seleccion.modalidad ?? 'Modalidad sin confirmar'} · Entrega prevista {seleccion.fechaEntrega ?? 'sin fecha'}</p>
            <p>{seleccion.productos.texto ?? 'Producto sin detalle'} · {seleccion.productos.cantidad ?? 'Cantidad sin confirmar'}</p>
            <label><input type="checkbox" checked={confirmarEntrega} onChange={e => setConfirmarEntrega(e.target.checked)} /> Confirmo que el pedido fue entregado si la fuente no registra estado</label>
            <label><input type="checkbox" checked={reemitir} onChange={e => setReemitir(e.target.checked)} /> Reemitir tras vencimiento o revocación del enlace anterior</label>
            <label><input type="checkbox" checked={contactoAutorizado} onChange={e => setContactoAutorizado(e.target.checked)} /> Cuento con autorización para contactar al cliente por esta invitación</label>
            <button className={styles.primary} disabled={busy} onClick={() => ejecutar(async () => {
                const r = await peticion('', 'POST', { spreadsheetId: seleccion.spreadsheetId, hoja: seleccion.hoja,
                    externalId: seleccion.externalId, version: seleccion.version, confirmarEntrega, reemitir, contactoAutorizado })
                const url = new URL(r.enlace, window.location.origin).href
                setCompartir({ id: r.invitacionId, venceAt: r.venceAt, enlace: url, telefono: r.telefonoWhatsApp, mensaje: '¡Hola! 👋❤️\n\nMuchas gracias por elegir Santa Catalina.\n\nNos gustaría conocer cómo fue tu experiencia con tu pedido. Tu opinión es muy importante para nosotros y nos ayuda a seguir mejorando.\n\n¿Nos regalás un minuto para responder una breve encuesta?\n\n' + url + '\n\n¡Muchas gracias por acompañarnos! 🥪' })
                setSeleccion(undefined)
                setInvitaciones(await peticion(''))
            })}>Confirmar y generar enlace</button>
        </div>}
        {enlace && <div className={styles.group}>
            <label>Enlace individual<input value={enlace} readOnly /></label>
            {telefonoWhatsApp && <a href={`https://wa.me/${telefonoWhatsApp}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>}
            <label>Mensaje editable<textarea rows={9} value={mensaje} onChange={e => setCompartir({ ...compartir!, mensaje: e.target.value })} /></label>
            <button className={styles.secondary} disabled={busy} onClick={() => ejecutar(async () => {
                await navigator.clipboard.writeText(mensaje)
                setEstado('Mensaje copiado.')
            })}>Copiar mensaje</button>
        </div>}
        <h3>Invitaciones recientes</h3>
        {invitaciones.map(i => <div key={i.id} className={styles.group}>
            <p>{i.pedidoExterno.externalId} · {i.pedidoExterno.hoja} · {i.estado} · vence {new Date(i.venceAt).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}</p>
            {i.estado === 'GENERADA' && <button className={styles.secondary} disabled={busy} onClick={() => ejecutar(async () => {
                await peticion('', 'PATCH', { id: i.id, accion: 'MARCAR_ENVIADA' })
                setInvitaciones(await peticion(''))
            })}>Confirmar que fue enviada</button>}
            {['GENERADA', 'ENVIADA', 'VENCIDA'].includes(i.estado) && <button className={styles.secondary} disabled={busy} onClick={() => {
                setRevocacion(i.id); setMotivo('')
            }}>Revocar</button>}
            {revocacion === i.id && <div>
                <label>Motivo<input value={motivo} maxLength={500} onChange={e => setMotivo(e.target.value)} /></label>
                <button className={styles.primary} disabled={busy || !motivo.trim()} onClick={() => ejecutar(async () => {
                    await peticion('', 'PATCH', { id: i.id, motivo, accion: 'REVOCAR' })
                    setCompartir(actual => actual?.id === i.id ? undefined : actual)
                    setRevocacion('')
                    setInvitaciones(await peticion(''))
                })}>Confirmar revocación</button>
            </div>}
        </div>)}
    </section>
}
