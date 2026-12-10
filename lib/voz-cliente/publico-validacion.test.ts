import assert from 'node:assert/strict'
import test from 'node:test'
import { prioridadInicial } from './reglas'
import { type ContextoPublico, normalizarModalidad, validarAcceso, validarEnvio } from './publico-validacion'
import { esConfirmacionPositiva } from './resultado'

const base: ContextoPublico = {
    tipo: 'libre', contextoFirmado: 'firma-local', preguntas: [{ id: 'calidad-id', codigo: 'calidad', texto: 'Calidad', tipo: 'ASPECTO', obligatoria: false, opciones: null, condiciones: null }],
    categorias: ['inocuidad', 'demora_entrega', 'demora_retiro', 'ninguno', 'sabor_producto'].map(codigo => ({ id: codigo, codigo, nombre: codigo, padreCodigo: null })),
    sucursales: [{ id: 'local-1', nombre: 'Gutiérrez' }], sucursal: null, sucursalTexto: null,
    modalidad: null, canal: null, fechaCompra: null, referenciaPedido: null, tieneContactoPedido: false,
}
const envio = {
    acceso: { tipo: 'libre' }, claveEnvio: 'a'.repeat(32), calificacion: 5,
    ubicacionId: null, modalidad: 'RETIRO', aspectos: {}, categorias: [], detalle: '', comentario: '',
    recompra: 'SI', contacto: { desea: false },
}

test('reseña libre anónima admite una o cinco estrellas y aspectos vacíos', () => {
    for (const calificacion of [1, 5]) {
        const resultado = validarEnvio({ ...envio, calificacion }, base)
        assert.equal(resultado.calificacion, calificacion)
        assert.deepEqual(resultado.aspectos, [])
        assert.equal(resultado.contactoTelefono, null)
    }
})

test('contacto libre exige consentimiento, nombre y teléfono', () => {
    assert.throws(() => validarEnvio({ ...envio, contacto: { desea: true } }, base), /nombre y un teléfono/)
    const resultado = validarEnvio({ ...envio, contacto: { desea: true, nombre: ' Ana ', telefono: '+54 11 1234-5678' } }, base)
    assert.equal(resultado.deseaContacto, true)
    assert.equal(resultado.contactoNombre, 'Ana')
    assert.throws(() => validarEnvio({ ...envio, contacto: { desea: false, telefono: '11111111' } }, base), /sin consentimiento/)
})

test('reseña vinculada fija sucursal y modalidad del pedido sin revelar contacto', () => {
    const vinculada: ContextoPublico = { ...base, tipo: 'invitacion', sucursal: base.sucursales[0], modalidad: 'DELIVERY', tieneContactoPedido: true }
    const resultado = validarEnvio({ ...envio, ubicacionId: 'local-1', modalidad: 'DELIVERY', contacto: { desea: true, usarPedido: true } }, vinculada)
    assert.equal(resultado.ubicacionId, 'local-1')
    assert.equal(resultado.usarContactoPedido, true)
    assert.equal(resultado.contactoNombre, null)
    assert.throws(() => validarEnvio({ ...envio, ubicacionId: 'otro', modalidad: 'DELIVERY', contacto: { desea: false } }, vinculada), /No se puede cambiar la sucursal/)
    assert.throws(() => validarEnvio({ ...envio, modalidad: 'RETIRO' }, vinculada), /No se puede cambiar la modalidad/)
})

test('no aplica y selección múltiple permanecen explícitos; nada es excluyente', () => {
    const resultado = validarEnvio({ ...envio, aspectos: { calidad: 'NO_APLICA' }, categorias: ['sabor_producto', 'demora_retiro'], detalle: 'Llegó frío' }, base)
    assert.deepEqual(resultado.aspectos, [{ preguntaId: 'calidad-id', valor: 'NO_APLICA' }])
    assert.deepEqual(resultado.categorias, ['sabor_producto', 'demora_retiro'])
    assert.throws(() => validarEnvio({ ...envio, categorias: ['ninguno', 'sabor_producto'] }, base), /no puede combinarse/)
    assert.throws(() => validarEnvio({ ...envio, categorias: ['demora_entrega'] }, base), /no disponible/)
})

test('calificación positiva puede informar inocuidad y conservar prioridad crítica', () => {
    const resultado = validarEnvio({ ...envio, calificacion: 5, categorias: ['inocuidad'] }, base)
    assert.equal(prioridadInicial(resultado.calificacion, resultado.categorias), 'CRITICA')
    assert.equal(esConfirmacionPositiva(resultado.calificacion), true)
    assert.equal(esConfirmacionPositiva(2), false)
})

test('el envío libre no solicita ni acepta sucursal; el retiro conserva la elección', () => {
    assert.equal(validarEnvio({ ...envio, modalidad: 'DELIVERY', ubicacionId: null }, base).ubicacionId, null)
    assert.throws(() => validarEnvio({ ...envio, modalidad: 'DELIVERY', ubicacionId: 'local-1' }, base), /No se puede indicar una sucursal/)
    assert.equal(validarEnvio({ ...envio, modalidad: 'RETIRO', ubicacionId: 'local-1' }, base).ubicacionId, 'local-1')
})

test('el servidor rechaza manipulación de versión, pedido, aspectos y categorías', () => {
    assert.throws(() => validarEnvio({ ...envio, formularioId: 'otra-version' }, base), /no permitidos/)
    assert.throws(() => validarEnvio({ ...envio, pedidoExternoId: 'otro-pedido' }, base), /no permitidos/)
    assert.throws(() => validarEnvio({ ...envio, aspectos: { desconocido: 5 } }, base), /no disponible/)
    assert.throws(() => validarEnvio({ ...envio, categorias: ['falsa'] }, base), /no disponible/)
    assert.throws(() => validarEnvio({ ...envio, calificacion: 6 }, base), /una a cinco/)
})

test('enlaces y tokens inválidos se rechazan antes de consultar datos', () => {
    assert.deepEqual(validarAcceso({ tipo: 'libre' }), { tipo: 'libre' })
    assert.throws(() => validarAcceso({ tipo: 'invitacion', token: '123' }), /no es válido/)
    assert.throws(() => validarAcceso({ tipo: 'enlace', codigo: 'a' }), /no es válido/)
    assert.throws(() => validarAcceso({ tipo: 'libre', formularioId: 'version-falsa' }), /no es válido/)
})

test('modalidades del pedido externo se interpretan sin consultar Sheets', () => {
    assert.equal(normalizarModalidad('Envío a domicilio'), 'DELIVERY')
    assert.equal(normalizarModalidad('Retiro en el local'), 'RETIRO')
    assert.equal(normalizarModalidad('desconocida'), null)
})
