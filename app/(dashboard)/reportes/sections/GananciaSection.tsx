'use client'

import { useEffect, useState } from 'react'
import type { Ganancia } from '@/lib/services/reportes-ganancia'
import type { RangoFechas } from '../utils/dateUtils'
import GastosOperativos from '../components/GastosOperativos'

const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const dia = (fecha: Date) => fecha.toLocaleDateString('sv-SE')

type Props = {
    rango: RangoFechas; ubicacionId: string; admin: boolean; alGuardar: () => void
}

export default function GananciaSection(props: Props) {
    const [proyeccion, setProyeccion] = useState(false)
    return <>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '12px 0' }}>
            <input type="checkbox" checked={proyeccion} onChange={e => setProyeccion(e.target.checked)} />
            Proyectar ganancia incluyendo pendientes y preparando
        </label>
        <ResultadoGanancia key={String(proyeccion)} {...props} proyeccion={proyeccion} />
    </>
}

function ResultadoGanancia({ rango, ubicacionId, admin, alGuardar, proyeccion }: Props & { proyeccion: boolean }) {
    const [datos, setDatos] = useState<Ganancia | null>(null)
    const [error, setError] = useState('')
    const params = new URLSearchParams({ vista: 'ganancia', desde: dia(rango.desde), hasta: dia(rango.hasta), ubicacionId, proyeccion: String(proyeccion) }).toString()

    useEffect(() => {
        const controller = new AbortController()
        async function cargar() {
            try {
                const res = await fetch('/api/reportes/rentabilidad?' + params, { signal: controller.signal })
                const json = await res.json()
                if (!res.ok) setError(json.error || 'No se pudo calcular la ganancia.')
                else setDatos(json)
            } catch {
                if (!controller.signal.aborted) setError('No se pudo consultar el reporte. Volvé a intentar con Refrescar.')
            }
        }
        cargar()
        return () => controller.abort()
    }, [params])

    if (error) return <p role="alert">{error}</p>
    if (!datos) return <p role="status">Calculando la ganancia del período…</p>

    const d = datos
    const filas = [
        [proyeccion ? 'Ventas entregadas y por entregar' : 'Ventas entregadas', d.ventas],
        [proyeccion ? 'Mercadería entregada y por entregar' : 'Mercadería vendida', -d.mercaderia],
        ['Gastos operativos', -d.gastos],
        ['Sueldos habituales · bruto antes de préstamos', -d.sueldos.habitual],
        ['Liquidaciones extraordinarias · bruto antes de préstamos', -d.sueldos.extraordinario],
        ['Mermas registradas', -d.mermas],
    ] as const
    const titulo = d.parcial ? 'Resultado parcial' : d.resultado < 0 ? 'Pérdida estimada' :
        d.resultado > 0 ? 'Ganancia estimada' : 'Resultado del período'

    return <section className="card" style={{ padding: 'var(--space-5)', fontVariantNumeric: 'tabular-nums' }}>
        <h2 style={{ fontSize: '1.1rem' }}>{proyeccion ? 'Proyección de ganancia' + (d.parcial ? ' · Datos incompletos' : '') : titulo}</h2>
        {proyeccion && <p role="status">Simulación con entregados, pendientes y preparando por Fecha Entrega. Incluye ingresos y costo de mercadería previstos. Los gastos operativos, sueldos y mermas son los registrados para el período, sin estimar gastos futuros. Al cambiar esta opción se descartan cambios de clasificación sin guardar.</p>}
        <strong style={{ display: 'block', fontSize: 'clamp(1.6rem, 5vw, 2.7rem)', overflowWrap: 'anywhere',
            color: d.parcial ? 'inherit' : d.resultado < 0 ? 'var(--color-danger)' : d.resultado > 0 ? '#14744f' : 'inherit' }}>
            {moneda.format(d.resultado)}
        </strong>
        <p>{rango.label} · {d.entregados} pedidos entregados{proyeccion && ` · ${d.pedidosProyectados} pedidos por entregar`} · {d.valorados} paquetes con costo</p>
        {d.parcial && <div role="status" style={{ background: '#fff4d6', color: '#704400', padding: 14, borderRadius: 10, marginTop: 14 }}>
            <strong>Faltan datos para estimar la ganancia completa.</strong>
            {d.sueldos.estimadas > 0 && <p>Liquidaciones sin cierre de período identificable: {d.sueldos.estimadas}. Se asignaron a la fecha de generación.</p>}
            {d.sueldosManuales > 0 && <p>Hay {d.sueldosManuales} gastos manuales en Sueldos. Revisá si duplican liquidaciones antes de tomar el resultado como completo.</p>}
            {d.sinPrecio > 0 && <p>Pedidos sin precio válido que no suman ingresos: {d.sinPrecio}.</p>}
            {d.sinPaquetes > 0 && <p>Pedidos sin paquetes identificados: {d.sinPaquetes}.</p>}
            {d.sinCosto > 0 && <p>Paquetes sin costo completo: {d.sinCosto}. Su costo quedó fuera del cálculo.</p>}
            {(d.duplicados > 0 || d.conflictos > 0) && <p>Se excluyeron pedidos repetidos o en conflicto. Filas duplicadas: {d.duplicados}. Conflictos: {d.conflictos}.</p>}
        </div>}
        <div style={{ margin: '20px 0' }}>
            {filas.map(([nombre, importe]) => <div key={nombre} style={{ display: 'flex', flexWrap: 'wrap',
                justifyContent: 'space-between', gap: 8, padding: '12px 0', borderBottom: '1px solid var(--color-gray-200)' }}>
                <span>{nombre}</span><strong>{moneda.format(importe || 0)}</strong>
            </div>)}
        </div>
        <GastosOperativos categorias={d.categorias} admin={admin} alGuardar={alGuardar} />
        <div style={{ fontSize: 'var(--text-sm)', lineHeight: 1.65 }}>
            <p>Google Sheets · Pedidos comunes y online por fecha de entrega. Lectura del {new Date(d.actualizado).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}.</p>
            <p>La mercadería se estima con recetas y precios actuales. Los sueldos habituales usan el mismo criterio que Analíticas, al cierre del período trabajado y antes de descontar préstamos. Se incluyen {d.sueldos.cantidadHabitual} liquidaciones habituales y {d.sueldos.cantidadExtraordinaria} extraordinarias. Las extraordinarias se asignan a la fecha de generación. Se excluyen anuladas y borradores.</p>
            <p>Nómina habitual · Neto liquidado {moneda.format(d.sueldos.netoHabitual)} + préstamos descontados {moneda.format(d.sueldos.prestamosHabitual)} = bruto {moneda.format(d.sueldos.habitual)}.</p>
            {d.sueldos.pendientes > 0 && <p>El costo incluye {d.sueldos.pendientes} liquidaciones pendientes de pago, igual que Analíticas.</p>}
            {d.sueldos.cantidad === 0 && <p>No se encontraron liquidaciones para este período y sede. Verificá la liquidación en Personal.</p>}
            {ubicacionId && <p>Se incluyen únicamente gastos y mermas de la sede elegida. Los gastos generales quedan fuera.</p>}
            {d.mermasEstimadas > 0 && <p>Mermas valoradas sin costo histórico: {d.mermasEstimadas}.</p>}
            {d.sinFecha > 0 && <p>En las hojas hay {d.sinFecha} pedidos entregados sin fecha válida. No se pueden asignar a un período.</p>}
        </div>
    </section>
}
