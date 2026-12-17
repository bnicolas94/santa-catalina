import { useState } from 'react'
import { buscarPersona } from '@/lib/rrhh/buscar-persona'
import type { AnalyticsData } from './analytics.types'
import styles from './analytics.module.css'
import ui from './panorama.module.css'

const numero = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 })
const pesos = (n: number) => '$' + n.toLocaleString('es-AR', { maximumFractionDigits: 0 })
const fecha = (s: string) => s.split('-').reverse().join('/')
const vistas = { sedes: 'Por sede', areas: 'Por área', ranking: 'Ranking de extras' }

export function PanoramaNomina({ data }: { data: AnalyticsData }) {
    const [vista, cambiar] = useState<keyof typeof vistas>('sedes')
    const [busqueda, buscar] = useState('')
    const { actual, anterior, comparacion, estimadas, sinBaja, sinIngreso } = data.panorama
    const a = data.asistencia
    const filas = actual[vista].filter(f => vista !== 'ranking' || buscarPersona(busqueda)(f.nombre))
    return <section className={styles.panel}>
        <div className={styles.panelHeader}>
            <div><h3>Nómina habitual</h3><p>{actual.cantidad} personas con liquidación · Comparación con el {fecha(comparacion.desde)} al {fecha(comparacion.hasta)}</p></div>
        </div>
        <div className={ui.totals}>
            {(['bruto', 'neto', 'horas', 'importe'] as const).map((campo, i) => {
                const formato = campo === 'horas' ? (v: number) => numero(v) + ' h' : pesos
                return <div key={campo}>
                    <span>{['Bruto antes de préstamos', 'Neto liquidado', 'Horas extras', 'Importe extras y ajustes'][i]}</span>
                    <strong>{actual.cantidad ? formato(actual[campo]) : '—'}</strong>
                    <small>Anterior: {anterior.cantidad ? formato(anterior[campo]) : 'sin liquidaciones'}</small>
                </div>
            })}
        </div>
        <div className={ui.switches}>
            {(Object.keys(vistas) as (keyof typeof vistas)[]).map(k => <button key={k} aria-pressed={vista === k} onClick={() => cambiar(k)}>{vistas[k]}</button>)}
            {vista === 'ranking' && <input type="search" aria-label="Buscar en el ranking" placeholder="Buscar empleado" value={busqueda} onChange={e => buscar(e.target.value)} />}
        </div>
        <div className={ui.scroll}>
            <table className={ui.table}>
                <thead><tr><th>{vista === 'ranking' ? 'Empleado' : vista === 'sedes' ? 'Sede' : 'Área'}</th>
                    <th>Hs. extras</th><th>Hs. ajuste</th><th>Extras y ajustes</th>{vista !== 'ranking' && <><th>Bruto</th><th>Neto</th></>}</tr></thead>
                <tbody>{filas.map(f => <tr key={f.id}><td>{f.nombre}</td><td>{numero(f.horas)}</td><td>{numero(f.ajustes)}</td><td>{pesos(f.importe)}</td>
                    {vista !== 'ranking' && <><td>{pesos(f.bruto)}</td><td><strong>{pesos(f.neto)}</strong></td></>}</tr>)}</tbody>
            </table>
            {!filas.length && <p>{vista === 'ranking' ? 'Sin extras o ajustes para esta búsqueda.' : 'Sin liquidaciones habituales en este período.'}</p>}
        </div>
        <p className={ui.note}>Cada recibo se cuenta una vez, al cierre del período trabajado. Sede y área según el legajo actual. No incluye SAC, vacaciones ni liquidaciones finales.</p>
        {estimadas > 0 && <p role="status">{estimadas} recibos sin período identificable: se usó la fecha de generación.</p>}
        <div className={ui.attendance}>
            <strong>Asistencia · {a.jornadasEsperadas} jornadas previstas</strong>
            <span>{a.conEntrada} con entrada · {a.justificadas} faltas justificadas · {a.injustificadas} injustificadas · {a.otras} otras ausencias</span>
            <span>{a.sinEntrada} sin entrada ni ausencia registrada · {a.conEntrada - a.totalEntradas} con entrada sin horario evaluable</span>
            <small>Solo se evalúa la primera entrada en días previstos. No se cuentan francos, feriados ni vacaciones.</small>
            {(sinBaja > 0 || sinIngreso > 0) && <small>Dotación estimada: {sinBaja} legajos inactivos sin fecha de baja se excluyeron; {sinIngreso} sin fecha de ingreso se consideran desde el inicio del período.</small>}
        </div>
    </section>
}
