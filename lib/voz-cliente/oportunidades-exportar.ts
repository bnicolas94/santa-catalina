type AccionCsv = {
    id: string
    tipo: string
    descripcion: string
    estado: string
    responsableId: string | null
    area: string | null
    fechaLimite: string | null
    ejecutadaAt: Date | null
}

export function filasAcciones(datos: { id: string; acciones: AccionCsv[]; relacionadas: { id: string; acciones: AccionCsv[] }[] }[]) {
    const vistas = new Set<string>()
    return datos.flatMap(o => [o, ...o.relacionadas].flatMap(origen => origen.acciones.flatMap(a => {
        if (vistas.has(a.id)) return []
        vistas.add(a.id)
        return [[o.id, a.tipo, a.descripcion, a.estado, a.responsableId, a.area, a.fechaLimite, a.ejecutadaAt?.toISOString(), origen.id]]
    })))
}

export function valorMedicion(disponible: boolean, valor: number | null) {
    return disponible ? valor : 'N/D'
}
