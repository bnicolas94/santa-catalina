export function celdaCsv(valor: unknown): string {
    const texto = valor == null ? '' : String(valor)
    const seguro = /^[\s\u0000-\u001f]*[=+@\-]/.test(texto) ? `'${texto}` : texto
    return `"${seguro.replace(/"/g, '""')}"`
}

export function generarCsv(encabezados: string[], filas: unknown[][]): string {
    return '\uFEFF' + [encabezados, ...filas].map(fila => fila.map(celdaCsv).join(',')).join('\r\n') + '\r\n'
}
