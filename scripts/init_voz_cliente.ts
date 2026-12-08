import { prisma } from '../lib/prisma'
import { inicializarVozCliente } from '../lib/voz-cliente/inicial'

inicializarVozCliente(prisma)
    .then(resultado => { console.log(`Voz del cliente inicializada: ${resultado.preguntas} preguntas y ${resultado.categorias} categorías.`) })
    .catch(error => { console.error('No se pudo inicializar Voz del cliente:', error); process.exitCode = 1 })
    .finally(() => prisma.$disconnect())
