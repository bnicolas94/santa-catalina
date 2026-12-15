'use client'

import { useState } from 'react'
import { espaciosValidos, type Espacio, type Plano } from '@/lib/espacios'
import type { disponibles } from '@/lib/escritorio'
import s from './Escritorio.module.css'

export const fondos = ['Clásico', 'Bosque', 'Océano', 'Arena']

type Props = {
    usuario: string
    opciones: ReturnType<typeof disponibles>
    capturar: () => Plano[]
    abrir: (espacio: Espacio) => void
    fondo: string
    cambiar: (valor: string) => void
}

export default function Espacios({ usuario, opciones, capturar, abrir, fondo, cambiar }: Props) {
    const clave = 'erp.espacios.' + usuario
    const [datos, actualizar] = useState<Espacio[]>(() => {
        try { return espaciosValidos(JSON.parse(localStorage.getItem(clave) ?? '[]'), opciones) }
        catch { return [] }
    })
    const espacios = espaciosValidos(datos, opciones)
    const [nombre, elegir] = useState('')
    const [aviso, avisar] = useState('')
    const seleccionado = espacios.find(e => e.nombre === nombre)

    function persistir(siguientes: Espacio[], seleccion: string) {
        try {
            localStorage.setItem(clave, JSON.stringify(siguientes))
            actualizar(siguientes)
            elegir(seleccion)
            avisar(seleccion ? 'Espacio guardado' : 'Espacio eliminado')
        } catch { avisar('No se pudo guardar en este equipo') }
    }

    function guardar() {
        const ventanas = capturar()
        if (!ventanas.length) return avisar('Abrí al menos una ventana para guardar.')
        const valor = prompt('Nombre del espacio. Se guardan módulos y posiciones, sin formularios ni fichas individuales.', nombre)?.trim()
        if (!valor) return
        if (valor.length > 40) return avisar('Usá hasta 40 caracteres.')
        const existe = espacios.some(e => e.nombre === valor)
        if (existe && !confirm('¿Reemplazar el espacio «' + valor + '»?')) return
        persistir([...espacios.filter(e => e.nombre !== valor), { nombre: valor, ventanas }], valor)
    }

    return <div className={s.espacios}>
        <label>Fondo <select value={fondo} onChange={e => cambiar(e.target.value)}>
            {fondos.map(f => <option key={f}>{f}</option>)}
        </select></label>
        <select aria-label="Espacio de trabajo" value={seleccionado?.nombre ?? ''} onChange={e => { elegir(e.target.value); avisar('') }}>
            <option value="">Mis espacios</option>
            {espacios.map(e => <option key={e.nombre} value={e.nombre}>{e.nombre} ({e.ventanas.length})</option>)}
        </select>
        <button onClick={guardar}>Guardar espacio</button>
        {seleccionado && <>
            <button onClick={() => { abrir(seleccionado); avisar('Las ventanas anteriores quedan minimizadas.') }}>Abrir espacio</button>
            <button title="Eliminar espacio" onClick={() => {
                if (confirm('¿Eliminar el espacio «' + nombre + '» de este equipo?')) persistir(espacios.filter(e => e.nombre !== nombre), '')
            }}>Eliminar</button>
        </>}
        {aviso && <span role="status">{aviso}</span>}
    </div>
}
