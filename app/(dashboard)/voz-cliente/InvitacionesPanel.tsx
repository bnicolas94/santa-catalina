'use client'

import { useEffect, useState } from 'react'
import styles from './page.module.css'

type Pedido = { spreadsheetId: string; hoja: string; externalId: string; fechaCompra: string | null; fechaEntrega: string | null;
    ubicacionFuente: string | null; modalidad: string | null; estadoFuente: string | null; bloqueo: string | null;
    version: string | null; productos: { texto: string | null; cantidad: number | null } }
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

export default function InvitacionesPanel({ onGenerada }: { onGenerada: () => void }) {
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
    const [filtros, setFiltros] = useState({ desde: hoy, hasta: hoy, sucursal: '', referencia: '', canal: '', modalidad: '', contacto: '', campoFecha: 'compra' })
    const [datos, setDatos] = useState<Consulta>()
    const [seleccion, setSeleccion] = useState<Pedido>()
    const [confirmarEntrega, setConfirmarEntrega] = useState(false)
    const [reemitir, setReemitir] = useState(false)
    const [contactoAutorizado, setContactoAutorizado] = useState(false)
    const [compartir, setCompartir] = useState<{ id: string; venceAt: string; enlace: string; telefono: string | null; mensaje: string }>()
    const { enlace, telefono: telefonoWhatsApp, mensaje } = compartir ?? { enlace: '', telefono: null, mensaje: '' }
    const [error, setError] = useState('')
    const [estado, setEstado] = useState('')
    const [busy, setBusy] = useState(false)
    const [busquedaAbierta, setBusquedaAbierta] = useState(false)


    useEffect(() => {
        if (!compartir) return
        const { id, venceAt } = compartir
        const limpiar = () => setCompartir(actual => actual?.id === id ? undefined : actual)
        const timer = window.setInterval(() => { if (Date.parse(venceAt) <= Date.now()) limpiar() }, 1000)
        const revisar = () => {
            if (Date.parse(venceAt) <= Date.now()) limpiar()
            void peticion('/' + encodeURIComponent(id)).then(r => { if (!r.compartir) limpiar() }).catch(limpiar)
        }
        window.addEventListener('focus', revisar)
        return () => { window.clearInterval(timer); window.removeEventListener('focus', revisar) }
    }, [compartir])

    async function verificarCompartir(id: string) {
        try {
            const r = await peticion('/' + encodeURIComponent(id))
            if (!r.compartir) throw new Error('La invitación ya no está disponible para compartir.')
        } catch (e) {
            setCompartir(actual => actual?.id === id ? undefined : actual)
            throw e
        }
    }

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
        <div className={styles.sectionHead}><div><h2>Nueva invitación individual</h2><p>Buscá un pedido, revisá sus datos y confirmá el enlace.</p></div><button type="button" className={styles.primary} onClick={() => setBusquedaAbierta(v => !v)}>{busquedaAbierta ? 'Cerrar búsqueda' : 'Buscar pedido'}</button></div>
        {busquedaAbierta && <>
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
        </>}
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
                const url = r.enlace
                setCompartir({ id: r.invitacionId, venceAt: r.venceAt, enlace: url, telefono: r.telefonoWhatsApp, mensaje: '¡Hola! 👋❤️\n\nMuchas gracias por elegir Santa Catalina.\n\nNos gustaría conocer cómo fue tu experiencia con tu pedido. Tu opinión es muy importante para nosotros y nos ayuda a seguir mejorando.\n\n¿Nos regalás un minuto para responder una breve encuesta?\n\n' + url + '\n\n¡Muchas gracias por acompañarnos! 🥪' })
                setSeleccion(undefined)
                onGenerada()
            })}>Confirmar y generar enlace</button>
        </div>}
        {enlace && <div className={styles.group}>
            <label>Enlace individual<input value={enlace} readOnly /></label>
            {telefonoWhatsApp && <button disabled={busy} onClick={() => {
                const ventana = window.open('about:blank', '_blank')
                if (!ventana) { setError('El navegador bloqueó la ventana de WhatsApp.'); return }
                ventana.opener = null
                void ejecutar(async () => {
                    try {
                        await verificarCompartir(compartir!.id)
                        ventana.location.replace(`https://wa.me/${telefonoWhatsApp}?text=${encodeURIComponent(mensaje)}`)
                    } catch (e) { ventana.close(); throw e }
                })
            }}>Abrir WhatsApp</button>}
            <label>Mensaje editable<textarea rows={9} value={mensaje} onChange={e => setCompartir({ ...compartir!, mensaje: e.target.value })} /></label>
            <button className={styles.secondary} disabled={busy} onClick={() => ejecutar(async () => {
                await verificarCompartir(compartir!.id)
                await navigator.clipboard.writeText(mensaje)
                setEstado('Mensaje copiado.')
            })}>Copiar mensaje</button>
        </div>}
    </section>
}
