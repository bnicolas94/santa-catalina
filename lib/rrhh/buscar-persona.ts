function normalizar(texto: string) {
    return texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
        .replace(/(\d)[.-](?=\d)/g, '$1').replace(/[,\s]+/g, ' ').trim()
}

export function buscarPersona(consulta: string) {
    const palabras = normalizar(consulta).split(' ')
    return (...campos: (string | null | undefined)[]) => {
        const texto = normalizar(campos.join(' '))
        return palabras.every(palabra => texto.includes(palabra))
    }
}
